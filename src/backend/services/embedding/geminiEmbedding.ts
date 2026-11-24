import { getGeminiClient } from '../../config/gemini.ts';

export interface EmbeddingBatchResult {
  embeddings: number[][];
  model: string;
  dimensions: number;
}

export interface EmbedTextsOptions {
  model?: string;
  taskType?: 'RETRIEVAL_DOCUMENT' | 'RETRIEVAL_QUERY';
  onProgress?: (embeddedCount: number, totalCount: number) => void | Promise<void>;
}

const MAX_RETRIES = 6;
const BASE_DELAY_MS = 1000;
const BATCH_SIZE = 16;
const LARGE_DOC_PACING_THRESHOLD = 80;
const LARGE_DOC_BATCH_DELAY_MS = 10500; // ~91 chunks/min to stay within Free Tier 100 RPM

export function isRetryableError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes('429') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('503') ||
    msg.includes('500') ||
    msg.includes('UNAVAILABLE') ||
    msg.toLowerCase().includes('high demand') ||
    msg.includes('ECONNRESET') ||
    msg.includes('ETIMEDOUT')
  );
}

export function parseRetryDelayMs(err: unknown): number | null {
  const raw = err instanceof Error ? err.message : String(err);

  // Match "Please retry in 46.157416581s"
  const secFloatMatch = raw.match(/retry in\s+(\d+(?:\.\d+)?)s/i);
  if (secFloatMatch) {
    const ms = Math.ceil(Number(secFloatMatch[1]) * 1000) + 1500;
    return Math.min(75000, Math.max(2000, ms));
  }

  // Match "retryDelay":"46s"
  const retryInfoMatch = raw.match(/"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/i);
  if (retryInfoMatch) {
    const ms = Math.ceil(Number(retryInfoMatch[1]) * 1000) + 1500;
    return Math.min(75000, Math.max(2000, ms));
  }

  return null;
}

export function formatGeminiError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('503') || raw.includes('UNAVAILABLE') || raw.toLowerCase().includes('high demand')) {
    return 'Gemini AI is temporarily experiencing high demand (503). Please wait a few seconds and retry.';
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429')) {
    const delayMatch = raw.match(/retry in\s+(\d+(?:\.\d+)?)s/i);
    const waitHint = delayMatch ? ` Retry suggested in ~${Math.ceil(Number(delayMatch[1]))}s.` : '';
    return `Gemini API rate limit reached.${waitHint} Please wait a moment and retry, or check your API plan in Settings > Secrets.`;
  }
  if (raw.includes('API_KEY_INVALID') || raw.includes('400')) {
    return 'Gemini API key is invalid or the request was rejected. Check your key in Settings > Secrets.';
  }
  if (raw.includes('PERMISSION_DENIED') || raw.includes('403')) {
    return 'Gemini API permission denied. Verify your API key in Settings > Secrets.';
  }
  return raw.length > 260 ? `${raw.slice(0, 260)}...` : raw;
}

async function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function withExponentialBackoff<T>(
  fn: () => Promise<T>,
  maxRetries: number = MAX_RETRIES
): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      if (!isRetryableError(err) || attempt === maxRetries) {
        throw err;
      }
      const serverSuggestedMs = parseRetryDelayMs(err);
      const jitter = Math.floor(Math.random() * 500);
      const backoffMs = BASE_DELAY_MS * Math.pow(2, attempt) + jitter;
      const delay = serverSuggestedMs ? Math.max(serverSuggestedMs, backoffMs) : backoffMs;
      await sleep(delay);
    }
  }
  throw lastErr;
}

export async function embedTexts(
  texts: string[],
  modelOrOptions: string | EmbedTextsOptions = 'gemini-embedding-2'
): Promise<EmbeddingBatchResult> {
  const opts: EmbedTextsOptions =
    typeof modelOrOptions === 'string' ? { model: modelOrOptions } : modelOrOptions;
  const model = opts.model || 'gemini-embedding-2';
  const taskType = opts.taskType ?? 'RETRIEVAL_DOCUMENT';

  if (texts.length === 0) {
    return { embeddings: [], model, dimensions: 0 };
  }

  const ai = getGeminiClient();
  const allEmbeddings: number[][] = [];
  const shouldPace = texts.length > LARGE_DOC_PACING_THRESHOLD;

  for (let i = 0; i < texts.length; i += BATCH_SIZE) {
    if (shouldPace && i > 0) {
      await sleep(LARGE_DOC_BATCH_DELAY_MS);
    }

    const batch = texts.slice(i, i + BATCH_SIZE);
    const contentItems = batch.map((text) => ({
      role: 'user',
      parts: [{ text }],
    }));

    let response;
    try {
      response = await withExponentialBackoff(() =>
        ai.models.embedContent({
          model,
          contents: contentItems,
          config: { taskType },
        })
      );
    } catch (err) {
      throw new Error(formatGeminiError(err), { cause: err });
    }

    const vectors = response.embeddings;
    if (!vectors || vectors.length !== batch.length) {
      throw new Error(
        `Embedding API returned ${vectors?.length ?? 0} vectors for batch of ${batch.length} chunks.`
      );
    }

    for (const v of vectors) {
      if (!v.values || v.values.length === 0) {
        throw new Error('Embedding API returned an empty vector.');
      }
      allEmbeddings.push(v.values);
    }

    if (opts.onProgress) {
      await opts.onProgress(allEmbeddings.length, texts.length);
    }
  }

  const dimensions = allEmbeddings[0]?.length ?? 0;
  return {
    embeddings: allEmbeddings,
    model,
    dimensions,
  };
}

export async function embedQuery(
  query: string,
  model = 'gemini-embedding-2'
): Promise<number[]> {
  const trimmed = query.trim();
  if (!trimmed) {
    throw new Error('Cannot generate embedding for empty query.');
  }
  const result = await embedTexts([trimmed], {
    model,
    taskType: 'RETRIEVAL_QUERY',
  });
  return result.embeddings[0];
}
