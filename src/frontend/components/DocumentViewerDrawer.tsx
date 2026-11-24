import { FileText, Layers, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { Citation, DocumentChunk, DocumentRecord } from '../../shared/types.ts';
import { api } from '../services/api.ts';
import { StatusLabel, formatBytes, formatDocType } from './StatusLabel.tsx';

interface DocumentViewerDrawerProps {
  documentId: string | null;
  highlightCitation?: Citation | null;
  onClose: () => void;
}

export function DocumentViewerDrawer({
  documentId,
  highlightCitation,
  onClose,
}: DocumentViewerDrawerProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [doc, setDoc] = useState<DocumentRecord | null>(null);
  const [chunks, setChunks] = useState<Array<Omit<DocumentChunk, 'embedding'>>>([]);
  const [activeTab, setActiveTab] = useState<'text' | 'chunks' | 'pdf'>('text');

  useEffect(() => {
    if (!documentId) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    setActiveTab('text');

    api.documents
      .get(documentId)
      .then((res) => {
        if (cancelled) return;
        setDoc(res.document);
        setChunks(res.chunks);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'Failed to load document.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [documentId]);

  if (!documentId) return null;

  const isPdf = doc ? formatDocType(doc.mimeType, doc.filename) === 'PDF' : false;
  const targetPage = highlightCitation?.pageNumber ?? 1;

  const renderHighlightedText = (text: string) => {
    const excerpt = highlightCitation?.excerpt?.replace(/\.\.\.$/, '').trim();
    if (!excerpt || excerpt.length < 18) {
      return <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-700 dark:text-slate-300">{text}</p>;
    }

    const probe = excerpt.slice(0, Math.min(80, excerpt.length));
    const idx = text.toLowerCase().indexOf(probe.toLowerCase());
    if (idx === -1) {
      return <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-700 dark:text-slate-300">{text}</p>;
    }

    const matchEnd = Math.min(text.length, idx + excerpt.length);
    return (
      <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-700 dark:text-slate-300">
        {text.slice(0, idx)}
        <mark className="rounded bg-blue-100 px-1 py-0.5 text-slate-900 dark:bg-blue-500/25 dark:text-blue-100">
          {text.slice(idx, matchEnd)}
        </mark>
        {text.slice(matchEnd)}
      </p>
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-label="Document Inspector"
    >
      <div className="flex h-full w-full max-w-3xl flex-col border-l border-slate-200 bg-white dark:border-white/[0.08] dark:bg-[#111318]">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-6 py-4 dark:border-white/[0.07]">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span>Document Inspector</span>
              {doc && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{formatDocType(doc.mimeType, doc.filename)}</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">{doc.pageCount} pages</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">{doc.chunkCount} chunks</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">{formatBytes(doc.fileSize)}</span>
                </>
              )}
            </div>
            <h2 className="mt-1 truncate text-lg font-semibold text-slate-900 dark:text-slate-100">
              {doc?.filename || 'Loading document...'}
            </h2>
            {doc && (
              <div className="mt-1.5 flex flex-wrap items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
                <StatusLabel status={doc.processingStatus} />
                {doc.embeddingModel && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono">
                      {doc.embeddingModel} ({doc.embeddingDimensions ?? 0}d)
                    </span>
                  </>
                )}
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-2 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/[0.06] dark:hover:text-slate-100"
            aria-label="Close document inspector"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Cited Passage Banner */}
        {highlightCitation && (
          <div className="border-b border-slate-200 bg-blue-50/70 px-6 py-3.5 dark:border-white/[0.07] dark:bg-blue-500/10">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-medium text-blue-700 dark:text-blue-300">
              <span>
                Cited Passage · Chunk #{highlightCitation.chunkIndex + 1}
                {highlightCitation.pageNumber ? ` · Page ${highlightCitation.pageNumber}` : ''}
              </span>
              <span className="font-mono tabular-nums">
                Relevance {(highlightCitation.similarityScore * 100).toFixed(1)}%
              </span>
            </div>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-800 dark:text-slate-200">
              {highlightCitation.excerpt}
            </p>
          </div>
        )}

        {/* Segmented Tabs */}
        <div className="flex items-center gap-2 border-b border-slate-200 px-6 py-2.5 dark:border-white/[0.07]">
          <button
            type="button"
            onClick={() => setActiveTab('text')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
              activeTab === 'text'
                ? 'bg-slate-900 text-white dark:bg-blue-600'
                : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-white/[0.06]'
            }`}
          >
            <FileText className="h-3.5 w-3.5" />
            Extracted Text
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('chunks')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
              activeTab === 'chunks'
                ? 'bg-slate-900 text-white dark:bg-blue-600'
                : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-white/[0.06]'
            }`}
          >
            <Layers className="h-3.5 w-3.5" />
            Indexed Chunks ({chunks.length})
          </button>
          {isPdf && (
            <button
              type="button"
              onClick={() => setActiveTab('pdf')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                activeTab === 'pdf'
                  ? 'bg-slate-900 text-white dark:bg-blue-600'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-white/[0.06]'
              }`}
            >
              Original PDF {targetPage ? `(Page ${targetPage})` : ''}
            </button>
          )}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6">
          {loading && (
            <div className="space-y-3">
              <div className="h-4 w-2/3 animate-pulse rounded bg-slate-200 dark:bg-white/[0.08]" />
              <div className="h-24 w-full animate-pulse rounded bg-slate-100 dark:bg-white/[0.05]" />
              <div className="h-24 w-full animate-pulse rounded bg-slate-100 dark:bg-white/[0.05]" />
            </div>
          )}

          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-950/30 dark:text-red-300">
              {error}
            </div>
          )}

          {!loading && !error && doc && activeTab === 'text' && (
            <div className="space-y-6">
              {doc.extractedPages.length === 0 ? (
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  No extracted text available for this document.
                </p>
              ) : (
                doc.extractedPages.map((page) => (
                  <section
                    key={page.pageNumber}
                    className="border-b border-slate-200 pb-6 last:border-b-0 dark:border-white/[0.07]"
                  >
                    <div className="mb-2 flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
                      <span className="tabular-nums">Page {page.pageNumber}</span>
                      <span className="font-mono tabular-nums">
                        {page.text.length} chars
                      </span>
                    </div>
                    {renderHighlightedText(page.text)}
                  </section>
                ))
              )}
            </div>
          )}

          {!loading && !error && doc && activeTab === 'chunks' && (
            <div className="space-y-3">
              {chunks.map((chunk) => {
                const isCited = highlightCitation?.chunkId === chunk.id;
                return (
                  <div
                    key={chunk.id}
                    className={`rounded-xl border p-4 ${
                      isCited
                        ? 'border-blue-500 bg-blue-50/50 dark:border-blue-500/60 dark:bg-blue-500/10'
                        : 'border-slate-200 bg-slate-50/60 dark:border-white/[0.07] dark:bg-[#161922]'
                    }`}
                  >
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-mono font-medium text-slate-700 dark:text-slate-300">
                        Chunk #{chunk.chunkIndex + 1}
                        {isCited ? ' · Cited Source' : ''}
                      </span>
                      <span className="font-mono tabular-nums">
                        {chunk.pageNumber ? `Page ${chunk.pageNumber} · ` : ''}
                        {chunk.tokenCount} tokens · [{chunk.startOffset}–{chunk.endOffset}]
                      </span>
                    </div>
                    <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                      {chunk.content}
                    </p>
                  </div>
                );
              })}
            </div>
          )}

          {!loading && !error && doc && activeTab === 'pdf' && isPdf && (
            <div className="h-full min-h-[560px] overflow-hidden rounded-xl border border-slate-200 dark:border-white/[0.08]">
              <iframe
                title={doc.filename}
                src={api.documents.getFileUrl(doc.id, targetPage)}
                className="h-full min-h-[560px] w-full bg-white"
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
