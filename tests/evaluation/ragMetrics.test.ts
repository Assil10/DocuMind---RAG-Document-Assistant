import { describe, expect, it } from 'vitest';
import type { EvaluationQuestion, EvaluationResult } from '../../src/shared/types.ts';
import {
  computePrecisionAtK,
  computeRecallAtK,
  computeReciprocalRank,
  summarizeEvaluationResults,
} from '../../src/backend/services/evaluation/evaluator.ts';

describe('RAG Evaluation Metrics', () => {
  it('computes Recall@K, Precision@K, and Reciprocal Rank accurately', () => {
    const retrieved = ['c2', 'c1', 'c3', 'c4', 'c5'];
    const relevant = ['c1', 'c4'];

    expect(computeRecallAtK(retrieved, relevant)).toBeCloseTo(1.0, 5);
    expect(computePrecisionAtK(retrieved, relevant, 5)).toBeCloseTo(0.4, 5);
    expect(computeReciprocalRank(retrieved, relevant)).toBeCloseTo(0.5, 5);
  });

  it('aggregates evaluation results including failure rate and abstention accuracy', () => {
    const questions: EvaluationQuestion[] = [
      {
        id: 'q1',
        userId: 'u1',
        knowledgeBaseId: 'kb1',
        question: 'Q1',
        expectedAnswer: 'A1',
        category: 'factual',
        relevantChunkIds: ['c1'],
        createdAt: '',
      },
      {
        id: 'q2',
        userId: 'u1',
        knowledgeBaseId: 'kb1',
        question: 'Q2',
        expectedAnswer: 'Abstain',
        category: 'unanswerable',
        relevantChunkIds: [],
        createdAt: '',
      },
    ];

    const results: EvaluationResult[] = [
      {
        id: 'r1',
        userId: 'u1',
        knowledgeBaseId: 'kb1',
        evaluationQuestionId: 'q1',
        question: 'Q1',
        category: 'factual',
        recallAtK: 1,
        precisionAtK: 0.5,
        reciprocalRank: 1,
        retrievalLatencyMs: 25,
        generationLatencyMs: 400,
        retrievedChunkCount: 2,
        retrievedChunkIds: ['c1', 'c9'],
        answer: 'Grounded answer',
        citationCount: 1,
        citationValid: true,
        insufficientEvidence: false,
        configuration: {
          topK: 5,
          similarityThreshold: 0.35,
          chunkSize: 800,
          chunkOverlap: 150,
          hybridSearch: true,
          rerankingEnabled: true,
          generationModel: 'gemini-4-hydrogen',
          embeddingModel: 'gemini-embedding-2',
        },
        createdAt: '',
      },
      {
        id: 'r2',
        userId: 'u1',
        knowledgeBaseId: 'kb1',
        evaluationQuestionId: 'q2',
        question: 'Q2',
        category: 'unanswerable',
        recallAtK: 1,
        precisionAtK: 1,
        reciprocalRank: 1,
        retrievalLatencyMs: 18,
        generationLatencyMs: 0,
        retrievedChunkCount: 0,
        retrievedChunkIds: [],
        answer: 'Insufficient information',
        citationCount: 0,
        citationValid: true,
        insufficientEvidence: true,
        configuration: {
          topK: 5,
          similarityThreshold: 0.35,
          chunkSize: 800,
          chunkOverlap: 150,
          hybridSearch: true,
          rerankingEnabled: true,
          generationModel: 'gemini-4-hydrogen',
          embeddingModel: 'gemini-embedding-2',
        },
        createdAt: '',
      },
    ];

    const summary = summarizeEvaluationResults(questions, results);
    expect(summary.totalQuestions).toBe(2);
    expect(summary.evaluatedCount).toBe(2);
    expect(summary.meanRecallAtK).toBeCloseTo(1, 5);
    expect(summary.mrr).toBeCloseTo(1, 5);
    expect(summary.retrievalFailureRate).toBe(0);
    expect(summary.abstentionAccuracy).toBe(1);
    expect(summary.citationValidityRate).toBe(1);
  });
});
