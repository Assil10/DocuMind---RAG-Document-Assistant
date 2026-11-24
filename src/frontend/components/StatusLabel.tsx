import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Cpu,
  FileSearch,
  Scissors,
} from 'lucide-react';
import type { ProcessingStatus, RagConfidence } from '../../shared/types.ts';

export function StatusLabel({
  status,
  embedded,
  total,
}: {
  status: ProcessingStatus;
  embedded?: number;
  total?: number;
}) {
  switch (status) {
    case 'indexed':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
          Indexed
        </span>
      );
    case 'failed':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-red-700 dark:text-red-400">
          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
          Failed
        </span>
      );
    case 'embedding':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium tabular-nums text-indigo-700 dark:text-indigo-400">
          <Cpu className="h-3.5 w-3.5 shrink-0" />
          {total && total > 0 ? `Embedding (${embedded ?? 0}/${total})` : 'Embedding'}
        </span>
      );
    case 'chunking':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-amber-400">
          <Scissors className="h-3.5 w-3.5 shrink-0" />
          Chunking
        </span>
      );
    case 'extracting':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-amber-400">
          <FileSearch className="h-3.5 w-3.5 shrink-0" />
          Extracting
        </span>
      );
    case 'uploaded':
    default:
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400">
          <Clock className="h-3.5 w-3.5 shrink-0" />
          Uploaded
        </span>
      );
  }
}

export function ConfidenceLabel({
  confidence,
  insufficient,
}: {
  confidence?: RagConfidence;
  insufficient?: boolean;
}) {
  if (insufficient || confidence === 'insufficient') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-amber-400">
        <AlertCircle className="h-3.5 w-3.5 shrink-0" />
        Insufficient evidence
      </span>
    );
  }
  if (confidence === 'high') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
        High confidence
      </span>
    );
  }
  if (confidence === 'medium') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-700 dark:text-indigo-400">
        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
        Medium confidence
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400">
      <AlertCircle className="h-3.5 w-3.5 shrink-0" />
      Low confidence
    </span>
  );
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatDocType(mimeType: string, filename: string): string {
  const lower = filename.toLowerCase();
  if (mimeType === 'application/pdf' || lower.endsWith('.pdf')) return 'PDF';
  if (mimeType.includes('wordprocessingml') || lower.endsWith('.docx')) return 'DOCX';
  if (mimeType.includes('markdown') || lower.endsWith('.md')) return 'MD';
  return 'TXT';
}
