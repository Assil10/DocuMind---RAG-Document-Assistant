import {
  AlertTriangle,
  Eye,
  FileUp,
  RefreshCw,
  Search,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { DocumentRecord, KnowledgeBase } from '../../shared/types.ts';
import { StatusLabel, formatBytes, formatDocType } from '../components/StatusLabel.tsx';
import { api } from '../services/api.ts';

interface DocumentsPageProps {
  initialKnowledgeBaseId?: string;
  onInspectDocument: (documentId: string) => void;
  onGoToKnowledgeBases: () => void;
}

const ALLOWED_EXTENSIONS = ['.pdf', '.docx', '.txt', '.md'];
const MAX_MB = 15;

export function DocumentsPage({
  initialKnowledgeBaseId,
  onInspectDocument,
  onGoToKnowledgeBases,
}: DocumentsPageProps) {
  const [kbs, setKbs] = useState<KnowledgeBase[]>([]);
  const [selectedKbId, setSelectedKbId] = useState(initialKnowledgeBaseId || '');
  const [docs, setDocs] = useState<Array<Omit<DocumentRecord, 'extractedPages'>>>([]);
  const [loading, setLoading] = useState(true);

  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<'ALL' | 'PDF' | 'DOCX' | 'TXT' | 'MD'>('ALL');
  const [kbFilter, setKbFilter] = useState<string>('ALL');

  const [dragActive, setDragActive] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [reprocessingId, setReprocessingId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Array<{ kind: 'ok' | 'err'; text: string }>>([]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const loadAll = async () => {
    setLoading(true);
    try {
      const [kbRes, docRes] = await Promise.all([
        api.knowledgeBases.list(),
        api.documents.list(),
      ]);
      setKbs(kbRes.knowledgeBases);
      setDocs(docRes.documents);
      if (!selectedKbId && kbRes.knowledgeBases.length > 0) {
        setSelectedKbId(kbRes.knowledgeBases[0].id);
      }
    } catch (err: unknown) {
      setMessages([
        { kind: 'err', text: err instanceof Error ? err.message : 'Failed to load documents.' },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const refreshDocs = async () => {
    try {
      const docRes = await api.documents.list();
      setDocs(docRes.documents);
    } catch {
      // Silent background refresh
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  useEffect(() => {
    if (initialKnowledgeBaseId) {
      setSelectedKbId(initialKnowledgeBaseId);
    }
  }, [initialKnowledgeBaseId]);

  const hasActiveProcessing = useMemo(
    () =>
      docs.some((d) =>
        ['uploaded', 'extracting', 'chunking', 'embedding'].includes(d.processingStatus),
      ),
    [docs],
  );

  useEffect(() => {
    if (!hasActiveProcessing) return;
    const timer = window.setInterval(() => {
      void refreshDocs();
    }, 2500);
    return () => window.clearInterval(timer);
  }, [hasActiveProcessing]);

  const kbNameMap = useMemo(() => new Map(kbs.map((k) => [k.id, k.name])), [kbs]);

  const filteredDocs = useMemo(() => {
    return docs.filter((d) => {
      if (kbFilter !== 'ALL' && d.knowledgeBaseId !== kbFilter) return false;
      const docType = formatDocType(d.mimeType, d.filename);
      if (typeFilter !== 'ALL' && docType !== typeFilter) return false;
      if (searchQuery.trim() && !d.filename.toLowerCase().includes(searchQuery.toLowerCase())) {
        return false;
      }
      return true;
    });
  }, [docs, kbFilter, typeFilter, searchQuery]);

  const handleFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    if (!selectedKbId) {
      setMessages([{ kind: 'err', text: 'Create or select a Knowledge Base before uploading.' }]);
      return;
    }

    const validFiles: File[] = [];
    const clientErrors: Array<{ kind: 'ok' | 'err'; text: string }> = [];

    for (const file of Array.from(fileList)) {
      const lower = file.name.toLowerCase();
      const hasValidExt = ALLOWED_EXTENSIONS.some((ext) => lower.endsWith(ext));
      if (!hasValidExt) {
        clientErrors.push({
          kind: 'err',
          text: `${file.name}: Unsupported file format. Allowed: PDF, DOCX, TXT, MD.`,
        });
        continue;
      }
      if (file.size === 0) {
        clientErrors.push({ kind: 'err', text: `${file.name}: File is empty.` });
        continue;
      }
      if (file.size > MAX_MB * 1024 * 1024) {
        clientErrors.push({
          kind: 'err',
          text: `${file.name}: Exceeds ${MAX_MB} MB limit.`,
        });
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
      const res = await api.documents.upload(selectedKbId, validFiles, (pct) => {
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
            text: `${item.filename}: Extracted & chunked (${item.document?.totalChunksToEmbed ?? 0} chunks, ${item.document?.pageCount ?? 1} pages). Generating embeddings in background with rate-limit pacing...`,
          });
        } else {
          feedback.push({
            kind: 'err',
            text: `${item.filename}: ${item.error || 'Processing failed.'}`,
          });
        }
      }
      setMessages(feedback);
      await loadAll();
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
      setDocs((prev) => prev.map((d) => (d.id === docId ? res.document : d)));
      if (res.document.processingStatus === 'embedding') {
        setMessages([
          {
            kind: 'ok',
            text: `Reprocessing "${res.document.filename}" (${res.document.totalChunksToEmbed ?? 0} chunks) in background with rate-limit pacing. Progress updates automatically below.`,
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
        {
          kind: 'err',
          text: err instanceof Error ? err.message : 'Reprocessing failed.',
        },
      ]);
      await loadAll();
    } finally {
      setReprocessingId(null);
    }
  };

  const handleDelete = async (doc: Omit<DocumentRecord, 'extractedPages'>) => {
    try {
      await api.documents.delete(doc.id);
      setDocs((prev) => prev.filter((d) => d.id !== doc.id));
      setMessages([{ kind: 'ok', text: `Deleted "${doc.filename}" and its chunks.` }]);
    } catch (err: unknown) {
      setMessages([
        { kind: 'err', text: err instanceof Error ? err.message : 'Delete failed.' },
      ]);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
          Document Library
        </h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Upload PDF, DOCX, TXT, or Markdown files. Documents are extracted, chunked, and embedded
          with Gemini before entering your vector index.
        </p>
      </div>

      {/* Upload Zone */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        {kbs.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-6 text-center">
            <AlertTriangle className="h-7 w-7 text-amber-500" />
            <p className="mt-2 text-sm font-medium text-slate-900 dark:text-slate-100">
              Create a Knowledge Base first
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Uploaded documents must belong to a knowledge base.
            </p>
            <button
              type="button"
              onClick={onGoToKnowledgeBases}
              className="mt-4 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-700"
            >
              Go to Knowledge Bases
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-3">
                <label
                  htmlFor="upload-kb-select"
                  className="text-xs font-medium text-slate-700 whitespace-nowrap dark:text-slate-300"
                >
                  Target Knowledge Base
                </label>
                <select
                  id="upload-kb-select"
                  value={selectedKbId}
                  onChange={(e) => setSelectedKbId(e.target.value)}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-900 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  {kbs.map((kb) => (
                    <option key={kb.id} value={kb.id}>
                      {kb.name}
                    </option>
                  ))}
                </select>
              </div>
              <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                Max {MAX_MB} MB per file · PDF, DOCX, TXT, MD
              </span>
            </div>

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
              className={`flex cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed px-6 py-8 text-center transition-colors ${
                dragActive
                  ? 'border-indigo-500 bg-indigo-50/50 dark:bg-indigo-950/20'
                  : 'border-slate-200 hover:border-slate-300 hover:bg-slate-50/60 dark:border-slate-700 dark:hover:border-slate-600 dark:hover:bg-slate-800/40'
              }`}
            >
              <UploadCloud className="h-8 w-8 text-indigo-600 dark:text-indigo-400" />
              <p className="mt-2.5 text-sm font-medium text-slate-900 dark:text-slate-100">
                {uploading
                  ? 'Uploading and indexing documents...'
                  : 'Drag and drop files here, or click to browse'}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Multiple files supported · Duplicate content is detected automatically via SHA-256
              </p>

              {uploading && (
                <div className="mt-4 w-full max-w-xs">
                  <div className="flex justify-between text-xs text-slate-600 dark:text-slate-400 tabular-nums">
                    <span>{uploadProgress < 100 ? 'Uploading...' : 'Extracting & Embedding...'}</span>
                    <span>{uploadProgress}%</span>
                  </div>
                  <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                    <div
                      className="h-full bg-indigo-600 transition-all"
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
          </div>
        )}
      </section>

      {messages.length > 0 && (
        <div className="space-y-2">
          {messages.map((m, i) => (
            <div
              key={i}
              className={`rounded-lg border px-4 py-2.5 text-sm ${
                m.kind === 'err'
                  ? 'border-red-200 bg-red-50 text-red-700 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300'
                  : 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-300'
              }`}
            >
              {m.text}
            </div>
          ))}
        </div>
      )}

      {/* Search & Filters */}
      <section className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col gap-3 border-b border-slate-200 p-4 lg:flex-row lg:items-center lg:justify-between dark:border-slate-800">
          <div className="relative flex-1 max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search documents by filename..."
              className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <select
              aria-label="Filter by knowledge base"
              value={kbFilter}
              onChange={(e) => setKbFilter(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
            >
              <option value="ALL">All Knowledge Bases</option>
              {kbs.map((kb) => (
                <option key={kb.id} value={kb.id}>
                  {kb.name}
                </option>
              ))}
            </select>

            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
              {(['ALL', 'PDF', 'DOCX', 'TXT', 'MD'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTypeFilter(t)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
                    typeFilter === t
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                >
                  {t === 'ALL' ? 'All' : t}
                </button>
              ))}
            </div>
          </div>
        </div>

        {loading ? (
          <div className="space-y-2 p-5">
            <div className="h-10 animate-pulse rounded bg-slate-100 dark:bg-slate-800" />
            <div className="h-10 animate-pulse rounded bg-slate-100 dark:bg-slate-800" />
          </div>
        ) : filteredDocs.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
            <FileUp className="h-8 w-8 text-slate-400" />
            <p className="mt-3 text-sm font-medium text-slate-900 dark:text-slate-100">
              No matching documents
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Upload files above or adjust your search and type filters.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <th className="px-5 py-3 font-medium">Document</th>
                  <th className="px-3 py-3 font-medium">Knowledge Base</th>
                  <th className="px-3 py-3 font-medium">Type</th>
                  <th className="px-3 py-3 text-right font-medium">Pages</th>
                  <th className="px-3 py-3 text-right font-medium">Chunks</th>
                  <th className="px-3 py-3 font-medium">Status</th>
                  <th className="px-3 py-3 font-medium">Uploaded</th>
                  <th className="px-5 py-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {filteredDocs.map((doc) => (
                  <tr
                    key={doc.id}
                    className="transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/40"
                  >
                    <td className="px-5 py-3.5">
                      <button
                        type="button"
                        onClick={() => onInspectDocument(doc.id)}
                        className="max-w-[260px] truncate text-left font-medium text-slate-900 hover:text-indigo-600 dark:text-slate-100 dark:hover:text-indigo-400"
                      >
                        {doc.filename}
                      </button>
                      <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        {formatBytes(doc.fileSize)}
                        {doc.processingError ? ` · ${doc.processingError}` : ''}
                      </p>
                    </td>
                    <td className="px-3 py-3.5 text-xs text-slate-600 dark:text-slate-400">
                      {kbNameMap.get(doc.knowledgeBaseId) || 'Unknown'}
                    </td>
                    <td className="px-3 py-3.5 font-mono text-xs text-slate-600 dark:text-slate-400">
                      {formatDocType(doc.mimeType, doc.filename)}
                    </td>
                    <td className="px-3 py-3.5 text-right font-mono text-xs tabular-nums text-slate-700 dark:text-slate-300">
                      {doc.pageCount}
                    </td>
                    <td className="px-3 py-3.5 text-right font-mono text-xs tabular-nums text-slate-700 dark:text-slate-300">
                      {doc.processingStatus === 'embedding' && doc.totalChunksToEmbed
                        ? `${doc.embeddedChunkCount ?? 0}/${doc.totalChunksToEmbed}`
                        : doc.chunkCount}
                    </td>
                    <td className="px-3 py-3.5">
                      <StatusLabel
                        status={doc.processingStatus}
                        embedded={doc.embeddedChunkCount}
                        total={doc.totalChunksToEmbed}
                      />
                    </td>
                    <td className="px-3 py-3.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      {new Date(doc.createdAt).toLocaleDateString()}
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onInspectDocument(doc.id)}
                          className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
                          title="Inspect document"
                          aria-label={`Inspect ${doc.filename}`}
                        >
                          <Eye className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          disabled={
                            reprocessingId === doc.id ||
                            doc.processingStatus === 'embedding'
                          }
                          onClick={() => handleReprocess(doc.id)}
                          className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-indigo-600 disabled:opacity-40 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-indigo-400"
                          title="Reprocess / Re-index document"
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
                          className="rounded-md p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600 dark:text-slate-400 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                          title="Delete document"
                          aria-label={`Delete ${doc.filename}`}
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
