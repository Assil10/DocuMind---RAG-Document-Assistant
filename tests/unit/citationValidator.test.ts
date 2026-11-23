import { describe, expect, it } from 'vitest';
import type { RetrievedChunk } from '../../src/shared/types.ts';
import {
  buildContextPrompt,
  validateAndResolveCitations,
} from '../../src/backend/services/rag/ragPipeline.ts';

describe('Citation Validation & Context Construction', () => {
  const retrieved: RetrievedChunk[] = [
    {
      chunkId: 'chunk-real-1',
      documentId: 'doc-1',
      documentName: 'ML_Text.pdf',
      knowledgeBaseId: 'kb-1',
      chunkIndex: 0,
      content: 'Supervised learning requires labeled training pairs.',
      pageNumber: 3,
      startOffset: 0,
      endOffset: 52,
      vectorScore: 0.91,
      lexicalScore: 0.85,
      rrfScore: 0.95,
      finalScore: 0.92,
    },
  ];

  it('retains only verified retrieved chunk IDs and strips fabricated IDs', () => {
    const citations = validateAndResolveCitations(
      ['chunk-real-1', 'chunk-hallucinated-999', 'chunk-real-1'],
      retrieved
    );

    expect(citations).toHaveLength(1);
    expect(citations[0].chunkId).toBe('chunk-real-1');
    expect(citations[0].documentName).toBe('ML_Text.pdf');
    expect(citations[0].pageNumber).toBe(3);
  });

  it('wraps passages in untrusted XML data delimiters', () => {
    const context = buildContextPrompt(retrieved);
    expect(context).toContain('<retrieved_passage chunk_id="chunk-real-1"');
    expect(context).toContain('document="ML_Text.pdf"');
    expect(context).toContain('page="3"');
    expect(context).toContain('</retrieved_passage>');
  });
});
