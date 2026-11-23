import { getGeminiClient } from '../../config/gemini.ts';

export interface EmbeddingBatchResult {
  embeddings: number[][];
  model: string;
  dimensions: number;
}

const MAX_RETRIES = 4;
const BASE_DELAY_MS = 600;
const BATCH_SIZE = 16;

function isRetryableError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes('429') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('503') ||
    msg.includes('500') ||
    msg.includes('UNAVAILABLE') ||
    msg.includes('ECONNRESET') ||
    msg.includes('ETIMEDOUT')
  );
}

async function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function withExponentialBackoff<T>(fn: () => Promise<T>): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      if (!isRetryableError(err) || attempt === MAX_RETRIES) {
        throw err;
      }
      const jitter = Math.floor(Math.random() * 250);
      const delay = BASE_DELAY_MS * Math.pow(2, attempt) + jitter;
      await sleep(delay);
    }
  }
  throw lastErr;
}

export async function embedTexts(
  texts: string[],
  model = 'gemini-embedding-2'
): Promise<EmbeddingBatchResult> {
  if (texts.length === 0) {
    return { embeddings: [], model, dimensions: 0 };
  }

  const ai = getGeminiClient();
  const allEmbeddings: number[][] = [];

  for (let i = 0; i < texts.length; i += BATCH_SIZE) {
    const batch = texts.slice(i, i + BATCH_SIZE);
    const contentItems = batch.map((text) => ({
      role: 'user',
      parts: [{ text }],
    }));

    const response = await withExponentialBackoff(() =>
      ai.models.embedContent({
        model,
        contents: contentItems,
      })
    );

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
  const result = await embedTexts([trimmed], model);
  return result.embeddings[0];
}
