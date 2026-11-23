import crypto from 'crypto';
import { Router } from 'express';
import { type AuthenticatedRequest, requireAuth } from '../middleware/auth.ts';
import { store } from '../repositories/store.ts';
import { computeSha256, processDocumentIngestion } from '../services/document/ingestionPipeline.ts';
import { SAMPLE_DOCUMENTS, SAMPLE_EVAL_QUESTIONS } from '../services/evaluation/sampleCorpus.ts';
import { createKnowledgeBaseSchema } from '../validators/schemas.ts';
import type { DocumentRecord, EvaluationQuestion } from '../../shared/types.ts';

export const knowledgeBaseRouter = Router();
knowledgeBaseRouter.use(requireAuth);

knowledgeBaseRouter.get('/', async (req: AuthenticatedRequest, res) => {
  const userId = req.user!.id;
  const list = await store.read((db) =>
    db.knowledgeBases
      .filter((kb) => kb.userId === userId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  );
  res.json({ knowledgeBases: list });
});

knowledgeBaseRouter.post('/', async (req: AuthenticatedRequest, res) => {
  const parsed = createKnowledgeBaseSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid knowledge base payload.' });
    return;
  }

  const userId = req.user!.id;
  const kb = await store.mutate((db) => {
    const duplicate = db.knowledgeBases.find(
      (k) => k.userId === userId && k.name.toLowerCase() === parsed.data.name.toLowerCase()
    );
    if (duplicate) {
      return null;
    }
    const created = {
      id: crypto.randomUUID(),
      userId,
      name: parsed.data.name,
      description: parsed.data.description,
      documentCount: 0,
      chunkCount: 0,
      createdAt: new Date().toISOString(),
    };
    db.knowledgeBases.push(created);
    return created;
  });

  if (!kb) {
    res.status(409).json({ error: 'A knowledge base with this name already exists.' });
    return;
  }

  res.status(201).json({ knowledgeBase: kb });
});

knowledgeBaseRouter.get('/:id', async (req: AuthenticatedRequest, res) => {
  const userId = req.user!.id;
  const id = String(req.params.id);
  const data = await store.read((db) => {
    const kb = db.knowledgeBases.find((k) => k.id === id && k.userId === userId);
    if (!kb) return null;
    const documents = db.documents
      .filter((d) => d.knowledgeBaseId === id && d.userId === userId)
      .map(({ extractedPages: _pages, ...rest }) => rest);
    return { knowledgeBase: kb, documents };
  });

  if (!data) {
    res.status(404).json({ error: 'Knowledge base not found.' });
    return;
  }
  res.json(data);
});

knowledgeBaseRouter.delete('/:id', async (req: AuthenticatedRequest, res) => {
  const userId = req.user!.id;
  const id = String(req.params.id);

  const removedStoragePaths = await store.mutate((db) => {
    const kbIdx = db.knowledgeBases.findIndex((k) => k.id === id && k.userId === userId);
    if (kbIdx === -1) return null;

    db.knowledgeBases.splice(kbIdx, 1);
    const docsToDelete = db.documents.filter((d) => d.knowledgeBaseId === id && d.userId === userId);
    const paths = docsToDelete.map((d) => d.storagePath);

    db.documents = db.documents.filter((d) => !(d.knowledgeBaseId === id && d.userId === userId));
    db.chunks = db.chunks.filter((c) => !(c.knowledgeBaseId === id && c.userId === userId));

    const convIds = new Set(
      db.conversations
        .filter((c) => c.knowledgeBaseId === id && c.userId === userId)
        .map((c) => c.id)
    );
    db.conversations = db.conversations.filter((c) => !convIds.has(c.id));
    db.messages = db.messages.filter((m) => !convIds.has(m.conversationId));

    db.evaluationQuestions = db.evaluationQuestions.filter(
      (q) => !(q.knowledgeBaseId === id && q.userId === userId)
    );
    db.evaluationResults = db.evaluationResults.filter(
      (r) => !(r.knowledgeBaseId === id && r.userId === userId)
    );

    return paths;
  });

  if (removedStoragePaths === null) {
    res.status(404).json({ error: 'Knowledge base not found.' });
    return;
  }

  await Promise.all(removedStoragePaths.map((p) => store.deleteUploadedFile(p)));
  res.json({ ok: true });
});

/**
 * Ingests the bundled 3-document ML/RAG corpus through the REAL extraction,
 * chunking, and Gemini embedding pipeline, and populates 20 evaluation questions
 * mapped to the resulting real chunk IDs.
 */
knowledgeBaseRouter.post('/:id/seed-sample', async (req: AuthenticatedRequest, res) => {
  const userId = req.user!.id;
  const kbId = String(req.params.id);

  const kb = await store.read((db) =>
    db.knowledgeBases.find((k) => k.id === kbId && k.userId === userId)
  );
  if (!kb) {
    res.status(404).json({ error: 'Knowledge base not found.' });
    return;
  }

  try {
    const ingestedDocs: DocumentRecord[] = [];

    for (const sample of SAMPLE_DOCUMENTS) {
      const buffer = Buffer.from(sample.content, 'utf-8');
      const fileHash = computeSha256(buffer);

      const existing = await store.read((db) =>
        db.documents.find(
          (d) => d.userId === userId && d.knowledgeBaseId === kbId && d.fileHash === fileHash
        )
      );

      if (existing && existing.processingStatus === 'indexed') {
        ingestedDocs.push(existing);
        continue;
      }

      const docId = existing?.id ?? crypto.randomUUID();
      const storagePath = await store.saveUploadedFile(userId, docId, '.md', buffer);
      const now = new Date().toISOString();

      if (!existing) {
        await store.mutate(async (db) => {
          db.documents.push({
            id: docId,
            userId,
            knowledgeBaseId: kbId,
            filename: sample.filename,
            storagePath,
            mimeType: sample.mimeType,
            fileSize: buffer.length,
            fileHash,
            pageCount: 1,
            chunkCount: 0,
            processingStatus: 'uploaded',
            processingError: null,
            embeddingModel: null,
            embeddingDimensions: null,
            extractedPages: [],
            createdAt: now,
            updatedAt: now,
          });
          await store.recomputeKnowledgeBaseCounts(db, kbId);
        });
      }

      const indexed = await processDocumentIngestion({ documentId: docId, userId, buffer });
      ingestedDocs.push(indexed);
    }

    // Link the 20 evaluation questions to actual newly indexed chunk IDs
    const createdQuestions = await store.mutate((db) => {
      const kbChunks = db.chunks.filter((c) => c.userId === userId && c.knowledgeBaseId === kbId);
      const existingTexts = new Set(
        db.evaluationQuestions
          .filter((q) => q.userId === userId && q.knowledgeBaseId === kbId)
          .map((q) => q.question.toLowerCase())
      );

      const added: EvaluationQuestion[] = [];
      for (const spec of SAMPLE_EVAL_QUESTIONS) {
        if (existingTexts.has(spec.question.toLowerCase())) continue;

        const relevantChunkIds =
          spec.anchorPhrases.length === 0
            ? []
            : kbChunks
                .filter((chunk) =>
                  spec.anchorPhrases.some((phrase) =>
                    chunk.content.toLowerCase().includes(phrase.toLowerCase())
                  )
                )
                .map((c) => c.id);

        const qRecord: EvaluationQuestion = {
          id: crypto.randomUUID(),
          userId,
          knowledgeBaseId: kbId,
          question: spec.question,
          expectedAnswer: spec.expectedAnswer,
          category: spec.category,
          relevantChunkIds,
          createdAt: new Date().toISOString(),
        };
        db.evaluationQuestions.push(qRecord);
        added.push(qRecord);
      }
      return added;
    });

    res.json({
      documents: ingestedDocs.map(({ extractedPages: _p, ...rest }) => rest),
      questionsAdded: createdQuestions.length,
    });
  } catch (err: unknown) {
    console.error('Sample corpus ingestion failed:', err);
    const message = err instanceof Error ? err.message : 'Failed to ingest sample corpus.';
    const status = (err as { statusCode?: number })?.statusCode || 500;
    res.status(status).json({ error: message });
  }
});
