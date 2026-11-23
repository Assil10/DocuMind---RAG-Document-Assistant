import { RefreshCw, Save, Search } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { EMBEDDING_MODELS, GENERATION_MODELS } from '../../shared/constants.ts';
import type { KnowledgeBase, RagConfig, RetrievedChunk } from '../../shared/types.ts';
import { api } from '../services/api.ts';

export function SettingsPage() {
  const [config, setConfig] = useState<RagConfig | null>(null);
  const [kbs, setKbs] = useState<KnowledgeBase[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [requiresReindex, setRequiresReindex] = useState(false);
  const [reindexing, setReindexing] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Retrieval Inspector Sandbox
  const [sandboxKbId, setSandboxKbId] = useState('');
  const [sandboxQuery, setSandboxQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [sandboxChunks, setSandboxChunks] = useState<RetrievedChunk[]>([]);
  const [sandboxLatency, setSandboxLatency] = useState<number | null>(null);

  useEffect(() => {
    Promise.all([api.rag.getConfig(), api.knowledgeBases.list()])
      .then(([cfgRes, kbRes]) => {
        setConfig(cfgRes.config);
        setKbs(kbRes.knowledgeBases);
        if (kbRes.knowledgeBases.length > 0) {
          setSandboxKbId(kbRes.knowledgeBases[0].id);
        }
      })
      .catch((err: unknown) => {
        setFeedback({
          type: 'err',
          text: err instanceof Error ? err.message : 'Failed to load RAG configuration.',
        });
      })
      .finally(() => setLoading(false));
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!config) return;
    setSaving(true);
    setFeedback(null);
    try {
      const res = await api.rag.updateConfig({
        chunkSize: config.chunkSize,
        chunkOverlap: config.chunkOverlap,
        embeddingModel: config.embeddingModel,
        topK: config.topK,
        similarityThreshold: config.similarityThreshold,
        generationModel: config.generationModel,
        maxOutputTokens: config.maxOutputTokens,
        temperature: config.temperature,
        hybridSearch: config.hybridSearch,
        rerankingEnabled: config.rerankingEnabled,
      });
      setConfig(res.config);
      setRequiresReindex(res.requiresReindex);
      setFeedback({
        type: 'ok',
        text: res.requiresReindex
          ? 'Settings saved. Chunking or embedding settings changed—existing documents require re-indexing to reflect new chunk boundaries.'
          : 'Query and generation settings saved and active immediately.',
      });
    } catch (err: unknown) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to save settings.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleReindexAll = async () => {
    setReindexing(true);
    setFeedback(null);
    try {
      const docRes = await api.documents.list();
      let count = 0;
      for (const d of docRes.documents) {
        await api.documents.reprocess(d.id);
        count++;
      }
      setRequiresReindex(false);
      setFeedback({
        type: 'ok',
        text: `Successfully re-indexed ${count} document(s) with updated chunking parameters.`,
      });
    } catch (err: unknown) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Re-indexing failed.',
      });
    } finally {
      setReindexing(false);
    }
  };

  const handleSandboxRetrieve = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sandboxKbId || !sandboxQuery.trim()) return;
    setSearching(true);
    setFeedback(null);
    try {
      const res = await api.rag.retrieve({
        knowledgeBaseId: sandboxKbId,
        query: sandboxQuery.trim(),
      });
      setSandboxChunks(res.chunks);
      setSandboxLatency(res.retrievalLatencyMs);
    } catch (err: unknown) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Retrieval test failed.',
      });
    } finally {
      setSearching(false);
    }
  };

  if (loading || !config) {
    return (
      <div className="space-y-4">
        <div className="h-8 w-56 animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
        <div className="h-64 animate-pulse rounded-xl bg-white dark:bg-slate-900" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
          RAG Configuration
        </h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Configure document ingestion parameters and runtime retrieval/generation behavior.
        </p>
      </div>

      {feedback && (
        <div
          className={`flex flex-wrap items-center justify-between gap-3 rounded-lg border px-4 py-3 text-sm ${
            feedback.type === 'err'
              ? 'border-red-200 bg-red-50 text-red-700 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300'
              : 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-300'
          }`}
        >
          <span>{feedback.text}</span>
          {requiresReindex && (
            <button
              type="button"
              disabled={reindexing}
              onClick={handleReindexAll}
              className="inline-flex items-center gap-1.5 rounded-md bg-emerald-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-800 disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${reindexing ? 'animate-spin' : ''}`} />
              {reindexing ? 'Re-indexing...' : 'Re-index Existing Documents'}
            </button>
          )}
        </div>
      )}

      <form onSubmit={handleSave} className="space-y-6">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* Ingestion-Time Settings */}
          <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
            <div className="border-b border-slate-100 pb-3 dark:border-slate-800">
              <p className="text-xs font-medium text-indigo-600 dark:text-indigo-400">
                Applies During Ingestion & Re-indexing
              </p>
              <h2 className="mt-1 text-base font-semibold text-slate-900 dark:text-slate-100">
                Chunking & Embedding Pipeline
              </h2>
            </div>

            <div className="mt-5 space-y-4">
              <div>
                <div className="flex justify-between text-xs font-medium text-slate-700 dark:text-slate-300">
                  <label htmlFor="cfg-chunk-size">Chunk Size (tokens)</label>
                  <span className="font-mono tabular-nums">{config.chunkSize}</span>
                </div>
                <input
                  id="cfg-chunk-size"
                  type="range"
                  min={200}
                  max={2400}
                  step={50}
                  value={config.chunkSize}
                  onChange={(e) =>
                    setConfig({ ...config, chunkSize: Number(e.target.value) })
                  }
                  className="mt-2 w-full accent-indigo-600"
                />
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Recommended: 600–1000 tokens. Larger chunks preserve context; smaller chunks
                  improve retrieval precision.
                </p>
              </div>

              <div>
                <div className="flex justify-between text-xs font-medium text-slate-700 dark:text-slate-300">
                  <label htmlFor="cfg-chunk-overlap">Chunk Overlap (tokens)</label>
                  <span className="font-mono tabular-nums">{config.chunkOverlap}</span>
                </div>
                <input
                  id="cfg-chunk-overlap"
                  type="range"
                  min={0}
                  max={500}
                  step={25}
                  value={config.chunkOverlap}
                  onChange={(e) =>
                    setConfig({ ...config, chunkOverlap: Number(e.target.value) })
                  }
                  className="mt-2 w-full accent-indigo-600"
                />
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Preserves sentence continuity across adjacent chunk boundaries.
                </p>
              </div>

              <div>
                <label
                  htmlFor="cfg-embedding-model"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Embedding Model
                </label>
                <select
                  id="cfg-embedding-model"
                  value={config.embeddingModel}
                  onChange={(e) => setConfig({ ...config, embeddingModel: e.target.value })}
                  className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  {EMBEDDING_MODELS.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label} ({m.id})
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </section>

          {/* Query-Time Settings */}
          <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
            <div className="border-b border-slate-100 pb-3 dark:border-slate-800">
              <p className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
                Applies Immediately During Querying
              </p>
              <h2 className="mt-1 text-base font-semibold text-slate-900 dark:text-slate-100">
                Retrieval & Gemini Generation
              </h2>
            </div>

            <div className="mt-5 space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <div className="flex justify-between text-xs font-medium text-slate-700 dark:text-slate-300">
                    <label htmlFor="cfg-topk">Retrieved Chunks (Top K)</label>
                    <span className="font-mono tabular-nums">{config.topK}</span>
                  </div>
                  <input
                    id="cfg-topk"
                    type="range"
                    min={1}
                    max={15}
                    step={1}
                    value={config.topK}
                    onChange={(e) => setConfig({ ...config, topK: Number(e.target.value) })}
                    className="mt-2 w-full accent-indigo-600"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-xs font-medium text-slate-700 dark:text-slate-300">
                    <label htmlFor="cfg-sim">Similarity Threshold</label>
                    <span className="font-mono tabular-nums">
                      {config.similarityThreshold.toFixed(2)}
                    </span>
                  </div>
                  <input
                    id="cfg-sim"
                    type="range"
                    min={0}
                    max={0.9}
                    step={0.05}
                    value={config.similarityThreshold}
                    onChange={(e) =>
                      setConfig({ ...config, similarityThreshold: Number(e.target.value) })
                    }
                    className="mt-2 w-full accent-indigo-600"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="cfg-gen-model"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Generation Model
                </label>
                <select
                  id="cfg-gen-model"
                  value={config.generationModel}
                  onChange={(e) => setConfig({ ...config, generationModel: e.target.value })}
                  className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  {GENERATION_MODELS.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label} ({m.id})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="cfg-max-tokens"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Max Response Tokens
                  </label>
                  <input
                    id="cfg-max-tokens"
                    type="number"
                    min={256}
                    max={8192}
                    step={128}
                    value={config.maxOutputTokens}
                    onChange={(e) =>
                      setConfig({ ...config, maxOutputTokens: Number(e.target.value) })
                    }
                    className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm tabular-nums text-slate-900 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-xs font-medium text-slate-700 dark:text-slate-300">
                    <label htmlFor="cfg-temp">Temperature</label>
                    <span className="font-mono tabular-nums">{config.temperature.toFixed(1)}</span>
                  </div>
                  <input
                    id="cfg-temp"
                    type="range"
                    min={0}
                    max={1}
                    step={0.1}
                    value={config.temperature}
                    onChange={(e) =>
                      setConfig({ ...config, temperature: Number(e.target.value) })
                    }
                    className="mt-3 w-full accent-indigo-600"
                  />
                </div>
              </div>

              <div className="space-y-2.5 border-t border-slate-100 pt-3 dark:border-slate-800">
                <label className="flex cursor-pointer items-center justify-between gap-3">
                  <div>
                    <span className="block text-xs font-medium text-slate-800 dark:text-slate-200">
                      Hybrid Search (Vector + BM25 RRF)
                    </span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      Combines dense semantic similarity and lexical keyword search via Reciprocal
                      Rank Fusion.
                    </span>
                  </div>
                  <input
                    type="checkbox"
                    checked={config.hybridSearch}
                    onChange={(e) => setConfig({ ...config, hybridSearch: e.target.checked })}
                    className="h-4 w-4 accent-indigo-600"
                  />
                </label>

                <label className="flex cursor-pointer items-center justify-between gap-3">
                  <div>
                    <span className="block text-xs font-medium text-slate-800 dark:text-slate-200">
                      Modular Lexical & Phrase Reranking
                    </span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      Reorders retrieved candidates by query term coverage, heading alignment, and
                      bigram overlap.
                    </span>
                  </div>
                  <input
                    type="checkbox"
                    checked={config.rerankingEnabled}
                    onChange={(e) =>
                      setConfig({ ...config, rerankingEnabled: e.target.checked })
                    }
                    className="h-4 w-4 accent-indigo-600"
                  />
                </label>
              </div>
            </div>
          </section>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-indigo-700 disabled:opacity-60"
          >
            <Save className="h-4 w-4" />
            {saving ? 'Saving...' : 'Save Configuration'}
          </button>
        </div>
      </form>

      {/* Live Retrieval Inspector */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
          Retrieval Sandbox
        </h2>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Test raw chunk retrieval, cosine similarity, BM25 lexical scores, and RRF rankings without
          invoking generation.
        </p>

        <form onSubmit={handleSandboxRetrieve} className="mt-4 flex flex-col gap-3 sm:flex-row">
          <select
            value={sandboxKbId}
            onChange={(e) => setSandboxKbId(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          >
            {kbs.length === 0 && <option value="">No knowledge bases</option>}
            {kbs.map((kb) => (
              <option key={kb.id} value={kb.id}>
                {kb.name}
              </option>
            ))}
          </select>
          <input
            type="text"
            value={sandboxQuery}
            onChange={(e) => setSandboxQuery(e.target.value)}
            placeholder="Enter a semantic search query..."
            className="flex-1 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          />
          <button
            type="submit"
            disabled={searching || !sandboxKbId || !sandboxQuery.trim()}
            className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50 dark:border-slate-700 dark:bg-indigo-600 dark:hover:bg-indigo-700"
          >
            <Search className="h-4 w-4" />
            {searching ? 'Searching...' : 'Retrieve Chunks'}
          </button>
        </form>

        {sandboxLatency !== null && (
          <div className="mt-4 space-y-3">
            <p className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
              Retrieved {sandboxChunks.length} chunk(s) in {sandboxLatency} ms
            </p>
            {sandboxChunks.map((chunk, i) => (
              <div
                key={chunk.chunkId}
                className="rounded-lg border border-slate-200 bg-slate-50/60 p-3.5 dark:border-slate-800 dark:bg-slate-950/40"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-slate-900 dark:text-slate-100">
                    #{i + 1} · {chunk.documentName}
                    {chunk.pageNumber ? ` · Page ${chunk.pageNumber}` : ''}
                  </span>
                  <span className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                    Final {(chunk.finalScore * 100).toFixed(1)}% · Vec{' '}
                    {(chunk.vectorScore * 100).toFixed(1)}% · BM25{' '}
                    {(chunk.lexicalScore * 100).toFixed(1)}%
                  </span>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  {chunk.content}
                </p>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
