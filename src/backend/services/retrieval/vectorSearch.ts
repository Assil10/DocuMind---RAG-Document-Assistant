import type { DocumentChunk, RetrievedChunk } from '../../../shared/types.ts';

export interface RetrievalParams {
  userId: string;
  knowledgeBaseId: string;
  queryText: string;
  queryEmbedding: number[];
  chunks: DocumentChunk[];
  topK: number;
  similarityThreshold: number;
  hybridSearch: boolean;
  rerankingEnabled: boolean;
}

const STOPWORDS = new Set([
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'by', 'for', 'from', 'has', 'he',
  'in', 'is', 'it', 'its', 'of', 'on', 'that', 'the', 'to', 'was', 'were',
  'will', 'with', 'what', 'which', 'who', 'whom', 'whose', 'when', 'where',
  'why', 'how', 'do', 'does', 'did', 'can', 'could', 'would', 'should',
  'according', 'my', 'documents', 'document', 'please', 'explain', 'tell',
]);

export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length === 0 || b.length === 0 || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    const av = a[i];
    const bv = b[i];
    dot += av * bv;
    normA += av * av;
    normB += bv * bv;
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : dot / denom;
}

export function tokenize(text: string): string[] {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
    .split(/\s+/)
    .filter((t) => t.length > 1 && !STOPWORDS.has(t));
}

const OVERVIEW_PATTERNS = [
  /\bsummar(y|ize|ise|izing|ising)\b/i,
  /\boverview\b/i,
  /\bmain (idea|ideas|topic|topics|point|points|theme|themes)\b/i,
  /\bwhat is (this|the) (document|pdf|book|file|paper|course|text) about\b/i,
  /\bwhat does (this|the) (document|pdf|book|file|paper|course|text) (cover|say|contain|discuss|teach)\b/i,
  /\btell me about (this|the) (document|pdf|book|file|paper|course)\b/i,
  /\bresum(e|er)\b/i,
  /\bzusammenfass/i,
];

export function isOverviewQuery(queryText: string): boolean {
  const normalized = queryText.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
  return OVERVIEW_PATTERNS.some((re) => re.test(normalized));
}

export function getOverviewFallbackChunks(
  userId: string,
  knowledgeBaseId: string,
  chunks: DocumentChunk[],
  topK: number
): RetrievedChunk[] {
  const scoped = chunks
    .filter(
      (c) =>
        c.userId === userId &&
        c.knowledgeBaseId === knowledgeBaseId &&
        c.embedding.length > 0
    )
    .sort((a, b) => a.chunkIndex - b.chunkIndex);

  if (scoped.length === 0) return [];
  const count = Math.min(topK, scoped.length);
  const picked: DocumentChunk[] = [];
  if (scoped.length <= count) {
    picked.push(...scoped);
  } else {
    const step = (scoped.length - 1) / Math.max(1, count - 1);
    const seenIdx = new Set<number>();
    for (let i = 0; i < count; i++) {
      const idx = Math.min(scoped.length - 1, Math.round(i * step));
      if (!seenIdx.has(idx)) {
        seenIdx.add(idx);
        picked.push(scoped[idx]);
      }
    }
  }

  return picked.map((chunk) => ({
    chunkId: chunk.id,
    documentId: chunk.documentId,
    documentName: chunk.metadata.documentName,
    knowledgeBaseId: chunk.knowledgeBaseId,
    chunkIndex: chunk.chunkIndex,
    content: chunk.content,
    pageNumber: chunk.pageNumber,
    startOffset: chunk.startOffset,
    endOffset: chunk.endOffset,
    vectorScore: 0.25,
    lexicalScore: 0,
    rrfScore: 0.25,
    finalScore: 0.25,
    heading: chunk.metadata.heading,
  }));
}

function computeBm25Scores(queryTokens: string[], docs: DocumentChunk[]): Map<string, number> {
  const scores = new Map<string, number>();
  if (queryTokens.length === 0 || docs.length === 0) return scores;

  const docTokenLists = docs.map((d) => tokenize(d.content));
  const avgDocLen =
    docTokenLists.reduce((acc, tokens) => acc + tokens.length, 0) / Math.max(1, docs.length);

  const docFreq = new Map<string, number>();
  const uniqueQueryTerms = Array.from(new Set(queryTokens));

  for (const term of uniqueQueryTerms) {
    let df = 0;
    for (const tokens of docTokenLists) {
      if (tokens.includes(term)) df++;
    }
    docFreq.set(term, df);
  }

  const k1 = 1.5;
  const b = 0.75;
  const N = docs.length;

  for (let i = 0; i < docs.length; i++) {
    const tokens = docTokenLists[i];
    const docLen = tokens.length || 1;
    const tfMap = new Map<string, number>();
    for (const t of tokens) {
      tfMap.set(t, (tfMap.get(t) ?? 0) + 1);
    }

    let score = 0;
    for (const term of uniqueQueryTerms) {
      const tf = tfMap.get(term) ?? 0;
      if (tf === 0) continue;
      const df = docFreq.get(term) ?? 0;
      const idf = Math.log((N - df + 0.5) / (df + 0.5) + 1);
      const numerator = tf * (k1 + 1);
      const denominator = tf + k1 * (1 - b + b * (docLen / Math.max(1, avgDocLen)));
      score += idf * (numerator / denominator);
    }
    scores.set(docs[i].id, score);
  }

  // Normalize BM25 scores to [0, 1] for interpretable UI display
  let maxScore = 0;
  for (const val of scores.values()) {
    if (val > maxScore) maxScore = val;
  }
  if (maxScore > 0) {
    for (const [id, val] of scores.entries()) {
      scores.set(id, val / maxScore);
    }
  }

  return scores;
}

/**
 * Modular reranker: scores exact phrase hits, heading alignment, and query term coverage
 * alongside the base retrieval score.
 */
export function rerankChunks(
  queryText: string,
  candidates: RetrievedChunk[]
): RetrievedChunk[] {
  const queryLower = queryText.toLowerCase().trim();
  const queryTokens = Array.from(new Set(tokenize(queryText)));

  const reranked = candidates.map((c) => {
    const contentLower = c.content.toLowerCase();
    const headingLower = (c.heading || '').toLowerCase();

    let coverage = 0;
    if (queryTokens.length > 0) {
      const matched = queryTokens.filter((t) => contentLower.includes(t)).length;
      coverage = matched / queryTokens.length;
    }

    let headingBonus = 0;
    if (headingLower && queryTokens.some((t) => headingLower.includes(t))) {
      headingBonus = 0.08;
    }

    // Check bigram phrase match bonus
    let phraseBonus = 0;
    if (queryTokens.length >= 2) {
      for (let i = 0; i < queryTokens.length - 1; i++) {
        const bigram = `${queryTokens[i]} ${queryTokens[i + 1]}`;
        if (contentLower.includes(bigram)) {
          phraseBonus = 0.08;
          break;
        }
      }
    }
    if (queryLower.length >= 8 && contentLower.includes(queryLower)) {
      phraseBonus = 0.12;
    }

    const rerankScore = Math.min(
      1,
      c.finalScore * 0.72 + coverage * 0.2 + headingBonus + phraseBonus
    );
    return {
      ...c,
      rerankScore,
      finalScore: rerankScore,
    };
  });

  reranked.sort((a, b) => b.finalScore - a.finalScore);
  return reranked;
}

function jaccardSimilarity(a: string, b: string): number {
  const setA = new Set(tokenize(a));
  const setB = new Set(tokenize(b));
  if (setA.size === 0 || setB.size === 0) return 0;
  let intersection = 0;
  for (const item of setA) {
    if (setB.has(item)) intersection++;
  }
  const union = setA.size + setB.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

export function searchChunks(params: RetrievalParams): RetrievedChunk[] {
  // Enforce strict user + knowledge base isolation
  const scopedChunks = params.chunks.filter(
    (c) =>
      c.userId === params.userId &&
      c.knowledgeBaseId === params.knowledgeBaseId &&
      c.embedding.length > 0
  );

  if (scopedChunks.length === 0) return [];

  const vectorScored = scopedChunks.map((chunk) => ({
    chunk,
    vectorScore: cosineSimilarity(params.queryEmbedding, chunk.embedding),
  }));

  const vectorSorted = [...vectorScored].sort((a, b) => b.vectorScore - a.vectorScore);
  const vectorRankMap = new Map<string, number>();
  vectorSorted.forEach((item, idx) => {
    vectorRankMap.set(item.chunk.id, idx + 1);
  });

  const queryTokens = tokenize(params.queryText);
  const bm25Map = params.hybridSearch
    ? computeBm25Scores(queryTokens, scopedChunks)
    : new Map<string, number>();

  const lexicalSorted = [...scopedChunks].sort(
    (a, b) => (bm25Map.get(b.id) ?? 0) - (bm25Map.get(a.id) ?? 0)
  );
  const lexicalRankMap = new Map<string, number>();
  lexicalSorted.forEach((chunk, idx) => {
    const score = bm25Map.get(chunk.id) ?? 0;
    if (score > 0) {
      lexicalRankMap.set(chunk.id, idx + 1);
    }
  });

  const RRF_K = 60;
  const candidates: RetrievedChunk[] = [];

  for (const { chunk, vectorScore } of vectorScored) {
    const lexicalScore = bm25Map.get(chunk.id) ?? 0;
    const vecRank = vectorRankMap.get(chunk.id) ?? scopedChunks.length;
    const lexRank = lexicalRankMap.get(chunk.id);

    const rrfRaw =
      1 / (RRF_K + vecRank) + (params.hybridSearch && lexRank ? 1 / (RRF_K + lexRank) : 0);
    // Normalize RRF relative to theoretical max (2 / 61)
    const maxRrf = params.hybridSearch ? 2 / (RRF_K + 1) : 1 / (RRF_K + 1);
    const rrfScore = rrfRaw / maxRrf;

    const passesVectorThreshold = vectorScore >= params.similarityThreshold;
    const passesHybridBoost =
      params.hybridSearch &&
      lexicalScore >= 0.25 &&
      vectorScore >= Math.max(0.15, params.similarityThreshold - 0.18);

    if (!passesVectorThreshold && !passesHybridBoost) {
      continue;
    }

    const finalScore = params.hybridSearch
      ? Math.min(1, vectorScore * 0.7 + rrfScore * 0.3)
      : vectorScore;

    candidates.push({
      chunkId: chunk.id,
      documentId: chunk.documentId,
      documentName: chunk.metadata.documentName,
      knowledgeBaseId: chunk.knowledgeBaseId,
      chunkIndex: chunk.chunkIndex,
      content: chunk.content,
      pageNumber: chunk.pageNumber,
      startOffset: chunk.startOffset,
      endOffset: chunk.endOffset,
      vectorScore,
      lexicalScore,
      rrfScore,
      finalScore,
      heading: chunk.metadata.heading,
    });
  }

  candidates.sort((a, b) => b.finalScore - a.finalScore);

  const poolSize = Math.max(params.topK * 3, 15);
  let ordered = candidates.slice(0, poolSize);

  if (params.rerankingEnabled && ordered.length > 1) {
    ordered = rerankChunks(params.queryText, ordered);
  }

  // Deduplicate near-identical overlapping chunks (>88% token Jaccard)
  const deduplicated: RetrievedChunk[] = [];
  for (const item of ordered) {
    const isNearDup = deduplicated.some(
      (kept) =>
        kept.documentId === item.documentId &&
        jaccardSimilarity(kept.content, item.content) > 0.88
    );
    if (!isNearDup) {
      deduplicated.push(item);
    }
    if (deduplicated.length >= params.topK) break;
  }

  return deduplicated;
}
