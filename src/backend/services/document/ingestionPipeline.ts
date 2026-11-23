import crypto from 'crypto';
import type { DocumentChunk, DocumentRecord } from '../../../shared/types.ts';
import { store } from '../../repositories/store.ts';
import { chunkExtractedPages } from './chunker.ts';
import { extractDocumentContent } from './extractor.ts';
import { embedTexts } from '../embedding/geminiEmbedding.ts';

export async function processDocumentIngestion(params: {
  documentId: string;
  userId: string;
  buffer: Buffer;
}): Promise<DocumentRecord> {
  const { documentId, userId, buffer } = params;

  const doc = await store.read((db) =>
    db.documents.find((d) => d.id === documentId && d.userId === userId)
  );
  if (!doc) {
    throw new Error('Document record not found.');
  }

  const config = await store.getUserRagConfig(userId);

  const setStatus = async (
    status: DocumentRecord['processingStatus'],
    patch: Partial<DocumentRecord> = {}
  ): Promise<DocumentRecord> => {
    return store.mutate((db) => {
      const target = db.documents.find((d) => d.id === documentId && d.userId === userId);
      if (!target) throw new Error('Document disappeared during processing.');
      target.processingStatus = status;
      target.updatedAt = new Date().toISOString();
      Object.assign(target, patch);
      return { ...target };
    });
  };

  try {
    // Step 2 & 3: Extract and preprocess text
    await setStatus('extracting', { processingError: null });
    const extracted = await extractDocumentContent(buffer, doc.filename, doc.mimeType);

    // Step 4: Chunking
    await setStatus('chunking', {
      pageCount: extracted.pageCount,
      extractedPages: extracted.pages,
    });

    const rawChunks = chunkExtractedPages(extracted.pages, {
      chunkSize: config.chunkSize,
      chunkOverlap: config.chunkOverlap,
    });

    if (rawChunks.length === 0) {
      throw new Error('Document produced zero valid text chunks.');
    }

    // Step 5: Generate real Gemini embeddings
    await setStatus('embedding');
    const embeddingResult = await embedTexts(
      rawChunks.map((c) => c.content),
      config.embeddingModel
    );

    const now = new Date().toISOString();
    const finalChunks: DocumentChunk[] = rawChunks.map((c, idx) => ({
      id: c.id,
      userId,
      documentId: doc.id,
      knowledgeBaseId: doc.knowledgeBaseId,
      chunkIndex: c.chunkIndex,
      content: c.content,
      embedding: embeddingResult.embeddings[idx],
      pageNumber: c.pageNumber,
      startOffset: c.startOffset,
      endOffset: c.endOffset,
      tokenCount: c.tokenCount,
      metadata: {
        heading: c.heading,
        documentName: doc.filename,
        mimeType: doc.mimeType,
      },
      createdAt: now,
    }));

    // Step 6 & 7: Atomically replace any prior chunks for this doc and mark Indexed
    const indexedDoc = await store.mutate(async (db) => {
      db.chunks = db.chunks.filter((c) => c.documentId !== doc.id);
      db.chunks.push(...finalChunks);

      const target = db.documents.find((d) => d.id === doc.id && d.userId === userId);
      if (!target) throw new Error('Document missing at completion step.');
      target.processingStatus = 'indexed';
      target.processingError = null;
      target.pageCount = extracted.pageCount;
      target.chunkCount = finalChunks.length;
      target.embeddingModel = embeddingResult.model;
      target.embeddingDimensions = embeddingResult.dimensions;
      target.extractedPages = extracted.pages;
      target.updatedAt = new Date().toISOString();

      await store.recomputeKnowledgeBaseCounts(db, target.knowledgeBaseId);
      return { ...target };
    });

    return indexedDoc;
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Document processing failed unexpectedly.';
    await store.mutate(async (db) => {
      // Ensure no partial chunks remain on failure
      db.chunks = db.chunks.filter((c) => c.documentId !== doc.id);
      const target = db.documents.find((d) => d.id === doc.id && d.userId === userId);
      if (target) {
        target.processingStatus = 'failed';
        target.processingError = message;
        target.chunkCount = 0;
        target.updatedAt = new Date().toISOString();
        await store.recomputeKnowledgeBaseCounts(db, target.knowledgeBaseId);
      }
    });
    throw err;
  }
}

export function computeSha256(buffer: Buffer): string {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}
