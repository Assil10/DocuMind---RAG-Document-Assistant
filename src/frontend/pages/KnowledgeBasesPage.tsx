import {
  Database,
  FolderPlus,
  MessageSquare,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import React, { useEffect, useState } from 'react';
import type { KnowledgeBase } from '../../shared/types.ts';
import { api } from '../services/api.ts';

interface KnowledgeBasesPageProps {
  onSelectForChat: (kbId: string) => void;
  onSelectForUpload: (kbId: string) => void;
  onWorkspaceChanged?: () => Promise<void> | void;
}

export function KnowledgeBasesPage({
  onSelectForChat,
  onSelectForUpload,
  onWorkspaceChanged,
}: KnowledgeBasesPageProps) {
  const [kbs, setKbs] = useState<KnowledgeBase[]>([]);
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [creating, setCreating] = useState(false);
  const [seedingId, setSeedingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  const loadKbs = async () => {
    setLoading(true);
    try {
      const res = await api.knowledgeBases.list();
      setKbs(res.knowledgeBases);
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to load knowledge bases.',
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadKbs();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setCreating(true);
    setFeedback(null);
    try {
      const res = await api.knowledgeBases.create({
        name: name.trim(),
        description: description.trim(),
      });
      setKbs((prev) => [res.knowledgeBase, ...prev]);
      setName('');
      setDescription('');
      await onWorkspaceChanged?.();
      setFeedback({
        type: 'success',
        text: `Knowledge base "${res.knowledgeBase.name}" created.`,
      });
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Could not create knowledge base.',
      });
    } finally {
      setCreating(false);
    }
  };

  const handleSeedSample = async (kb: KnowledgeBase) => {
    setSeedingId(kb.id);
    setFeedback(null);
    try {
      const res = await api.knowledgeBases.seedSample(kb.id);
      await loadKbs();
      await onWorkspaceChanged?.();
      setFeedback({
        type: 'success',
        text: `Indexed ${res.documents.length} ML/RAG reference documents and generated ${res.questionsAdded} benchmark evaluation questions in "${kb.name}".`,
      });
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Sample corpus ingestion failed.',
      });
    } finally {
      setSeedingId(null);
    }
  };

  const handleDelete = async (kb: KnowledgeBase) => {
    setFeedback(null);
    try {
      await api.knowledgeBases.delete(kb.id);
      setKbs((prev) => prev.filter((item) => item.id !== kb.id));
      await onWorkspaceChanged?.();
      setFeedback({
        type: 'success',
        text: `Deleted "${kb.name}" and its indexed documents.`,
      });
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to delete knowledge base.',
      });
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
          Knowledge Base Management
        </h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Organize documents into isolated semantic collections. Retrieval and chat queries run
          exclusively inside your selected knowledge base.
        </p>
      </div>

      {feedback && (
        <div
          role="status"
          className={`rounded-xl border px-4 py-3 text-sm ${
            feedback.type === 'error'
              ? 'border-red-200 bg-red-50 text-red-700 dark:border-red-500/30 dark:bg-red-950/30 dark:text-red-300'
              : 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-950/30 dark:text-emerald-300'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Create Knowledge Base Form */}
      <form
        onSubmit={handleCreate}
        className="rounded-xl border border-slate-200 bg-white p-5 dark:border-white/[0.07] dark:bg-[#161922]"
      >
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          Create New Knowledge Base
        </h2>
        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-12">
          <div className="md:col-span-4">
            <label
              htmlFor="kb-name"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Name
            </label>
            <input
              id="kb-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Machine Learning Research"
              className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 dark:border-white/[0.1] dark:bg-[#0E1016] dark:text-slate-100"
            />
          </div>
          <div className="md:col-span-6">
            <label
              htmlFor="kb-desc"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Description
            </label>
            <input
              id="kb-desc"
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Textbooks, research papers, and architecture specs"
              className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 dark:border-white/[0.1] dark:bg-[#0E1016] dark:text-slate-100"
            />
          </div>
          <div className="flex items-end md:col-span-2">
            <button
              type="submit"
              disabled={creating}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white whitespace-nowrap transition-colors hover:bg-blue-700 disabled:opacity-60"
            >
              <FolderPlus className="h-4 w-4" />
              {creating ? 'Creating...' : 'Create'}
            </button>
          </div>
        </div>
      </form>

      {/* Knowledge Base Cards */}
      {loading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="h-40 animate-pulse rounded-xl border border-slate-200 bg-white dark:border-white/[0.07] dark:bg-[#161922]" />
          <div className="h-40 animate-pulse rounded-xl border border-slate-200 bg-white dark:border-white/[0.07] dark:bg-[#161922]" />
        </div>
      ) : kbs.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center dark:border-white/[0.12] dark:bg-[#161922]/50">
          <Database className="h-9 w-9 text-slate-400 dark:text-slate-500" />
          <p className="mt-3 text-sm font-medium text-slate-900 dark:text-slate-100">
            No knowledge bases created yet
          </p>
          <p className="mt-1 max-w-md text-xs text-slate-500 dark:text-slate-400">
            Create your first knowledge base above—such as University Research, Software
            Engineering, or Business Documents—then upload files or ingest the sample ML corpus.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {kbs.map((kb) => (
            <article
              key={kb.id}
              className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 dark:border-white/[0.07] dark:bg-[#161922]"
            >
              <div>
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <h3 className="truncate text-base font-semibold text-slate-900 dark:text-slate-100">
                      {kb.name}
                    </h3>
                    <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                      {kb.description || 'No description provided.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDelete(kb)}
                    className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-500/15 dark:hover:text-red-400"
                    aria-label={`Delete ${kb.name}`}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-3 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  <span>{kb.documentCount} documents</span>
                  <span aria-hidden="true">·</span>
                  <span>{kb.chunkCount} chunks</span>
                  <span aria-hidden="true">·</span>
                  <span>Created {new Date(kb.createdAt).toLocaleDateString()}</span>
                </div>
              </div>

              <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4 dark:border-white/[0.06]">
                <button
                  type="button"
                  onClick={() => onSelectForUpload(kb.id)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 whitespace-nowrap transition-colors hover:bg-slate-50 dark:border-white/[0.1] dark:bg-[#111318] dark:text-slate-200 dark:hover:bg-white/[0.05]"
                >
                  <Upload className="h-3.5 w-3.5" />
                  Upload Docs
                </button>
                <button
                  type="button"
                  onClick={() => onSelectForChat(kb.id)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white whitespace-nowrap transition-colors hover:bg-blue-700"
                >
                  <MessageSquare className="h-3.5 w-3.5" />
                  Query in Assistant
                </button>
                <button
                  type="button"
                  disabled={seedingId === kb.id}
                  onClick={() => handleSeedSample(kb)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 whitespace-nowrap transition-colors hover:bg-slate-100 disabled:opacity-60 dark:border-white/[0.09] dark:bg-white/[0.04] dark:text-slate-200 dark:hover:bg-white/[0.08]"
                >
                  <Sparkles className="h-3.5 w-3.5 text-blue-500" />
                  {seedingId === kb.id
                    ? 'Indexing Corpus...'
                    : 'Ingest Sample ML Corpus & 20 Eval Qs'}
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
