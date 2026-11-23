import mammoth from 'mammoth';
import path from 'path';
import { pathToFileURL } from 'url';
import type { ExtractedPage } from '../../../shared/types.ts';

export interface ExtractionResult {
  pages: ExtractedPage[];
  pageCount: number;
  fullText: string;
}

export class DocumentExtractionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DocumentExtractionError';
  }
}

/**
 * Normalizes extracted text while preserving paragraph boundaries,
 * meaningful headings, and Unicode characters.
 */
export function normalizeText(raw: string): string {
  if (!raw) return '';
  return raw
    .replace(/^\uFEFF/, '')
    .normalize('NFC')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/\u0000/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n[ \t]+/g, '\n')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

async function extractPdfPages(buffer: Buffer): Promise<ExtractedPage[]> {
  if (!buffer || buffer.length === 0) {
    throw new DocumentExtractionError('PDF file is empty.');
  }

  // Dynamic import of pdfjs-dist legacy Node build
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const workerPath = path.resolve(
    process.cwd(),
    'node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs'
  );
  if (pdfjs.GlobalWorkerOptions) {
    pdfjs.GlobalWorkerOptions.workerSrc = pathToFileURL(workerPath).href;
  }

  let doc;
  try {
    const loadingTask = pdfjs.getDocument({
      data: new Uint8Array(buffer),
      useSystemFonts: true,
      disableFontFace: true,
    });
    doc = await loadingTask.promise;
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Unable to parse PDF structure.';
    throw new DocumentExtractionError(`Corrupted or unreadable PDF file: ${msg}`);
  }

  const pages: ExtractedPage[] = [];
  try {
    for (let pageNum = 1; pageNum <= doc.numPages; pageNum++) {
      const page = await doc.getPage(pageNum);
      const textContent = await page.getTextContent();
      const lines: string[] = [];
      let currentLine = '';
      let lastY: number | null = null;

      for (const item of textContent.items) {
        if (!('str' in item)) continue;
        const str = item.str;
        const transform = 'transform' in item ? item.transform : undefined;
        const y = Array.isArray(transform) ? transform[5] : null;

        if (lastY !== null && y !== null && Math.abs(y - lastY) > 4) {
          if (currentLine.trim()) {
            lines.push(currentLine.trim());
          }
          currentLine = str;
        } else {
          currentLine += (currentLine && str && !currentLine.endsWith(' ') && !str.startsWith(' ') ? ' ' : '') + str;
        }
        if (y !== null) {
          lastY = y;
        }
      }
      if (currentLine.trim()) {
        lines.push(currentLine.trim());
      }

      const pageText = normalizeText(lines.join('\n'));
      pages.push({
        pageNumber: pageNum,
        text: pageText,
      });
    }
  } finally {
    await doc.cleanup();
  }

  return pages;
}

async function extractDocxPages(buffer: Buffer): Promise<ExtractedPage[]> {
  if (!buffer || buffer.length === 0) {
    throw new DocumentExtractionError('DOCX file is empty.');
  }
  try {
    const result = await mammoth.extractRawText({ buffer });
    const normalized = normalizeText(result.value || '');
    if (!normalized) {
      throw new DocumentExtractionError('DOCX file contains no extractable text.');
    }
    return [{ pageNumber: 1, text: normalized }];
  } catch (err: unknown) {
    if (err instanceof DocumentExtractionError) throw err;
    const msg = err instanceof Error ? err.message : 'Unable to parse DOCX archive.';
    throw new DocumentExtractionError(`Failed to extract DOCX content: ${msg}`);
  }
}

function extractTextOrMarkdown(buffer: Buffer): ExtractedPage[] {
  if (!buffer || buffer.length === 0) {
    throw new DocumentExtractionError('Text document is empty.');
  }
  const decoded = normalizeText(buffer.toString('utf-8'));
  if (!decoded) {
    throw new DocumentExtractionError('Document contains only whitespace or unreadable characters.');
  }
  return [{ pageNumber: 1, text: decoded }];
}

export async function extractDocumentContent(
  buffer: Buffer,
  filename: string,
  mimeType: string
): Promise<ExtractionResult> {
  const ext = path.extname(filename).toLowerCase();
  let pages: ExtractedPage[];

  if (ext === '.pdf' || mimeType === 'application/pdf') {
    pages = await extractPdfPages(buffer);
  } else if (
    ext === '.docx' ||
    mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ) {
    pages = await extractDocxPages(buffer);
  } else if (
    ext === '.txt' ||
    ext === '.md' ||
    mimeType === 'text/plain' ||
    mimeType === 'text/markdown' ||
    mimeType === 'text/x-markdown'
  ) {
    pages = extractTextOrMarkdown(buffer);
  } else {
    throw new DocumentExtractionError(
      `Unsupported document format (${ext || mimeType}). Supported formats: PDF, DOCX, TXT, MD.`
    );
  }

  const nonEmptyPages = pages.filter((p) => p.text.trim().length > 0);
  if (nonEmptyPages.length === 0) {
    throw new DocumentExtractionError(
      'No extractable text found in document. Scanned image-only PDFs without OCR text layer are not supported.'
    );
  }

  const fullText = nonEmptyPages.map((p) => p.text).join('\n\n');
  return {
    pages,
    pageCount: pages.length,
    fullText,
  };
}
