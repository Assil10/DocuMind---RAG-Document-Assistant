import { describe, expect, it } from 'vitest';
import type { DocumentChunk } from '../../src/shared/types.ts';
import {
  cosineSimilarity,
  getOverviewFallbackChunks,
  isOverviewQuery,
  searchChunks,
  tokenize,
} from '../../src/backend/services/retrieval/vectorSearch.ts';

function makeChunk(overrides: Partial<DocumentChunk>): DocumentChunk {
  return {
    id: overrides.id || 'c1',
    userId: overrides.userId || 'user-a',
    documentId: overrides.documentId || 'doc-1',
    knowledgeBaseId: overrides.knowledgeBaseId || 'kb-1',
    chunkIndex: overrides.chunkIndex ?? 0,
    content: overrides.content || 'Sample text',
    embedding: overrides.embedding || [1, 0, 0],
    pageNumber: overrides.pageNumber ?? 1,
    startOffset: 0,
    endOffset: 20,
    tokenCount: 5,
    metadata: {
      documentName: overrides.metadata?.documentName || 'doc.md',
      mimeType: 'text/markdown',
      heading: overrides.metadata?.heading,
    },
    createdAt: new Date().toISOString(),
  };
}

describe('Vector & Hybrid Retrieval', () => {
  it('computes exact cosine similarity', () => {
    expect(cosineSimilarity([1, 0], [1, 0])).toBeCloseTo(1, 5);
    expect(cosineSimilarity([1, 0], [0, 1])).toBeCloseTo(0, 5);
    expect(cosineSimilarity([3, 4], [6, 8])).toBeCloseTo(1, 5);
  });

  it('enforces strict user_id and knowledge_base_id isolation', () => {
    const chunks: DocumentChunk[] = [
      makeChunk({
        id: 'c-user-a-kb1',
        userId: 'user-a',
        knowledgeBaseId: 'kb-1',
        content: 'Supervised learning uses labeled datasets.',
        embedding: [0.95, 0.05, 0],
      }),
      makeChunk({
        id: 'c-user-b-kb1',
        userId: 'user-b',
        knowledgeBaseId: 'kb-1',
        content: 'Secret user B supervised learning data.',
        embedding: [1.0, 0, 0],
      }),
      makeChunk({
        id: 'c-user-a-kb2',
        userId: 'user-a',
        knowledgeBaseId: 'kb-2',
        content: 'Different knowledge base supervised learning data.',
        embedding: [1.0, 0, 0],
      }),
    ];

    const results = searchChunks({
      userId: 'user-a',
      knowledgeBaseId: 'kb-1',
      queryText: 'supervised learning',
      queryEmbedding: [1, 0, 0],
      chunks,
      topK: 5,
      similarityThreshold: 0.3,
      hybridSearch: true,
      rerankingEnabled: true,
    });

    expect(results).toHaveLength(1);
    expect(results[0].chunkId).toBe('c-user-a-kb1');
  });

  it('filters out results below similarity threshold', () => {
    const chunks = [
      makeChunk({
        id: 'low-sim',
        content: 'Unrelated gardening advice.',
        embedding: [0, 1, 0],
      }),
    ];

    const results = searchChunks({
      userId: 'user-a',
      knowledgeBaseId: 'kb-1',
      queryText: 'quantum physics',
      queryEmbedding: [1, 0, 0],
      chunks,
      topK: 5,
      similarityThreshold: 0.5,
      hybridSearch: false,
      rerankingEnabled: false,
    });

    expect(results).toHaveLength(0);
  });

  it('preserves accented French and German terms in lexical tokenization', () => {
    const tokens = tokenize('Étiquetage morphologique des catégories et Übung für Anfänger');
    expect(tokens).toContain('etiquetage');
    expect(tokens).toContain('categories');
    expect(tokens).toContain('ubung');
    expect(tokens).toContain('anfanger');
  });

  it('detects overview queries and selects representative fallback chunks', () => {
    expect(isOverviewQuery('What is this document about?')).toBe(true);
    expect(isOverviewQuery('Summarize the main topics')).toBe(true);
    expect(isOverviewQuery('What is the exact p-value in Table 2?')).toBe(false);

    const chunks = Array.from({ length: 10 }, (_, idx) =>
      makeChunk({ id: `c-${idx}`, chunkIndex: idx, content: `Section ${idx}` })
    );
    const picked = getOverviewFallbackChunks('user-a', 'kb-1', chunks, 3);
    expect(picked.map((c) => c.chunkId)).toEqual(['c-0', 'c-5', 'c-9']);
  });
});
