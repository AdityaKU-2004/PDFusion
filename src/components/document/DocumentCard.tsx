import React from 'react';
import {
  AlertTriangle,
  Copy,
  ExternalLink,
  FileSearch,
  FileText,
  MoreHorizontal,
  Star,
  Trash2,
} from 'lucide-react';
import type { PdfDocumentRecord } from '@/src/types';
import { formatFileSize, formatShortDate } from '@/src/utils/format';

interface DocumentCardProps {
  doc: PdfDocumentRecord;
  menuOpen: boolean;
  onToggleMenu: () => void;
  onOpen: (doc: PdfDocumentRecord) => void;
  onRelink: (doc: PdfDocumentRecord) => void;
  onToggleStar: (id: string) => void;
  onCopyPath: (doc: PdfDocumentRecord) => void;
  onRequestDelete: (doc: PdfDocumentRecord) => void;
  menuRef?: React.RefObject<HTMLDivElement | null>;
}

export const DocumentCard: React.FC<DocumentCardProps> = ({
  doc,
  menuOpen,
  onToggleMenu,
  onOpen,
  onRelink,
  onToggleStar,
  onCopyPath,
  onRequestDelete,
  menuRef,
}) => {
  const isUnavailable =
    doc.validationStatus === 'missing' || doc.loadingStatus === 'unavailable';

  return (
    <div className="flex items-center justify-between gap-4 px-4 py-3.5 transition-colors hover:bg-[var(--bg-elevated)]/60">
      {/* Thumbnail / Icon + Document Info */}
      <button
        type="button"
        onClick={() => (isUnavailable ? onRelink(doc) : onOpen(doc))}
        className="flex min-w-0 flex-1 items-center gap-3.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] rounded-[var(--radius-sm)]"
      >
        {doc.thumbnailDataUrl ? (
          <img
            src={doc.thumbnailDataUrl}
            alt=""
            className="h-11 w-9 shrink-0 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-white object-cover shadow-xs"
          />
        ) : (
          <div className="flex h-11 w-9 shrink-0 items-center justify-center rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--accent-soft)] text-[var(--accent-primary)]">
            <FileText className="h-4 w-4" />
          </div>
        )}

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="truncate text-sm font-medium text-[var(--text-primary)]">
              {doc.name}
            </span>
            {doc.starred ? (
              <Star
                aria-label="Starred document"
                className="h-3.5 w-3.5 shrink-0 fill-amber-400 text-amber-400"
              />
            ) : null}
            {isUnavailable ? (
              <span className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-[var(--warning-fg)]">
                <AlertTriangle className="h-3.5 w-3.5" />
                <span>File unavailable</span>
              </span>
            ) : null}
          </div>

          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[var(--text-muted)] tabular-nums">
            <span>{doc.fileType}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-tabular">
              {formatFileSize(doc.sizeBytes)}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {doc.pageCount > 0 ? `${doc.pageCount} pages` : 'Pages pending'}
            </span>
            <span aria-hidden="true">·</span>
            <span>Opened {formatShortDate(doc.lastAccessedDate)}</span>
          </div>
        </div>
      </button>

      {/* Primary Action + More Options */}
      <div className="flex shrink-0 items-center gap-1.5">
        {isUnavailable ? (
          <button
            type="button"
            onClick={() => onRelink(doc)}
            className="inline-flex h-8 items-center gap-1.5 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)] whitespace-nowrap"
          >
            <FileSearch className="h-3.5 w-3.5 text-[var(--warning-fg)]" />
            <span>Locate</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => onOpen(doc)}
            className="hidden h-8 items-center gap-1.5 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--accent-primary)]/50 hover:text-[var(--accent-primary)] sm:inline-flex whitespace-nowrap"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            <span>Open</span>
          </button>
        )}

        <div className="relative" ref={menuOpen ? menuRef : undefined}>
          <button
            type="button"
            onClick={onToggleMenu}
            aria-label={`More options for ${doc.name}`}
            aria-expanded={menuOpen}
            className="flex h-8 w-8 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]"
          >
            <MoreHorizontal className="h-4 w-4" />
          </button>

          {menuOpen ? (
            <div className="absolute right-0 z-30 mt-1 w-48 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-card)] py-1.5 shadow-[var(--shadow-elevated)]">
              <button
                type="button"
                onClick={() => (isUnavailable ? onRelink(doc) : onOpen(doc))}
                className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
              >
                {isUnavailable ? (
                  <>
                    <FileSearch className="h-3.5 w-3.5 text-[var(--warning-fg)]" />
                    <span>Locate file</span>
                  </>
                ) : (
                  <>
                    <ExternalLink className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                    <span>Open in Viewer</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => onToggleStar(doc.id)}
                className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
              >
                <Star className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                <span>{doc.starred ? 'Remove star' : 'Star document'}</span>
              </button>
              <button
                type="button"
                onClick={() => onCopyPath(doc)}
                className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
              >
                <Copy className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                <span>Copy file path</span>
              </button>
              <div className="my-1 border-t border-[var(--border-subtle)]" />
              <button
                type="button"
                onClick={() => onRequestDelete(doc)}
                className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-xs text-[var(--danger-fg)] hover:bg-[var(--bg-elevated)]"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Remove from recent</span>
              </button>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
};
