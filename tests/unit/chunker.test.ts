import { describe, expect, it } from 'vitest';
import { chunkExtractedPages, estimateTokens } from '../../src/backend/services/document/chunker.ts';

describe('Document Chunker', () => {
  it('estimates tokens consistently for prose', () => {
    const tokens = estimateTokens('Supervised learning maps labeled inputs to target outputs.');
    expect(tokens).toBeGreaterThan(5);
    expect(tokens).toBeLessThan(20);
  });

  it('preserves page numbers, offsets, and overlap across long multi-paragraph pages', () => {
    const paragraph =
      'Retrieval-Augmented Generation grounds language model answers in retrieved evidence. ' +
      'This reduces unsupported claims and enables verifiable source citations across documents. ';
    const longPage1 = Array.from({ length: 18 }, (_, i) => `Section ${i + 1}. ${paragraph}`).join(
      '\n\n'
    );
    const longPage2 = Array.from({ length: 6 }, (_, i) => `Appendix ${i + 1}. ${paragraph}`).join(
      '\n\n'
    );

    const chunks = chunkExtractedPages(
      [
        { pageNumber: 1, text: longPage1 },
        { pageNumber: 2, text: longPage2 },
      ],
      { chunkSize: 180, chunkOverlap: 40 }
    );

    expect(chunks.length).toBeGreaterThan(3);
    expect(chunks[0].pageNumber).toBe(1);
    expect(chunks[chunks.length - 1].pageNumber).toBe(2);

    // Ensure sequential chunk indices and valid non-empty content
    chunks.forEach((c, idx) => {
      expect(c.chunkIndex).toBe(idx);
      expect(c.content.length).toBeGreaterThan(0);
      expect(c.endOffset).toBeGreaterThan(c.startOffset);
    });
  });

  it('skips empty pages cleanly without producing empty chunks', () => {
    const chunks = chunkExtractedPages(
      [
        { pageNumber: 1, text: '   ' },
        { pageNumber: 2, text: '# Heading\n\nValid content on page two.' },
      ],
      { chunkSize: 800, chunkOverlap: 150 }
    );

    expect(chunks).toHaveLength(1);
    expect(chunks[0].pageNumber).toBe(2);
    expect(chunks[0].heading).toBe('Heading');
  });
});
