import crypto from 'crypto';
import type { ExtractedPage } from '../../../shared/types.ts';

export interface ChunkingOptions {
  chunkSize: number;
  chunkOverlap: number;
}

export interface RawChunk {
  id: string;
  chunkIndex: number;
  content: string;
  pageNumber: number | null;
  startOffset: number;
  endOffset: number;
  tokenCount: number;
  heading?: string;
}

/**
 * Estimates token count using word/punctuation-aware subword approximation
 * (~1.3 tokens per word, or ~4 chars per token for dense strings).
 */
export function estimateTokens(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  const words = trimmed.split(/\s+/).length;
  const charEstimate = Math.ceil(trimmed.length / 4);
  const wordEstimate = Math.ceil(words * 1.3);
  return Math.max(1, Math.round((charEstimate + wordEstimate) / 2));
}

function detectHeading(text: string): string | undefined {
  const lines = text.split('\n').map((l) => l.trim());
  for (const line of lines.slice(0, 3)) {
    const mdMatch = line.match(/^#{1,4}\s+(.{2,100})$/);
    if (mdMatch) return mdMatch[1].trim();
    if (
      line.length >= 4 &&
      line.length <= 80 &&
      !line.endsWith('.') &&
      !line.endsWith(',') &&
      /^[A-Z0-9][A-Za-z0-9\s:–—\-()&/]+$/.test(line)
    ) {
      return line;
    }
  }
  return undefined;
}

/**
 * Splits a block of text into sentence/paragraph segments while keeping boundaries intact.
 */
function splitIntoSemanticUnits(text: string): string[] {
  const paragraphs = text.split(/\n{2,}/);
  const units: string[] = [];

  for (const para of paragraphs) {
    const cleanPara = para.trim();
    if (!cleanPara) continue;
    // If paragraph is reasonably sized, keep whole paragraph as a unit;
    // otherwise split on sentence boundaries.
    if (estimateTokens(cleanPara) <= 220) {
      units.push(cleanPara);
    } else {
      const sentences = cleanPara
        .split(/(?<=[.!?])\s+(?=[A-Z0-9"'(\[])/)
        .map((s) => s.trim())
        .filter(Boolean);
      if (sentences.length > 1) {
        units.push(...sentences);
      } else {
        // Long single sentence or list: split by newlines or word slices
        const subLines = cleanPara.split(/\n+/).map((s) => s.trim()).filter(Boolean);
        units.push(...subLines);
      }
    }
  }
  return units;
}

function forceSplitLongUnit(unit: string, maxTokens: number): string[] {
  if (estimateTokens(unit) <= maxTokens) return [unit];
  const words = unit.split(/\s+/);
  const pieces: string[] = [];
  let current: string[] = [];
  for (const word of words) {
    current.push(word);
    if (estimateTokens(current.join(' ')) >= maxTokens) {
      pieces.push(current.join(' '));
      current = [];
    }
  }
  if (current.length > 0) {
    pieces.push(current.join(' '));
  }
  return pieces;
}

export function chunkExtractedPages(
  pages: ExtractedPage[],
  options: ChunkingOptions
): RawChunk[] {
  const targetTokens = Math.max(100, Math.min(4000, options.chunkSize || 800));
  const overlapTokens = Math.max(0, Math.min(Math.floor(targetTokens * 0.6), options.chunkOverlap || 150));

  const chunks: RawChunk[] = [];
  let globalOffset = 0;
  let chunkIndex = 0;
  let activeHeading: string | undefined;

  let currentUnits: Array<{ text: string; pageNumber: number }> = [];
  let currentTokens = 0;
  let chunkStartOffset = 0;

  const flushChunk = () => {
    if (currentUnits.length === 0) return;
    const content = currentUnits.map((u) => u.text).join('\n\n').trim();
    if (!content) return;

    const detected = detectHeading(content);
    if (detected) activeHeading = detected;

    const startOffset = chunkStartOffset;
    const endOffset = startOffset + content.length;

    chunks.push({
      id: crypto.randomUUID(),
      chunkIndex,
      content,
      pageNumber: currentUnits[0].pageNumber,
      startOffset,
      endOffset,
      tokenCount: estimateTokens(content),
      heading: detected ?? activeHeading,
    });
    chunkIndex++;
  };

  for (const page of pages) {
    const pageText = page.text.trim();
    if (!pageText) continue;

    const rawUnits = splitIntoSemanticUnits(pageText);
    const units = rawUnits.flatMap((u) => forceSplitLongUnit(u, targetTokens));

    for (const unitText of units) {
      const unitTokens = estimateTokens(unitText);
      if (currentUnits.length > 0 && currentTokens + unitTokens > targetTokens) {
        flushChunk();

        // Build overlap tail from trailing units of the flushed chunk
        const overlapUnits: Array<{ text: string; pageNumber: number }> = [];
        let overlapCount = 0;
        for (let i = currentUnits.length - 1; i >= 0; i--) {
          const candidate = currentUnits[i];
          const candTokens = estimateTokens(candidate.text);
          if (overlapCount + candTokens > overlapTokens && overlapUnits.length > 0) {
            break;
          }
          overlapUnits.unshift(candidate);
          overlapCount += candTokens;
          if (overlapCount >= overlapTokens) break;
        }

        const prevChunkLength = currentUnits.map((u) => u.text).join('\n\n').length;
        const overlapLength = overlapUnits.map((u) => u.text).join('\n\n').length;
        chunkStartOffset = chunkStartOffset + Math.max(0, prevChunkLength - overlapLength);
        currentUnits = [...overlapUnits, { text: unitText, pageNumber: page.pageNumber }];
        currentTokens = overlapCount + unitTokens;
      } else {
        if (currentUnits.length === 0) {
          chunkStartOffset = globalOffset;
        }
        currentUnits.push({ text: unitText, pageNumber: page.pageNumber });
        currentTokens += unitTokens;
      }
    }

    globalOffset += pageText.length + 2;
  }

  flushChunk();

  return chunks;
}
