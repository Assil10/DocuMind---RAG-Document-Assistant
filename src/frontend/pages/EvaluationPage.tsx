import {
  BarChart3,
  ChevronDown,
  ChevronUp,
  Play,
  Plus,
  Trash2,
} from 'lucide-react';
import React, { useEffect, useState } from 'react';
import type {
  ComparisonRunResult,
  EvaluationCategory,
  EvaluationMetricsSummary,
  EvaluationQuestion,
  EvaluationResult,
  KnowledgeBase,
} from '../../shared/types.ts';
import { api } from '../services/api.ts';

const CATEGORY_LABELS: Record<EvaluationCategory, string> = {
  factual: 'Direct Factual',
  multi_passage: 'Multi-Passage',
  multi_document: 'Multi-Document',
  followup: 'Follow-Up',
  unanswerable: 'Abstention',
};

export function EvaluationPage() {
  const [kbs, setKbs] = useState<KnowledgeBase[]>([]);
  const [selectedKbId, setSelectedKbId] = useState('');
  const [questions, setQuestions] = useState<EvaluationQuestion[]>([]);
  const [results, setResults] = useState<EvaluationResult[]>([]);
  const [summary, setSummary] = useState<EvaluationMetricsSummary | null>(null);
  const [comparisons, setComparisons] = useState<ComparisonRunResult[]>([]);

  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [comparing, setComparing] = useState(false);
  const [showAddForm, setShowAddForm] = useState(false);
  const [expandedRow, setExpandedRow] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Add question state
  const [newQuestion, setNewQuestion] = useState('');
  const [newExpected, setNewExpected] = useState('');
  const [newCategory, setNewCategory] = useState<EvaluationCategory>('factual');

  const loadKbEvalData = async (kbId: string) => {
    if (!kbId) return;
    setLoading(true);
    setError(null);
    try {
      const [qRes, mRes] = await Promise.all([
        api.evaluation.listQuestions(kbId),
        api.evaluation.metrics(kbId),
      ]);
      setQuestions(qRes.questions);
      setSummary(mRes.summary);
      setResults(mRes.results);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load evaluation data.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    api.knowledgeBases
      .list()
      .then((res) => {
        setKbs(res.knowledgeBases);
        if (res.knowledgeBases.length > 0) {
          const firstId = res.knowledgeBases[0].id;
          setSelectedKbId(firstId);
          return loadKbEvalData(firstId);
        }
        setLoading(false);
      })
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : 'Failed to load knowledge bases.');
        setLoading(false);
      });
  }, []);

  const handleRunEvaluation = async (limit?: number) => {
    if (!selectedKbId) return;
    setRunning(true);
    setError(null);
    try {
      const res = await api.evaluation.run(selectedKbId, limit);
      setResults(res.results);
      setSummary(res.summary);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Evaluation run failed.');
    } finally {
      setRunning(false);
    }
  };

  const handleCompareConfigs = async () => {
    if (!selectedKbId) return;
    setComparing(true);
    setError(null);
    try {
      const res = await api.evaluation.compare(selectedKbId);
      setComparisons(res.comparisons);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Comparison failed.');
    } finally {
      setComparing(false);
    }
  };

  const handleAddQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedKbId || !newQuestion.trim() || !newExpected.trim()) return;
    setError(null);
    try {
      const res = await api.evaluation.createQuestion({
        knowledgeBaseId: selectedKbId,
        question: newQuestion.trim(),
        expectedAnswer: newExpected.trim(),
        category: newCategory,
      });
      setQuestions((prev) => [...prev, res.question]);
      setNewQuestion('');
      setNewExpected('');
      setShowAddForm(false);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to add question.');
    }
  };

  const handleDeleteQuestion = async (id: string) => {
    try {
      await api.evaluation.deleteQuestion(id);
      setQuestions((prev) => prev.filter((q) => q.id !== id));
      setResults((prev) => prev.filter((r) => r.evaluationQuestionId !== id));
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to delete question.');
    }
  };

  const pct = (val: number) => `${(val * 100).toFixed(1)}%`;

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
            RAG Evaluation Dashboard
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Measure real Recall@K, Mean Reciprocal Rank (MRR), latency, citation validity, and
            configuration tradeoffs on indexed knowledge bases.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Evaluation Knowledge Base"
            value={selectedKbId}
            onChange={(e) => {
              setSelectedKbId(e.target.value);
              setComparisons([]);
              loadKbEvalData(e.target.value);
            }}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-800 outline-none focus:border-blue-500 dark:border-white/[0.1] dark:bg-[#161922] dark:text-slate-200"
          >
            {kbs.length === 0 && <option value="">No knowledge bases</option>}
            {kbs.map((kb) => (
              <option key={kb.id} value={kb.id}>
                {kb.name} ({kb.chunkCount} chunks)
              </option>
            ))}
          </select>

          <button
            type="button"
            disabled={comparing || !selectedKbId || questions.length === 0}
            onClick={handleCompareConfigs}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 whitespace-nowrap hover:bg-slate-50 disabled:opacity-50 dark:border-white/[0.1] dark:bg-[#161922] dark:text-slate-200 dark:hover:bg-white/[0.06]"
          >
            <BarChart3 className="h-3.5 w-3.5" />
            {comparing ? 'Comparing...' : 'Compare Retrieval Configs'}
          </button>

          <button
            type="button"
            disabled={running || !selectedKbId || questions.length === 0}
            onClick={() => handleRunEvaluation()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white whitespace-nowrap hover:bg-blue-700 disabled:opacity-50"
          >
            <Play className="h-3.5 w-3.5" />
            {running ? 'Running Evaluation...' : 'Run Evaluation Suite'}
          </button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-950/30 dark:text-red-300"
        >
          {error}
        </div>
      )}

      {/* Measured Metrics Grid */}
      <section className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-white/[0.07] dark:bg-[#161922]">
          <p className="text-xs text-slate-500 dark:text-slate-400">Evaluation Questions</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
            {questions.length}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {summary?.evaluatedCount ?? 0} evaluated in latest run
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-white/[0.07] dark:bg-[#161922]">
          <p className="text-xs text-slate-500 dark:text-slate-400">Retrieval Recall@K</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
            {summary && summary.evaluatedCount > 0 ? pct(summary.meanRecallAtK) : '—'}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            Precision@K: {summary && summary.evaluatedCount > 0 ? pct(summary.meanPrecisionAtK) : '—'}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-white/[0.07] dark:bg-[#161922]">
          <p className="text-xs text-slate-500 dark:text-slate-400">Mean Reciprocal Rank</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
            {summary && summary.evaluatedCount > 0 ? summary.mrr.toFixed(3) : '—'}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            Failure rate:{' '}
            {summary && summary.evaluatedCount > 0 ? pct(summary.retrievalFailureRate) : '—'}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-white/[0.07] dark:bg-[#161922]">
          <p className="text-xs text-slate-500 dark:text-slate-400">Avg Latency & Chunks</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
            {summary && summary.evaluatedCount > 0
              ? `${Math.round(summary.avgRetrievalLatencyMs)}ms / ${Math.round(summary.avgGenerationLatencyMs)}ms`
              : '—'}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            Avg chunks:{' '}
            {summary && summary.evaluatedCount > 0
              ? summary.avgRetrievedChunks.toFixed(1)
              : '—'}{' '}
            · Valid citations:{' '}
            {summary && summary.evaluatedCount > 0 ? pct(summary.citationValidityRate) : '—'}
          </p>
        </div>
      </section>

      {/* Configuration Comparison Chart */}
      {comparisons.length > 0 && (
        <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-white/[0.07] dark:bg-[#161922]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Retrieval Configuration Benchmark (Measured)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Side-by-side Recall@K, MRR, and retrieval latency across Top-K and Hybrid/Rerank
                settings.
              </p>
            </div>
          </div>

          <div className="mt-5 space-y-4">
            {comparisons.map((c) => (
              <div key={c.label} className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-slate-800 dark:text-slate-200">
                    {c.label}
                  </span>
                  <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    Recall {pct(c.meanRecallAtK)} · MRR {c.mrr.toFixed(3)} · Precision{' '}
                    {pct(c.meanPrecisionAtK)} · {c.avgRetrievalLatencyMs.toFixed(1)}ms
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="h-2.5 overflow-hidden rounded-full bg-slate-100 dark:bg-white/[0.07]">
                    <div
                      className="h-full bg-blue-600"
                      style={{ width: `${Math.min(100, c.meanRecallAtK * 100)}%` }}
                      title={`Recall@K: ${pct(c.meanRecallAtK)}`}
                    />
                  </div>
                  <div className="h-2.5 overflow-hidden rounded-full bg-slate-100 dark:bg-white/[0.07]">
                    <div
                      className="h-full bg-emerald-500"
                      style={{ width: `${Math.min(100, c.mrr * 100)}%` }}
                      title={`MRR: ${c.mrr.toFixed(3)}`}
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>
          <div className="mt-4 flex items-center gap-6 text-xs text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block h-2.5 w-2.5 rounded-xs bg-blue-600" />
              Recall@K
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block h-2.5 w-2.5 rounded-xs bg-emerald-500" />
              Mean Reciprocal Rank (MRR)
            </span>
          </div>
        </section>
      )}

      {/* Category Breakdown Chart */}
      {summary && summary.evaluatedCount > 0 && (
        <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-white/[0.07] dark:bg-[#161922]">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Measured Performance by Question Category
          </h2>
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
            {(Object.keys(CATEGORY_LABELS) as EvaluationCategory[]).map((cat) => {
              const item = summary.byCategory[cat];
              return (
                <div
                  key={cat}
                  className="rounded-lg border border-slate-200 bg-slate-50/50 p-3.5 dark:border-white/[0.06] dark:bg-[#111318]"
                >
                  <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    {CATEGORY_LABELS[cat]}
                  </p>
                  <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                    {item.count > 0 ? pct(item.meanRecallAtK) : '—'}
                  </p>
                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-white/[0.08]">
                    <div
                      className="h-full bg-blue-600"
                      style={{ width: `${item.count > 0 ? item.meanRecallAtK * 100 : 0}%` }}
                    />
                  </div>
                  <p className="mt-2 font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                    {item.count} Qs · MRR {item.mrr.toFixed(2)}
                  </p>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Question Bank & Evaluation Results */}
      <section className="rounded-xl border border-slate-200 bg-white dark:border-white/[0.07] dark:bg-[#161922]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4 dark:border-white/[0.07]">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Evaluation Dataset & Measured Results
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {questions.length === 0
                ? 'Load the sample corpus from Workspace or Knowledge Bases, or add custom benchmark questions.'
                : 'Click any evaluated question row to inspect the generated answer and retrieved chunk IDs.'}
            </p>
          </div>
          <button
            type="button"
            disabled={!selectedKbId}
            onClick={() => setShowAddForm((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-white/[0.1] dark:text-slate-200 dark:hover:bg-white/[0.06]"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Question
          </button>
        </div>

        {showAddForm && (
          <form
            onSubmit={handleAddQuestion}
            className="space-y-3 border-b border-slate-200 bg-slate-50/70 p-5 dark:border-white/[0.07] dark:bg-[#111318]"
          >
            <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
              <div className="md:col-span-8">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Evaluation Question
                </label>
                <input
                  type="text"
                  required
                  value={newQuestion}
                  onChange={(e) => setNewQuestion(e.target.value)}
                  placeholder="Enter a test question..."
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-blue-500 dark:border-white/[0.1] dark:bg-[#0E1016] dark:text-slate-100"
                />
              </div>
              <div className="md:col-span-4">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Category
                </label>
                <select
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value as EvaluationCategory)}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-blue-500 dark:border-white/[0.1] dark:bg-[#0E1016] dark:text-slate-100"
                >
                  {(Object.keys(CATEGORY_LABELS) as EvaluationCategory[]).map((c) => (
                    <option key={c} value={c}>
                      {CATEGORY_LABELS[c]}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Expected Reference Answer
              </label>
              <input
                type="text"
                required
                value={newExpected}
                onChange={(e) => setNewExpected(e.target.value)}
                placeholder="Expected grounded answer or abstention note..."
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-blue-500 dark:border-white/[0.1] dark:bg-[#0E1016] dark:text-slate-100"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 dark:border-white/[0.1] dark:text-slate-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
              >
                Save Question
              </button>
            </div>
          </form>
        )}

        {loading ? (
          <div className="space-y-2 p-5">
            <div className="h-10 animate-pulse rounded bg-slate-100 dark:bg-white/[0.06]" />
            <div className="h-10 animate-pulse rounded bg-slate-100 dark:bg-white/[0.06]" />
          </div>
        ) : questions.length === 0 ? (
          <div className="px-6 py-12 text-center text-sm text-slate-500 dark:text-slate-400">
            No evaluation questions in this knowledge base yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs text-slate-500 dark:border-white/[0.07] dark:text-slate-400">
                  <th className="px-5 py-3 font-medium">Question</th>
                  <th className="px-3 py-3 font-medium">Category</th>
                  <th className="px-3 py-3 text-right font-medium">Recall@K</th>
                  <th className="px-3 py-3 text-right font-medium">MRR</th>
                  <th className="px-3 py-3 text-right font-medium">Latency</th>
                  <th className="px-5 py-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-white/[0.05]">
                {questions.map((q) => {
                  const res = results.find((r) => r.evaluationQuestionId === q.id);
                  const isExpanded = expandedRow === q.id;
                  return (
                    <React.Fragment key={q.id}>
                      <tr
                        onClick={() => res && setExpandedRow(isExpanded ? null : q.id)}
                        className={`${
                          res ? 'cursor-pointer hover:bg-slate-50 dark:hover:bg-white/[0.03]' : ''
                        }`}
                      >
                        <td className="px-5 py-3">
                          <p className="max-w-lg text-sm font-medium text-slate-900 dark:text-slate-100">
                            {q.question}
                          </p>
                          <p className="mt-0.5 max-w-lg truncate text-xs text-slate-500 dark:text-slate-400">
                            Expected: {q.expectedAnswer}
                          </p>
                        </td>
                        <td className="px-3 py-3 text-xs text-slate-600 dark:text-slate-400">
                          {CATEGORY_LABELS[q.category]}
                        </td>
                        <td className="px-3 py-3 text-right font-mono text-xs tabular-nums text-slate-700 dark:text-slate-300">
                          {res ? pct(res.recallAtK) : '—'}
                        </td>
                        <td className="px-3 py-3 text-right font-mono text-xs tabular-nums text-slate-700 dark:text-slate-300">
                          {res ? res.reciprocalRank.toFixed(2) : '—'}
                        </td>
                        <td className="px-3 py-3 text-right font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                          {res
                            ? `${res.retrievalLatencyMs}ms / ${res.generationLatencyMs}ms`
                            : 'Not run'}
                        </td>
                        <td className="px-5 py-3 text-right">
                          <div className="inline-flex items-center gap-1">
                            {res && (
                              <span className="p-1 text-slate-400">
                                {isExpanded ? (
                                  <ChevronUp className="h-4 w-4" />
                                ) : (
                                  <ChevronDown className="h-4 w-4" />
                                )}
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDeleteQuestion(q.id);
                              }}
                              className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-500/15 dark:hover:text-red-400"
                              aria-label="Delete evaluation question"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                      {isExpanded && res && (
                        <tr className="bg-slate-50/70 dark:bg-[#111318]">
                          <td colSpan={6} className="px-5 py-4">
                            <div className="space-y-2 text-xs">
                              <div className="flex flex-wrap items-center gap-4 text-slate-500 dark:text-slate-400 tabular-nums">
                                <span>Retrieved chunks: {res.retrievedChunkCount}</span>
                                <span>Citations: {res.citationCount}</span>
                                <span>
                                  Citation check: {res.citationValid ? 'Verified' : 'Invalid'}
                                </span>
                                <span>
                                  Abstention flag: {res.insufficientEvidence ? 'Yes' : 'No'}
                                </span>
                              </div>
                              <p className="font-medium text-slate-800 dark:text-slate-200">
                                Measured Answer:
                              </p>
                              <p className="whitespace-pre-wrap leading-relaxed text-slate-700 dark:text-slate-300">
                                {res.answer}
                              </p>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
