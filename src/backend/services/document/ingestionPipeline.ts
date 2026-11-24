import crypto from 'crypto';
import type { DocumentChunk, DocumentRecord, ExtractedPage } from '../../../shared/types.ts';
import { store } from '../../repositories/store.ts';
import { chunkExtractedPages, type RawChunk } from './chunker.ts';
import { extractDocumentContent } from './extractor.ts';
import { embedTexts } from '../embedding/geminiEmbedding.ts';

const BACKGROUND_CHUNK_THRESHOLD = 60;

async function finalizeEmbeddingsAndIndex(params: {
  documentId: string;
  userId: string;
  filename: string;
  mimeType: string;
  knowledgeBaseId: string;
  pageCount: number;
  pages: ExtractedPage[];
  rawChunks: RawChunk[];
  embeddingModel: string;
}): Promise<DocumentRecord> {
  const {
    documentId,
    userId,
    filename,
    mimeType,
    knowledgeBaseId,
    pageCount,
    pages,
    rawChunks,
    embeddingModel,
  } = params;

  try {
    const embeddingResult = await embedTexts(
      rawChunks.map((c) => c.content),
      {
        model: embeddingModel,
        onProgress: async (embeddedCount, totalCount) => {
          await store.mutate((db) => {
            const target = db.documents.find(
              (d) => d.id === documentId && d.userId === userId
            );
            if (target && target.processingStatus === 'embedding') {
              target.embeddedChunkCount = embeddedCount;
              target.totalChunksToEmbed = totalCount;
              target.updatedAt = new Date().toISOString();
            }
          });
        },
      }
    );

    const now = new Date().toISOString();
    const finalChunks: DocumentChunk[] = rawChunks.map((c, idx) => ({
      id: c.id,
      userId,
      documentId,
      knowledgeBaseId,
      chunkIndex: c.chunkIndex,
      content: c.content,
      embedding: embeddingResult.embeddings[idx],
      pageNumber: c.pageNumber,
      startOffset: c.startOffset,
      endOffset: c.endOffset,
      tokenCount: c.tokenCount,
      metadata: {
        heading: c.heading,
        documentName: filename,
        mimeType,
      },
      createdAt: now,
    }));

    return await store.mutate(async (db) => {
      db.chunks = db.chunks.filter((c) => c.documentId !== documentId);
      db.chunks.push(...finalChunks);

      const target = db.documents.find((d) => d.id === documentId && d.userId === userId);
      if (!target) throw new Error('Document missing at completion step.');
      target.processingStatus = 'indexed';
      target.processingError = null;
      target.pageCount = pageCount;
      target.chunkCount = finalChunks.length;
      target.embeddedChunkCount = finalChunks.length;
      target.totalChunksToEmbed = finalChunks.length;
      target.embeddingModel = embeddingResult.model;
      target.embeddingDimensions = embeddingResult.dimensions;
      target.extractedPages = pages;
      target.updatedAt = new Date().toISOString();

      await store.recomputeKnowledgeBaseCounts(db, target.knowledgeBaseId);
      return { ...target };
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Document processing failed unexpectedly.';
    await store.mutate(async (db) => {
      db.chunks = db.chunks.filter((c) => c.documentId !== documentId);
      const target = db.documents.find((d) => d.id === documentId && d.userId === userId);
      if (target) {
        target.processingStatus = 'failed';
        target.processingError = message;
        target.chunkCount = 0;
        target.embeddedChunkCount = 0;
        target.updatedAt = new Date().toISOString();
        await store.recomputeKnowledgeBaseCounts(db, target.knowledgeBaseId);
      }
    });
    throw err;
  }
}

export async function processDocumentIngestion(params: {
  documentId: string;
  userId: string;
  buffer: Buffer;
  backgroundForLargeDocs?: boolean;
}): Promise<DocumentRecord> {
  const { documentId, userId, buffer, backgroundForLargeDocs = false } = params;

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
    await setStatus('extracting', { processingError: null });
    const extracted = await extractDocumentContent(buffer, doc.filename, doc.mimeType);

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

    const embeddingDoc = await setStatus('embedding', {
      embeddedChunkCount: 0,
      totalChunksToEmbed: rawChunks.length,
    });

    const jobParams = {
      documentId: doc.id,
      userId,
      filename: doc.filename,
      mimeType: doc.mimeType,
      knowledgeBaseId: doc.knowledgeBaseId,
      pageCount: extracted.pageCount,
      pages: extracted.pages,
      rawChunks,
      embeddingModel: config.embeddingModel,
    };

    if (backgroundForLargeDocs && rawChunks.length > BACKGROUND_CHUNK_THRESHOLD) {
      // Run paced embedding asynchronously so large PDFs don't hit HTTP request timeouts
      finalizeEmbeddingsAndIndex(jobParams).catch((err) => {
        console.error(`Background embedding failed for ${doc.filename}:`, err);
      });
      return embeddingDoc;
    }

    return await finalizeEmbeddingsAndIndex(jobParams);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Document processing failed unexpectedly.';
    await store.mutate(async (db) => {
      db.chunks = db.chunks.filter((c) => c.documentId !== doc.id);
      const target = db.documents.find((d) => d.id === doc.id && d.userId === userId);
      if (target) {
        target.processingStatus = 'failed';
        target.processingError = message;
        target.chunkCount = 0;
        target.embeddedChunkCount = 0;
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
