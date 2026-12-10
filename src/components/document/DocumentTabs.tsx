import React from 'react';
import { FileText, Plus, X } from 'lucide-react';
import { closePdfDocument } from '@/src/services/pdf/pdfLoader';
import { useDocumentsStore, useViewerStore } from '@/src/stores';

interface DocumentTabsProps {
  onOpenFiles: () => void;
}

export const DocumentTabs: React.FC<DocumentTabsProps> = ({ onOpenFiles }) => {
  const openTabs = useViewerStore((s) => s.openTabs);
  const activeDocId = useViewerStore((s) => s.activeDocId);
  const setActiveTab = useViewerStore((s) => s.setActiveTab);
  const closeTab = useViewerStore((s) => s.closeTab);
  const documents = useDocumentsStore((s) => s.documents);

  const handleCloseTab = (
    e: React.MouseEvent<HTMLButtonElement>,
    docId: string
  ) => {
    e.stopPropagation();
    closeTab(docId);
    void closePdfDocument(docId);
  };

  return (
    <div className="flex h-11 shrink-0 items-center gap-1 overflow-x-auto border-b border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-3">
      <div
        role="tablist"
        aria-label="Open PDF documents"
        className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto"
      >
        {openTabs.map((tab) => {
          const doc = documents.find((d) => d.id === tab.docId);
          const isActive = tab.docId === activeDocId;
          const label = doc?.name ?? 'Untitled.pdf';
          const pageInfo =
            doc && doc.pageCount > 0
              ? `${tab.currentPage}/${doc.pageCount}`
              : null;

          return (
            <div
              key={tab.docId}
              role="tab"
              aria-selected={isActive}
              tabIndex={0}
              onClick={() => setActiveTab(tab.docId)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setActiveTab(tab.docId);
                }
              }}
              title={doc?.filePath ?? label}
              className={`group flex h-8 max-w-[240px] shrink-0 cursor-pointer items-center gap-2 rounded-[var(--radius-sm)] border px-2.5 text-xs transition-colors select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] ${
                isActive
                  ? 'border-[var(--accent-primary)]/45 bg-[var(--bg-card)] text-[var(--text-primary)] font-medium shadow-xs'
                  : 'border-transparent bg-transparent text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
              }`}
            >
              <FileText
                className={`h-3.5 w-3.5 shrink-0 ${
                  isActive
                    ? 'text-[var(--accent-primary)]'
                    : 'text-[var(--text-muted)]'
                }`}
              />
              <span className="truncate">{label}</span>
              {pageInfo ? (
                <span className="font-mono-tabular shrink-0 text-[11px] text-[var(--text-muted)]">
                  {pageInfo}
                </span>
              ) : null}
              <button
                type="button"
                onClick={(e) => handleCloseTab(e, tab.docId)}
                aria-label={`Close ${label}`}
                title={`Close ${label}`}
                className="ml-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          );
        })}
      </div>

      <button
        type="button"
        onClick={onOpenFiles}
        title="Open another PDF"
        className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] whitespace-nowrap"
      >
        <Plus className="h-3.5 w-3.5" />
        <span className="hidden sm:inline">Open PDF</span>
      </button>
    </div>
  );
};
