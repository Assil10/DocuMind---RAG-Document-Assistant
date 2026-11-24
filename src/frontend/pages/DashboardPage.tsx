import { ArrowUpRight, FileUp, FolderPlus, MessageSquare, Upload } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { DashboardStats } from '../../shared/types.ts';
import { StatusLabel, formatDocType } from '../components/StatusLabel.tsx';
import { api } from '../services/api.ts';

export type NavTab =
  | 'workspace'
  | 'dashboard'
  | 'documents'
  | 'knowledge-bases'
  | 'chat'
  | 'settings'
  | 'evaluation';

interface DashboardPageProps {
  onNavigate: (tab: NavTab) => void;
  onInspectDocument: (documentId: string) => void;
  onOpenConversation: (conversationId: string, knowledgeBaseId: string) => void;
}

export function DashboardPage({
  onNavigate,
  onInspectDocument,
  onOpenConversation,
}: DashboardPageProps) {
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    api.dashboard
      .stats()
      .then((res) => {
        if (!cancelled) setStats(res);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Failed to load metrics.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="space-y-6">
      {/* Welcome Banner */}
      <section className="flex flex-col justify-between gap-6 rounded-xl border border-slate-200 bg-white p-6 sm:flex-row sm:items-center lg:p-7 dark:border-white/[0.07] dark:bg-[#161922]">
        <div className="max-w-2xl">
          <p className="text-xs font-medium text-blue-600 dark:text-blue-400">
            Workspace Overview
          </p>
          <h1 className="mt-1.5 text-2xl font-semibold tracking-tight text-balance text-slate-900 sm:text-3xl dark:text-slate-100">
            Your knowledge, intelligently connected.
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
            Organize documents into dedicated knowledge bases, inspect extracted passages, ask
            grounded questions with verified citations, and benchmark retrieval quality.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('knowledge-bases')}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 whitespace-nowrap shrink-0 transition-colors hover:bg-slate-50 dark:border-white/[0.1] dark:bg-[#111318] dark:text-slate-200 dark:hover:bg-white/[0.05]"
          >
            <FolderPlus className="h-4 w-4" />
            Knowledge Bases
          </button>
          <button
            type="button"
            onClick={() => onNavigate('workspace')}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white whitespace-nowrap shrink-0 transition-colors hover:bg-blue-700"
          >
            <Upload className="h-4 w-4" />
            Open Workspace
          </button>
        </div>
      </section>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300">
          {error}
        </div>
      )}

      {/* 4-Column Metric Strip */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-white/[0.07] dark:bg-[#161922]">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Total Documents</p>
          <p className="mt-2 font-mono text-3xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
            {loading ? '—' : (stats?.totalDocuments ?? 0)}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {stats ? `${stats.indexedDocuments} indexed · ${stats.failedDocuments} failed` : 'Loading...'}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-white/[0.07] dark:bg-[#161922]">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Total Processed Chunks
          </p>
          <p className="mt-2 font-mono text-3xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
            {loading ? '—' : (stats?.totalChunks ?? 0)}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
            Embedded vector passages
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-white/[0.07] dark:bg-[#161922]">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Total Questions Asked
          </p>
          <p className="mt-2 font-mono text-3xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
            {loading ? '—' : (stats?.totalQuestionsAsked ?? 0)}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            Across {stats?.totalConversations ?? 0} conversations
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-white/[0.07] dark:bg-[#161922]">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Total Knowledge Bases
          </p>
          <p className="mt-2 font-mono text-3xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
            {loading ? '—' : (stats?.totalKnowledgeBases ?? 0)}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
            Isolated user collections
          </p>
        </div>
      </section>

      {/* Processing Pipeline Breakdown */}
      {stats && stats.totalDocuments > 0 && (
        <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-white/[0.07] dark:bg-[#161922]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Document Processing Status
            </h2>
            <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
              {stats.indexedDocuments} of {stats.totalDocuments} indexed
            </span>
          </div>
          <div className="mt-3 flex h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-white/[0.07]">
            {stats.indexedDocuments > 0 && (
              <div
                className="bg-emerald-500 transition-all"
                style={{ width: `${(stats.indexedDocuments / stats.totalDocuments) * 100}%` }}
              />
            )}
            {stats.processingDocuments > 0 && (
              <div
                className="bg-blue-600 transition-all"
                style={{ width: `${(stats.processingDocuments / stats.totalDocuments) * 100}%` }}
              />
            )}
            {stats.failedDocuments > 0 && (
              <div
                className="bg-red-500 transition-all"
                style={{ width: `${(stats.failedDocuments / stats.totalDocuments) * 100}%` }}
              />
            )}
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-5 text-xs text-slate-600 dark:text-slate-400 tabular-nums">
            <span>Indexed: {stats.statusBreakdown.indexed}</span>
            <span>In Progress: {stats.processingDocuments}</span>
            <span>Failed: {stats.statusBreakdown.failed}</span>
          </div>
        </section>
      )}

      {/* Recent Documents & Recent Conversations */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="rounded-xl border border-slate-200 bg-white lg:col-span-7 dark:border-white/[0.07] dark:bg-[#161922]">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-white/[0.07]">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Recent Documents
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('workspace')}
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300"
            >
              Open Workspace
              <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {!loading && (!stats || stats.recentDocuments.length === 0) ? (
            <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
              <FileUp className="h-8 w-8 text-slate-400 dark:text-slate-500" />
              <p className="mt-3 text-sm font-medium text-slate-900 dark:text-slate-100">
                No documents uploaded yet
              </p>
              <p className="mt-1 max-w-sm text-xs text-slate-500 dark:text-slate-400">
                Create a knowledge base and upload PDF, DOCX, TXT, or Markdown files to build your
                searchable vector index.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('workspace')}
                className="mt-4 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700"
              >
                Get Started
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs text-slate-500 dark:border-white/[0.07] dark:text-slate-400">
                    <th className="px-5 py-3 font-medium">Document</th>
                    <th className="px-3 py-3 font-medium">Knowledge Base</th>
                    <th className="px-3 py-3 text-right font-medium">Chunks</th>
                    <th className="px-5 py-3 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-white/[0.05]">
                  {(stats?.recentDocuments ?? []).map((doc) => (
                    <tr
                      key={doc.id}
                      onClick={() => onInspectDocument(doc.id)}
                      className="cursor-pointer transition-colors hover:bg-slate-50 dark:hover:bg-white/[0.03]"
                    >
                      <td className="px-5 py-3">
                        <p className="max-w-[220px] truncate font-medium text-slate-900 dark:text-slate-100">
                          {doc.filename}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                          {formatDocType(doc.mimeType, doc.filename)} · {doc.pageCount}p
                        </p>
                      </td>
                      <td className="px-3 py-3 text-xs text-slate-600 dark:text-slate-400">
                        {doc.knowledgeBaseName}
                      </td>
                      <td className="px-3 py-3 text-right font-mono text-xs tabular-nums text-slate-700 dark:text-slate-300">
                        {doc.chunkCount}
                      </td>
                      <td className="px-5 py-3">
                        <StatusLabel status={doc.processingStatus} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="rounded-xl border border-slate-200 bg-white lg:col-span-5 dark:border-white/[0.07] dark:bg-[#161922]">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-white/[0.07]">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Recent Conversations
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('chat')}
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300"
            >
              Open Chat
              <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {!loading && (!stats || stats.recentConversations.length === 0) ? (
            <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
              <MessageSquare className="h-8 w-8 text-slate-400 dark:text-slate-500" />
              <p className="mt-3 text-sm font-medium text-slate-900 dark:text-slate-100">
                No conversations yet
              </p>
              <p className="mt-1 max-w-xs text-xs text-slate-500 dark:text-slate-400">
                Once documents are indexed, ask questions in AI Assistant to get grounded answers
                with clickable citations.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-white/[0.05]">
              {(stats?.recentConversations ?? []).map((conv) => (
                <button
                  key={conv.id}
                  type="button"
                  onClick={() => onOpenConversation(conv.id, conv.knowledgeBaseId)}
                  className="flex w-full items-start justify-between gap-3 px-5 py-3.5 text-left transition-colors hover:bg-slate-50 dark:hover:bg-white/[0.03]"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                      {conv.title}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      {conv.knowledgeBaseName} · {conv.messageCount} messages
                    </p>
                  </div>
                  <span className="shrink-0 text-xs text-slate-400 tabular-nums dark:text-slate-500">
                    {new Date(conv.updatedAt).toLocaleDateString()}
                  </span>
                </button>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
