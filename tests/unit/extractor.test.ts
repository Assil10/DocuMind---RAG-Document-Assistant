import { describe, expect, it } from 'vitest';
import {
  DocumentExtractionError,
  extractDocumentContent,
  normalizeText,
} from '../../src/backend/services/document/extractor.ts';

describe('Document Extractor', () => {
  it('normalizes whitespace, BOM, and excessive newlines while preserving paragraphs', () => {
    const raw = '\uFEFF# Title  \r\n\r\n\r\n\r\nFirst   paragraph.\r\nSecond line.   ';
    const normalized = normalizeText(raw);
    expect(normalized).toBe('# Title\n\nFirst paragraph.\nSecond line.');
  });

  it('extracts Markdown and TXT documents accurately', async () => {
    const mdBuf = Buffer.from('# ML Guide\n\nSupervised learning uses labeled pairs.', 'utf-8');
    const result = await extractDocumentContent(mdBuf, 'guide.md', 'text/markdown');
    expect(result.pageCount).toBe(1);
    expect(result.fullText).toContain('Supervised learning uses labeled pairs.');
  });

  it('rejects empty files, unsupported extensions, and corrupted PDFs cleanly', async () => {
    await expect(
      extractDocumentContent(Buffer.alloc(0), 'empty.txt', 'text/plain')
    ).rejects.toThrow(DocumentExtractionError);

    await expect(
      extractDocumentContent(Buffer.from('binary'), 'malware.exe', 'application/octet-stream')
    ).rejects.toThrow(/Unsupported document format/);

    await expect(
      extractDocumentContent(Buffer.from('not-a-valid-pdf'), 'broken.pdf', 'application/pdf')
    ).rejects.toThrow(DocumentExtractionError);
  });
});
