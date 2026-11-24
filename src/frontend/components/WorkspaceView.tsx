import {
  ChevronRight,
  Database,
  Eye,
  FileCode2,
  FileSpreadsheet,
  FileText,
  FolderPlus,
  LayoutGrid,
  List,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { DocumentRecord, KnowledgeBase } from '../../shared/types.ts';
import { StatusLabel, formatBytes, formatDocType } from './StatusLabel.tsx';
import { api } from '../services/api.ts';

interface WorkspaceViewProps {
  knowledgeBases: KnowledgeBase[];
  activeKbId: string;
  onSelectKb: (kbId: string) => void;
  documents: Array<Omit<DocumentRecord, 'extractedPages'>>;
  loading: boolean;
  onRefreshWorkspace: (silent?: boolean) => Promise<void>;
  onInspectDocument: (documentId: string) => void;
}

const ALLOWED_EXTENSIONS = ['.pdf', '.docx', '.txt', '.md'];
const MAX_MB = 15;

function formatRelativeDate(iso: string): string {
  const date = new Date(iso);
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfDoc = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const diffDays = Math.round((startOfToday - startOfDoc) / 86400000);
  if (diffDays === 0) return 'Today';
  if (diffDays === 1) return 'Yesterday';
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function FileTypeIcon({ mimeType, filename }: { mimeType: string; filename: string }) {
  const type = formatDocType(mimeType, filename);
  if (type === 'PDF') {
    return (
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600 dark:bg-blue-500/15 dark:text-blue-400">
        <FileText className="h-4 w-4" />
      </div>
    );
  }
  if (type === 'MD') {
    return (
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-400">
        <FileCode2 className="h-4 w-4" />
      </div>
    );
  }
  if (type === 'DOCX') {
    return (
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-400">
        <FileSpreadsheet className="h-4 w-4" />
      </div>
    );
  }
  return (
    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600 dark:bg-white/[0.08] dark:text-slate-300">
      <FileText className="h-4 w-4" />
    </div>
  );
}

export function WorkspaceView({
  knowledgeBases,
  activeKbId,
  onSelectKb,
  documents,
  loading,
  onRefreshWorkspace,
  onInspectDocument,
}: WorkspaceViewProps) {
  const [viewMode, setViewMode] = useState<'list' | 'grid'>('list');
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<'ALL' | 'PDF' | 'DOCX' | 'TXT' | 'MD'>('ALL');

  const [dragActive, setDragActive] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [reprocessingId, setReprocessingId] = useState<string | null>(null);
  const [seeding, setSeeding] = useState(false);

  const [showCreateKb, setShowCreateKb] = useState(false);
  const [newKbName, setNewKbName] = useState('');
  const [newKbDesc, setNewKbDesc] = useState('');
  const [creatingKb, setCreatingKb] = useState(false);

  const [messages, setMessages] = useState<Array<{ kind: 'ok' | 'err'; text: string }>>([]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const activeKb = useMemo(
    () => knowledgeBases.find((k) => k.id === activeKbId) || null,
    [knowledgeBases, activeKbId]
  );

  // Poll automatically whenever any document is actively extracting/chunking/embedding
  const hasActiveProcessing = useMemo(
    () =>
      documents.some((d) =>
        ['uploaded', 'extracting', 'chunking', 'embedding'].includes(d.processingStatus)
      ),
    [documents]
  );

  useEffect(() => {
    if (!hasActiveProcessing) return;
    const timer = window.setInterval(() => {
      void onRefreshWorkspace(true);
    }, 2500);
    return () => window.clearInterval(timer);
  }, [hasActiveProcessing, onRefreshWorkspace]);

  const filteredDocs = useMemo(() => {
    return documents.filter((d) => {
      if (activeKbId && d.knowledgeBaseId !== activeKbId) return false;
      const docType = formatDocType(d.mimeType, d.filename);
      if (typeFilter !== 'ALL' && docType !== typeFilter) return false;
      if (searchQuery.trim() && !d.filename.toLowerCase().includes(searchQuery.toLowerCase())) {
        return false;
      }
      return true;
    });
  }, [documents, activeKbId, typeFilter, searchQuery]);

  const handleCreateKb = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newKbName.trim()) return;
    setCreatingKb(true);
    setMessages([]);
    try {
      const res = await api.knowledgeBases.create({
        name: newKbName.trim(),
        description: newKbDesc.trim(),
      });
      await onRefreshWorkspace(true);
      onSelectKb(res.knowledgeBase.id);
      setNewKbName('');
      setNewKbDesc('');
      setShowCreateKb(false);
      setMessages([
        { kind: 'ok', text: `Created knowledge base "${res.knowledgeBase.name}".` },
      ]);
    } catch (err: unknown) {
      setMessages([
        {
          kind: 'err',
          text: err instanceof Error ? err.message : 'Could not create knowledge base.',
        },
      ]);
    } finally {
      setCreatingKb(false);
    }
  };

  const handleFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;

    let targetKbId = activeKbId;
    if (!targetKbId) {
      setShowCreateKb(true);
      setMessages([{ kind: 'err', text: 'Create a Knowledge Base first to upload documents.' }]);
      return;
    }

    const validFiles: File[] = [];
    const clientErrors: Array<{ kind: 'ok' | 'err'; text: string }> = [];

    for (const file of Array.from(fileList)) {
      const lower = file.name.toLowerCase();
      if (!ALLOWED_EXTENSIONS.some((ext) => lower.endsWith(ext))) {
        clientErrors.push({
          kind: 'err',
          text: `${file.name}: Unsupported format. Allowed: PDF, DOCX, TXT, MD.`,
        });
        continue;
      }
      if (file.size === 0) {
        clientErrors.push({ kind: 'err', text: `${file.name}: File is empty.` });
        continue;
      }
      if (file.size > MAX_MB * 1024 * 1024) {
        clientErrors.push({ kind: 'err', text: `${file.name}: Exceeds ${MAX_MB} MB limit.` });
        continue;
      }
      validFiles.push(file);
    }

    if (validFiles.length === 0) {
      setMessages(clientErrors);
      return;
    }

    setUploading(true);
    setUploadProgress(0);
    setMessages(clientErrors);

    try {
      const res = await api.documents.upload(targetKbId, validFiles, (pct) => {
        setUploadProgress(pct);
      });
      const feedback: Array<{ kind: 'ok' | 'err'; text: string }> = [...clientErrors];
      for (const item of res.results) {
        if (item.status === 'indexed') {
          feedback.push({
            kind: 'ok',
            text: `${item.filename}: Indexed (${item.document?.chunkCount ?? 0} chunks, ${item.document?.pageCount ?? 1} pages).`,
          });
        } else if (item.status === 'processing') {
          feedback.push({
            kind: 'ok',
            text: `${item.filename}: Extracted & chunked (${item.document?.totalChunksToEmbed ?? 0} chunks). Generating embeddings in background...`,
          });
        } else {
          feedback.push({
            kind: 'err',
            text: `${item.filename}: ${item.error || 'Processing failed.'}`,
          });
        }
      }
      setMessages(feedback);
      await onRefreshWorkspace(true);
    } catch (err: unknown) {
      setMessages([
        ...clientErrors,
        { kind: 'err', text: err instanceof Error ? err.message : 'Upload failed.' },
      ]);
    } finally {
      setUploading(false);
      setUploadProgress(0);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleReprocess = async (docId: string) => {
    setReprocessingId(docId);
    setMessages([]);
    try {
      const res = await api.documents.reprocess(docId);
      await onRefreshWorkspace(true);
      if (res.document.processingStatus === 'embedding') {
        setMessages([
          {
            kind: 'ok',
            text: `Reprocessing "${res.document.filename}" (${res.document.totalChunksToEmbed ?? 0} chunks) in background...`,
          },
        ]);
      } else {
        setMessages([
          {
            kind: 'ok',
            text: `Reprocessed "${res.document.filename}" (${res.document.chunkCount} chunks indexed).`,
          },
        ]);
      }
    } catch (err: unknown) {
      setMessages([
        { kind: 'err', text: err instanceof Error ? err.message : 'Reprocessing failed.' },
      ]);
      await onRefreshWorkspace(true);
    } finally {
      setReprocessingId(null);
    }
  };

  const handleDelete = async (doc: Omit<DocumentRecord, 'extractedPages'>) => {
    try {
      await api.documents.delete(doc.id);
      await onRefreshWorkspace(true);
      setMessages([{ kind: 'ok', text: `Deleted "${doc.filename}" and its vector chunks.` }]);
    } catch (err: unknown) {
      setMessages([{ kind: 'err', text: err instanceof Error ? err.message : 'Delete failed.' }]);
    }
  };

  const handleSeedSample = async () => {
    if (!activeKbId) return;
    setSeeding(true);
    setMessages([]);
    try {
      const res = await api.knowledgeBases.seedSample(activeKbId);
      await onRefreshWorkspace(true);
      setMessages([
        {
          kind: 'ok',
          text: `Indexed ${res.documents.length} reference documents and added ${res.questionsAdded} benchmark questions.`,
        },
      ]);
    } catch (err: unknown) {
      setMessages([
        { kind: 'err', text: err instanceof Error ? err.message : 'Failed to load sample corpus.' },
      ]);
    } finally {
      setSeeding(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Upload Knowledge Zone */}
      <section>
        <h1 className="text-base font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          Upload Knowledge
        </h1>

        {knowledgeBases.length === 0 && !loading ? (
          <div className="mt-3 flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white px-6 py-10 text-center dark:border-white/[0.12] dark:bg-[#161922]/50">
            <div className="flex h-11 w-11 items-center justify-center rounded-full bg-slate-100 text-slate-600 dark:bg-white/[0.08] dark:text-slate-300">
              <Database className="h-5 w-5" />
            </div>
            <p className="mt-3 text-sm font-medium text-slate-900 dark:text-slate-100">
              Create your first Knowledge Base
            </p>
            <p className="mt-1 max-w-sm text-xs text-slate-500 dark:text-slate-400">
              Group documents into isolated collections before uploading files and querying the AI
              Assistant.
            </p>
            <button
              type="button"
              onClick={() => setShowCreateKb(true)}
              className="mt-4 inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white whitespace-nowrap transition-colors hover:bg-blue-700"
            >
              <FolderPlus className="h-4 w-4" />
              New Knowledge Base
            </button>
          </div>
        ) : (
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragActive(false);
              handleFiles(e.dataTransfer.files);
            }}
            onClick={() => !uploading && fileInputRef.current?.click()}
            className={`mt-3 flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed px-6 py-9 text-center transition-colors ${
              dragActive
                ? 'border-blue-500 bg-blue-50/60 dark:border-blue-400 dark:bg-blue-500/10'
                : 'border-slate-300 bg-white hover:border-slate-400 hover:bg-slate-50/70 dark:border-white/[0.14] dark:bg-[#161922]/40 dark:hover:border-white/[0.24] dark:hover:bg-[#161922]/70'
            }`}
          >
            <div className="flex h-11 w-11 items-center justify-center rounded-full bg-slate-100 text-slate-700 dark:bg-white/[0.07] dark:text-slate-200">
              <Upload className="h-5 w-5" />
            </div>
            <p className="mt-3 text-sm font-medium text-slate-900 dark:text-slate-100">
              {uploading ? 'Uploading and indexing knowledge...' : 'Click to upload or drag and drop'}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              PDF, TXT, MD or DOCX (max. {MAX_MB}MB)
            </p>

            {uploading && (
              <div className="mt-4 w-full max-w-xs">
                <div className="flex justify-between text-xs text-slate-600 tabular-nums dark:text-slate-400">
                  <span>{uploadProgress < 100 ? 'Uploading...' : 'Extracting & Embedding...'}</span>
                  <span>{uploadProgress}%</span>
                </div>
                <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-white/[0.1]">
                  <div
                    className="h-full bg-blue-600 transition-all"
                    style={{ width: `${uploadProgress}%` }}
                  />
                </div>
              </div>
            )}

            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".pdf,.docx,.txt,.md"
              className="hidden"
              onChange={(e) => handleFiles(e.target.files)}
            />
          </div>
        )}
      </section>

      {/* Inline Create Knowledge Base Panel */}
      {showCreateKb && (
        <form
          onSubmit={handleCreateKb}
          className="rounded-xl border border-slate-200 bg-white p-4 dark:border-white/[0.09] dark:bg-[#161922]"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Create Knowledge Base
            </h2>
            <button
              type="button"
              onClick={() => setShowCreateKb(false)}
              className="rounded-md p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              aria-label="Close form"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-12">
            <input
              type="text"
              required
              value={newKbName}
              onChange={(e) => setNewKbName(e.target.value)}
              placeholder="Name (e.g., Product Specs)"
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-blue-500 sm:col-span-5 dark:border-white/[0.1] dark:bg-[#0E1016] dark:text-slate-100"
            />
            <input
              type="text"
              value={newKbDesc}
              onChange={(e) => setNewKbDesc(e.target.value)}
              placeholder="Optional description"
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-blue-500 sm:col-span-5 dark:border-white/[0.1] dark:bg-[#0E1016] dark:text-slate-100"
            />
            <button
              type="submit"
              disabled={creatingKb}
              className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white whitespace-nowrap hover:bg-blue-700 disabled:opacity-50 sm:col-span-2"
            >
              {creatingKb ? 'Creating...' : 'Create'}
            </button>
          </div>
        </form>
      )}

      {/* Status Alerts */}
      {messages.length > 0 && (
        <div className="space-y-2">
          {messages.map((m, i) => (
            <div
              key={i}
              className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-2.5 text-xs ${
                m.kind === 'err'
                  ? 'border-red-200 bg-red-50 text-red-700 dark:border-red-500/30 dark:bg-red-950/30 dark:text-red-300'
                  : 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-950/30 dark:text-emerald-300'
              }`}
            >
              <span>{m.text}</span>
              <button
                type="button"
                onClick={() => setMessages((prev) => prev.filter((_, idx) => idx !== i))}
                className="shrink-0 opacity-60 hover:opacity-100"
                aria-label="Dismiss notification"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Breadcrumb & Toolbar */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-sm">
            <span className="text-slate-500 dark:text-slate-400">Workspace</span>
            <ChevronRight className="h-3.5 w-3.5 text-slate-400 dark:text-slate-600" />
            <span className="font-semibold text-slate-900 dark:text-slate-100">
              {activeKb ? activeKb.name : 'Knowledge Base'}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="flex items-center rounded-lg border border-slate-200 bg-white p-0.5 dark:border-white/[0.08] dark:bg-[#161922]">
              <button
                type="button"
                onClick={() => setViewMode('list')}
                className={`rounded-md p-1.5 transition-colors ${
                  viewMode === 'list'
                    ? 'bg-slate-100 text-slate-900 dark:bg-white/[0.1] dark:text-white'
                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
                aria-label="List view"
                title="List view"
              >
                <List className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                className={`rounded-md p-1.5 transition-colors ${
                  viewMode === 'grid'
                    ? 'bg-slate-100 text-slate-900 dark:bg-white/[0.1] dark:text-white'
                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
                aria-label="Grid view"
                title="Grid view"
              >
                <LayoutGrid className="h-4 w-4" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => setShowCreateKb((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white whitespace-nowrap shrink-0 transition-colors hover:bg-blue-700"
            >
              <Plus className="h-3.5 w-3.5" />
              Add New
            </button>
          </div>
        </div>

        {/* Search & File Type Filter */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1 max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter files..."
              className="w-full rounded-lg border border-slate-200 bg-white py-1.5 pl-8 pr-3 text-xs text-slate-900 outline-none focus:border-blue-500 dark:border-white/[0.08] dark:bg-[#161922] dark:text-slate-100"
            />
          </div>

          <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white p-0.5 dark:border-white/[0.08] dark:bg-[#161922]">
            {(['ALL', 'PDF', 'DOCX', 'TXT', 'MD'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTypeFilter(t)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
                  typeFilter === t
                    ? 'bg-slate-900 text-white dark:bg-blue-600 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                {t === 'ALL' ? 'All' : t}
              </button>
            ))}
          </div>
        </div>

        {/* Document Rows / Cards */}
        {loading ? (
          <div className="space-y-2.5">
            <div className="h-14 animate-pulse rounded-xl bg-slate-200/70 dark:bg-[#161922]" />
            <div className="h-14 animate-pulse rounded-xl bg-slate-200/70 dark:bg-[#161922]" />
          </div>
        ) : filteredDocs.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-xl border border-slate-200 bg-white px-6 py-12 text-center dark:border-white/[0.07] dark:bg-[#161922]/50">
            <FileText className="h-8 w-8 text-slate-400 dark:text-slate-500" />
            <p className="mt-3 text-sm font-medium text-slate-900 dark:text-slate-100">
              {documents.length === 0 ? 'No documents in this knowledge base' : 'No matching files'}
            </p>
            <p className="mt-1 max-w-sm text-xs text-slate-500 dark:text-slate-400">
              Upload PDF, DOCX, TXT, or Markdown files above—or load our 3-document ML/RAG starter
              corpus to test grounded Q&amp;A immediately.
            </p>
            {activeKbId && (
              <button
                type="button"
                disabled={seeding}
                onClick={handleSeedSample}
                className="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-50 dark:border-white/[0.1] dark:bg-white/[0.05] dark:text-slate-200 dark:hover:bg-white/[0.09]"
              >
                <Sparkles className="h-3.5 w-3.5 text-blue-500" />
                {seeding ? 'Indexing Sample Corpus...' : 'Load Sample ML Corpus'}
              </button>
            )}
          </div>
        ) : viewMode === 'list' ? (
          <div className="space-y-2">
            {/* Table Column Header */}
            <div className="hidden grid-cols-12 items-center gap-3 px-4 py-1.5 text-[11px] font-medium text-slate-500 sm:grid dark:text-slate-400">
              <div className="col-span-5">File Name</div>
              <div className="col-span-3">Status</div>
              <div className="col-span-1 text-right">Added</div>
              <div className="col-span-1 text-right">Size</div>
              <div className="col-span-2 text-right">Actions</div>
            </div>

            {filteredDocs.map((doc) => (
              <div
                key={doc.id}
                onClick={() => onInspectDocument(doc.id)}
                className="group grid cursor-pointer grid-cols-1 items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 transition-colors hover:border-slate-300 hover:bg-slate-50/70 sm:grid-cols-12 dark:border-white/[0.07] dark:bg-[#161922] dark:hover:border-white/[0.14] dark:hover:bg-[#1A1E29]"
              >
                <div className="flex min-w-0 items-center gap-3 sm:col-span-5">
                  <FileTypeIcon mimeType={doc.mimeType} filename={doc.filename} />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                      {doc.filename}
                    </p>
                    <p className="truncate text-xs text-slate-500 tabular-nums dark:text-slate-400">
                      {doc.pageCount > 0 ? `${doc.pageCount}p · ` : ''}
                      {doc.processingStatus === 'embedding' && doc.totalChunksToEmbed
                        ? `${doc.embeddedChunkCount ?? 0}/${doc.totalChunksToEmbed} chunks`
                        : `${doc.chunkCount} chunks`}
                      {doc.processingError ? ` · ${doc.processingError}` : ''}
                    </p>
                  </div>
                </div>

                <div className="sm:col-span-3">
                  <StatusLabel
                    status={doc.processingStatus}
                    embedded={doc.embeddedChunkCount}
                    total={doc.totalChunksToEmbed}
                  />
                </div>

                <div className="text-xs text-slate-500 tabular-nums sm:col-span-1 sm:text-right dark:text-slate-400">
                  {formatRelativeDate(doc.createdAt)}
                </div>

                <div className="font-mono text-xs text-slate-500 tabular-nums sm:col-span-1 sm:text-right dark:text-slate-400">
                  {formatBytes(doc.fileSize)}
                </div>

                <div
                  className="flex items-center justify-end gap-1 sm:col-span-2"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    onClick={() => onInspectDocument(doc.id)}
                    className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-white/[0.08] dark:hover:text-slate-100"
                    title="Inspect document"
                    aria-label={`Inspect ${doc.filename}`}
                  >
                    <Eye className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    disabled={reprocessingId === doc.id || doc.processingStatus === 'embedding'}
                    onClick={() => handleReprocess(doc.id)}
                    className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-blue-600 disabled:opacity-40 dark:hover:bg-white/[0.08] dark:hover:text-blue-400"
                    title="Reprocess document"
                    aria-label={`Reprocess ${doc.filename}`}
                  >
                    <RefreshCw
                      className={`h-4 w-4 ${
                        reprocessingId === doc.id || doc.processingStatus === 'embedding'
                          ? 'animate-spin'
                          : ''
                      }`}
                    />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(doc)}
                    className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-500/15 dark:hover:text-red-400"
                    title="Delete document"
                    aria-label={`Delete ${doc.filename}`}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {filteredDocs.map((doc) => (
              <div
                key={doc.id}
                onClick={() => onInspectDocument(doc.id)}
                className="flex cursor-pointer flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 transition-colors hover:border-slate-300 dark:border-white/[0.07] dark:bg-[#161922] dark:hover:border-white/[0.14]"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <FileTypeIcon mimeType={doc.mimeType} filename={doc.filename} />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                        {doc.filename}
                      </p>
                      <p className="text-xs text-slate-500 tabular-nums dark:text-slate-400">
                        {formatBytes(doc.fileSize)} · {formatRelativeDate(doc.createdAt)}
                      </p>
                    </div>
                  </div>
                </div>

                <div
                  className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 dark:border-white/[0.06]"
                  onClick={(e) => e.stopPropagation()}
                >
                  <StatusLabel
                    status={doc.processingStatus}
                    embedded={doc.embeddedChunkCount}
                    total={doc.totalChunksToEmbed}
                  />
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={reprocessingId === doc.id || doc.processingStatus === 'embedding'}
                      onClick={() => handleReprocess(doc.id)}
                      className="rounded-lg p-1.5 text-slate-400 hover:text-blue-500 disabled:opacity-40"
                      aria-label={`Reprocess ${doc.filename}`}
                    >
                      <RefreshCw
                        className={`h-3.5 w-3.5 ${
                          reprocessingId === doc.id || doc.processingStatus === 'embedding'
                            ? 'animate-spin'
                            : ''
                        }`}
                      />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(doc)}
                      className="rounded-lg p-1.5 text-slate-400 hover:text-red-500"
                      aria-label={`Delete ${doc.filename}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
