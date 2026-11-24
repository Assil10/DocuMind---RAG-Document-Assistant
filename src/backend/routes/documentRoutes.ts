import crypto from 'crypto';
import { Router } from 'express';
import multer from 'multer';
import path from 'path';
import { env } from '../config/env.ts';
import { type AuthenticatedRequest, requireAuth } from '../middleware/auth.ts';
import { store } from '../repositories/store.ts';
import { computeSha256, processDocumentIngestion } from '../services/document/ingestionPipeline.ts';
import { SUPPORTED_EXTENSIONS, SUPPORTED_MIME_TYPES } from '../../shared/constants.ts';
import type { DocumentRecord } from '../../shared/types.ts';

export const documentRouter = Router();
documentRouter.use(requireAuth);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: env.maxFileSizeBytes,
    files: 10,
  },
});

function resolveMimeType(file: Express.Multer.File): string {
  const ext = path.extname(file.originalname).toLowerCase();
  if (ext === '.md') return 'text/markdown';
  if (ext === '.txt') return 'text/plain';
  if (ext === '.pdf') return 'application/pdf';
  if (ext === '.docx') {
    return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  }
  return file.mimetype || 'application/octet-stream';
}

documentRouter.post('/upload', upload.array('files', 10), async (req: AuthenticatedRequest, res) => {
  const userId = req.user!.id;
  const knowledgeBaseId = String(req.body.knowledgeBaseId || '').trim();

  if (!knowledgeBaseId) {
    res.status(400).json({ error: 'Target knowledge base ID is required.' });
    return;
  }

  const kb = await store.read((db) =>
    db.knowledgeBases.find((k) => k.id === knowledgeBaseId && k.userId === userId)
  );
  if (!kb) {
    res.status(404).json({ error: 'Knowledge base not found.' });
    return;
  }

  const files = (req.files as Express.Multer.File[] | undefined) || [];
  if (files.length === 0) {
    res.status(400).json({ error: 'Please select at least one file to upload.' });
    return;
  }

  const results: Array<{
    filename: string;
    status: 'indexed' | 'processing' | 'duplicate' | 'failed';
    document?: Omit<DocumentRecord, 'extractedPages'>;
    error?: string;
  }> = [];

  for (const file of files) {
    const ext = path.extname(file.originalname).toLowerCase();
    const mimeType = resolveMimeType(file);

    if (!SUPPORTED_EXTENSIONS.has(ext) || !SUPPORTED_MIME_TYPES.has(mimeType)) {
      results.push({
        filename: file.originalname,
        status: 'failed',
        error: `Unsupported file type (${ext || file.mimetype}). Allowed: PDF, DOCX, TXT, MD.`,
      });
      continue;
    }

    if (file.size === 0) {
      results.push({
        filename: file.originalname,
        status: 'failed',
        error: 'Uploaded file is empty.',
      });
      continue;
    }

    const fileHash = computeSha256(file.buffer);
    const duplicate = await store.read((db) =>
      db.documents.find(
        (d) =>
          d.userId === userId &&
          d.knowledgeBaseId === knowledgeBaseId &&
          (d.fileHash === fileHash || d.filename.toLowerCase() === file.originalname.toLowerCase())
      )
    );

    if (duplicate) {
      results.push({
        filename: file.originalname,
        status: 'duplicate',
        error: `Duplicate document detected ("${duplicate.filename}" is already in this knowledge base).`,
      });
      continue;
    }

    const docId = crypto.randomUUID();
    const storagePath = await store.saveUploadedFile(userId, docId, ext, file.buffer);
    const now = new Date().toISOString();

    await store.mutate(async (db) => {
      db.documents.push({
        id: docId,
        userId,
        knowledgeBaseId,
        filename: file.originalname,
        storagePath,
        mimeType,
        fileSize: file.size,
        fileHash,
        pageCount: 0,
        chunkCount: 0,
        processingStatus: 'uploaded',
        processingError: null,
        embeddingModel: null,
        embeddingDimensions: null,
        extractedPages: [],
        createdAt: now,
        updatedAt: now,
      });
      await store.recomputeKnowledgeBaseCounts(db, knowledgeBaseId);
    });

    try {
      const processed = await processDocumentIngestion({
        documentId: docId,
        userId,
        buffer: file.buffer,
        backgroundForLargeDocs: true,
      });
      const { extractedPages: _pages, ...summary } = processed;
      results.push({
        filename: file.originalname,
        status: processed.processingStatus === 'indexed' ? 'indexed' : 'processing',
        document: summary,
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Document processing failed.';
      const failedDoc = await store.read((db) =>
        db.documents.find((d) => d.id === docId && d.userId === userId)
      );
      results.push({
        filename: file.originalname,
        status: 'failed',
        document: failedDoc ? (({ extractedPages: _p, ...r }) => r)(failedDoc) : undefined,
        error: message,
      });
    }
  }

  res.status(200).json({ results });
});

documentRouter.get('/', async (req: AuthenticatedRequest, res) => {
  const userId = req.user!.id;
  const kbId = typeof req.query.knowledgeBaseId === 'string' ? req.query.knowledgeBaseId : undefined;

  const docs = await store.read((db) =>
    db.documents
      .filter((d) => d.userId === userId && (!kbId || d.knowledgeBaseId === kbId))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map(({ extractedPages: _pages, ...rest }) => rest)
  );
  res.json({ documents: docs });
});

documentRouter.get('/:id', async (req: AuthenticatedRequest, res) => {
  const userId = req.user!.id;
  const id = String(req.params.id);

  const payload = await store.read((db) => {
    const doc = db.documents.find((d) => d.id === id && d.userId === userId);
    if (!doc) return null;
    const chunks = db.chunks
      .filter((c) => c.documentId === id && c.userId === userId)
      .sort((a, b) => a.chunkIndex - b.chunkIndex)
      .map(({ embedding: _emb, ...rest }) => rest);
    return { document: doc, chunks };
  });

  if (!payload) {
    res.status(404).json({ error: 'Document not found.' });
    return;
  }
  res.json(payload);
});

documentRouter.get('/:id/file', async (req: AuthenticatedRequest, res) => {
  const userId = req.user!.id;
  const id = String(req.params.id);

  const doc = await store.read((db) =>
    db.documents.find((d) => d.id === id && d.userId === userId)
  );
  if (!doc) {
    res.status(404).json({ error: 'Document not found.' });
    return;
  }

  try {
    const buffer = await store.readUploadedFile(doc.storagePath);
    res.setHeader('Content-Type', doc.mimeType);
    res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(doc.filename)}"`);
    res.send(buffer);
  } catch {
    res.status(404).json({ error: 'Original document binary not found in storage.' });
  }
});

documentRouter.get('/:id/status', async (req: AuthenticatedRequest, res) => {
  const userId = req.user!.id;
  const id = String(req.params.id);

  const doc = await store.read((db) =>
    db.documents.find((d) => d.id === id && d.userId === userId)
  );
  if (!doc) {
    res.status(404).json({ error: 'Document not found.' });
    return;
  }
  res.json({
    id: doc.id,
    processingStatus: doc.processingStatus,
    processingError: doc.processingError,
    pageCount: doc.pageCount,
    chunkCount: doc.chunkCount,
    updatedAt: doc.updatedAt,
  });
});

documentRouter.post('/:id/reprocess', async (req: AuthenticatedRequest, res) => {
  const userId = req.user!.id;
  const id = String(req.params.id);

  const doc = await store.read((db) =>
    db.documents.find((d) => d.id === id && d.userId === userId)
  );
  if (!doc) {
    res.status(404).json({ error: 'Document not found.' });
    return;
  }

  try {
    const buffer = await store.readUploadedFile(doc.storagePath);
    const updated = await processDocumentIngestion({
      documentId: doc.id,
      userId,
      buffer,
      backgroundForLargeDocs: true,
    });
    const { extractedPages: _pages, ...summary } = updated;
    res.json({ document: summary });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Reprocessing failed.';
    res.status(500).json({ error: message });
  }
});

documentRouter.delete('/:id', async (req: AuthenticatedRequest, res) => {
  const userId = req.user!.id;
  const id = String(req.params.id);

  const deletedPath = await store.mutate(async (db) => {
    const idx = db.documents.findIndex((d) => d.id === id && d.userId === userId);
    if (idx === -1) return null;
    const [removed] = db.documents.splice(idx, 1);
    db.chunks = db.chunks.filter((c) => !(c.documentId === id && c.userId === userId));
    await store.recomputeKnowledgeBaseCounts(db, removed.knowledgeBaseId);
    return removed.storagePath;
  });

  if (deletedPath === null) {
    res.status(404).json({ error: 'Document not found.' });
    return;
  }

  await store.deleteUploadedFile(deletedPath);
  res.json({ ok: true });
});
