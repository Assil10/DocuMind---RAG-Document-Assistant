import crypto from 'crypto';
import type {
  ComparisonRunResult,
  DocumentChunk,
  EvaluationCategory,
  EvaluationMetricsSummary,
  EvaluationQuestion,
  EvaluationResult,
  RagConfig,
} from '../../../shared/types.ts';
import { embedQuery } from '../embedding/geminiEmbedding.ts';
import { executeRagQuery } from '../rag/ragPipeline.ts';
import { searchChunks } from '../retrieval/vectorSearch.ts';

export function computeRecallAtK(retrievedIds: string[], relevantIds: string[]): number {
  if (relevantIds.length === 0) return 1; // Unanswerable question has no relevant chunks expected
  const relSet = new Set(relevantIds);
  const hits = retrievedIds.filter((id) => relSet.has(id)).length;
  return hits / relSet.size;
}

export function computePrecisionAtK(
  retrievedIds: string[],
  relevantIds: string[],
  k: number
): number {
  if (retrievedIds.length === 0) {
    return relevantIds.length === 0 ? 1 : 0;
  }
  const relSet = new Set(relevantIds);
  const hits = retrievedIds.filter((id) => relSet.has(id)).length;
  return hits / Math.max(1, Math.min(k, retrievedIds.length));
}

export function computeReciprocalRank(retrievedIds: string[], relevantIds: string[]): number {
  if (relevantIds.length === 0) {
    return retrievedIds.length === 0 ? 1 : 0;
  }
  const relSet = new Set(relevantIds);
  for (let i = 0; i < retrievedIds.length; i++) {
    if (relSet.has(retrievedIds[i])) {
      return 1 / (i + 1);
    }
  }
  return 0;
}

export function summarizeEvaluationResults(
  questions: EvaluationQuestion[],
  results: EvaluationResult[]
): EvaluationMetricsSummary {
  const categories: EvaluationCategory[] = [
    'factual',
    'multi_passage',
    'multi_document',
    'unanswerable',
    'followup',
  ];

  const byCategory = {} as EvaluationMetricsSummary['byCategory'];
  for (const cat of categories) {
    byCategory[cat] = { count: 0, meanRecallAtK: 0, mrr: 0, avgLatencyMs: 0 };
  }

  if (results.length === 0) {
    return {
      totalQuestions: questions.length,
      evaluatedCount: 0,
      meanRecallAtK: 0,
      meanPrecisionAtK: 0,
      mrr: 0,
      avgRetrievalLatencyMs: 0,
      avgGenerationLatencyMs: 0,
      avgRetrievedChunks: 0,
      retrievalFailureRate: 0,
      citationValidityRate: 0,
      abstentionAccuracy: 0,
      byCategory,
    };
  }

  const questionMap = new Map(questions.map((q) => [q.id, q]));
  const answerableResults = results.filter((r) => r.category !== 'unanswerable');
  const unanswerableResults = results.filter((r) => r.category === 'unanswerable');

  const mean = (arr: number[]) =>
    arr.length === 0 ? 0 : arr.reduce((a, b) => a + b, 0) / arr.length;

  const meanRecallAtK = mean(answerableResults.map((r) => r.recallAtK));
  const meanPrecisionAtK = mean(answerableResults.map((r) => r.precisionAtK));
  const mrr = mean(answerableResults.map((r) => r.reciprocalRank));
  const avgRetrievalLatencyMs = mean(results.map((r) => r.retrievalLatencyMs));
  const avgGenerationLatencyMs = mean(results.map((r) => r.generationLatencyMs));
  const avgRetrievedChunks = mean(results.map((r) => r.retrievedChunkCount));

  const retrievalFailures = answerableResults.filter((r) => {
    const q = questionMap.get(r.evaluationQuestionId);
    if (q && q.relevantChunkIds.length > 0) {
      return r.recallAtK === 0;
    }
    return r.retrievedChunkCount === 0;
  }).length;
  const retrievalFailureRate =
    answerableResults.length === 0 ? 0 : retrievalFailures / answerableResults.length;

  const validCitationsCount = results.filter((r) => r.citationValid).length;
  const citationValidityRate = validCitationsCount / results.length;

  const correctAbstentions = unanswerableResults.filter((r) => r.insufficientEvidence).length;
  const abstentionAccuracy =
    unanswerableResults.length === 0 ? 1 : correctAbstentions / unanswerableResults.length;

  for (const cat of categories) {
    const catResults = results.filter((r) => r.category === cat);
    byCategory[cat] = {
      count: catResults.length,
      meanRecallAtK: mean(catResults.map((r) => r.recallAtK)),
      mrr: mean(catResults.map((r) => r.reciprocalRank)),
      avgLatencyMs: mean(catResults.map((r) => r.retrievalLatencyMs + r.generationLatencyMs)),
    };
  }

  return {
    totalQuestions: questions.length,
    evaluatedCount: results.length,
    meanRecallAtK,
    meanPrecisionAtK,
    mrr,
    avgRetrievalLatencyMs,
    avgGenerationLatencyMs,
    avgRetrievedChunks,
    retrievalFailureRate,
    citationValidityRate,
    abstentionAccuracy,
    byCategory,
  };
}

export async function runEvaluationSuite(params: {
  userId: string;
  knowledgeBaseId: string;
  questions: EvaluationQuestion[];
  chunks: DocumentChunk[];
  config: RagConfig;
  limit?: number;
}): Promise<EvaluationResult[]> {
  const { userId, knowledgeBaseId, questions, chunks, config, limit } = params;
  const targetQuestions = typeof limit === 'number' && limit > 0 ? questions.slice(0, limit) : questions;
  const results: EvaluationResult[] = [];

  for (const q of targetQuestions) {
    const ragOut = await executeRagQuery({
      userId,
      knowledgeBaseId,
      question: q.question,
      history: [],
      chunks,
      config,
    });

    const retrievedIds = ragOut.retrievedChunks.map((c) => c.chunkId);
    const retrievedSet = new Set(retrievedIds);
    const citationValid = ragOut.citations.every((c) => retrievedSet.has(c.chunkId));

    const recallAtK = computeRecallAtK(retrievedIds, q.relevantChunkIds);
    const precisionAtK = computePrecisionAtK(retrievedIds, q.relevantChunkIds, config.topK);
    const reciprocalRank = computeReciprocalRank(retrievedIds, q.relevantChunkIds);

    results.push({
      id: crypto.randomUUID(),
      userId,
      knowledgeBaseId,
      evaluationQuestionId: q.id,
      question: q.question,
      category: q.category,
      recallAtK,
      precisionAtK,
      reciprocalRank,
      retrievalLatencyMs: ragOut.retrievalLatencyMs,
      generationLatencyMs: ragOut.generationLatencyMs,
      retrievedChunkCount: retrievedIds.length,
      retrievedChunkIds: retrievedIds,
      answer: ragOut.answer,
      citationCount: ragOut.citations.length,
      citationValid,
      insufficientEvidence: ragOut.insufficientEvidence,
      configuration: {
        topK: config.topK,
        similarityThreshold: config.similarityThreshold,
        chunkSize: config.chunkSize,
        chunkOverlap: config.chunkOverlap,
        hybridSearch: config.hybridSearch,
        rerankingEnabled: config.rerankingEnabled,
        generationModel: config.generationModel,
        embeddingModel: config.embeddingModel,
      },
      createdAt: new Date().toISOString(),
    });
  }

  return results;
}

/**
 * Benchmarks retrieval across multiple topK / hybrid / rerank configurations
 * using real Gemini query embeddings and stored vectors.
 */
export async function compareRetrievalConfigurations(params: {
  userId: string;
  knowledgeBaseId: string;
  questions: EvaluationQuestion[];
  chunks: DocumentChunk[];
  baseConfig: RagConfig;
}): Promise<ComparisonRunResult[]> {
  const { userId, knowledgeBaseId, questions, chunks, baseConfig } = params;
  const answerable = questions.filter((q) => q.category !== 'unanswerable' && q.relevantChunkIds.length > 0);
  if (answerable.length === 0) return [];

  // Pre-embed each question once to compare retrieval configurations fairly
  const embeddedQuestions: Array<{ q: EvaluationQuestion; embedding: number[] }> = [];
  for (const q of answerable) {
    const embedding = await embedQuery(q.question, baseConfig.embeddingModel);
    embeddedQuestions.push({ q, embedding });
  }

  const profiles: Array<{
    label: string;
    topK: number;
    hybridSearch: boolean;
    rerankingEnabled: boolean;
  }> = [
    { label: 'Dense Only (K=3)', topK: 3, hybridSearch: false, rerankingEnabled: false },
    { label: 'Dense Only (K=5)', topK: 5, hybridSearch: false, rerankingEnabled: false },
    { label: 'Hybrid RRF (K=5)', topK: 5, hybridSearch: true, rerankingEnabled: false },
    { label: 'Hybrid + Rerank (K=5)', topK: 5, hybridSearch: true, rerankingEnabled: true },
    { label: 'Hybrid + Rerank (K=8)', topK: 8, hybridSearch: true, rerankingEnabled: true },
  ];

  const comparisons: ComparisonRunResult[] = [];

  for (const profile of profiles) {
    let totalRecall = 0;
    let totalPrecision = 0;
    let totalMrr = 0;
    let totalLatency = 0;
    let totalChunks = 0;
    let failures = 0;

    for (const item of embeddedQuestions) {
      const start = performance.now();
      const retrieved = searchChunks({
        userId,
        knowledgeBaseId,
        queryText: item.q.question,
        queryEmbedding: item.embedding,
        chunks,
        topK: profile.topK,
        similarityThreshold: baseConfig.similarityThreshold,
        hybridSearch: profile.hybridSearch,
        rerankingEnabled: profile.rerankingEnabled,
      });
      const elapsed = performance.now() - start;

      const ids = retrieved.map((r) => r.chunkId);
      const recall = computeRecallAtK(ids, item.q.relevantChunkIds);
      const precision = computePrecisionAtK(ids, item.q.relevantChunkIds, profile.topK);
      const rr = computeReciprocalRank(ids, item.q.relevantChunkIds);

      totalRecall += recall;
      totalPrecision += precision;
      totalMrr += rr;
      totalLatency += elapsed;
      totalChunks += ids.length;
      if (recall === 0) failures++;
    }

    const n = embeddedQuestions.length;
    comparisons.push({
      label: profile.label,
      topK: profile.topK,
      hybridSearch: profile.hybridSearch,
      rerankingEnabled: profile.rerankingEnabled,
      meanRecallAtK: totalRecall / n,
      meanPrecisionAtK: totalPrecision / n,
      mrr: totalMrr / n,
      avgRetrievalLatencyMs: totalLatency / n,
      retrievalFailureRate: failures / n,
      avgRetrievedChunks: totalChunks / n,
    });
  }

  return comparisons;
}
