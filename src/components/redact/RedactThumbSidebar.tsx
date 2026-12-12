import React, { useEffect, useState } from 'react';
import { PanelLeftClose, PanelLeftOpen, ShieldAlert } from 'lucide-react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { renderPageThumbnailToCanvas } from '@/src/services/pdf/thumbnailService';
import type { RedactionRegion } from '@/src/types';

interface RedactThumbSidebarProps {
  pdfProxy: PDFDocumentProxy | null;
  documentId: string;
  pageCount: number;
  activePage: number;
  regions: RedactionRegion[];
  collapsed: boolean;
  onToggleCollapse: () => void;
  onSelectPage: (pageNumber: number) => void;
}

export const RedactThumbSidebar: React.FC<RedactThumbSidebarProps> = ({
  pdfProxy,
  documentId,
  pageCount,
  activePage,
  regions,
  collapsed,
  onToggleCollapse,
  onSelectPage,
}) => {
  const [thumbnails, setThumbnails] = useState<Record<number, string>>({});

  useEffect(() => {
    setThumbnails({});
  }, [documentId]);

  useEffect(() => {
    if (!pdfProxy || collapsed) return;
    const controller = new AbortController();

    const loadThumbs = async () => {
      // Prioritize pages around activePage first, then remaining pages
      const order: number[] = [activePage];
      for (let i = 1; i <= pageCount; i++) {
        if (i !== activePage) order.push(i);
      }

      for (const pageNum of order) {
        if (controller.signal.aborted) return;
        if (thumbnails[pageNum]) continue;
        try {
          const canvas = document.createElement('canvas');
          await renderPageThumbnailToCanvas(
            pdfProxy,
            pageNum,
            canvas,
            160,
            controller.signal
          );
          if (!controller.signal.aborted && canvas.width > 0) {
            const dataUrl = canvas.toDataURL('image/jpeg', 0.8);
            setThumbnails((prev) => ({
              ...prev,
              [pageNum]: dataUrl,
            }));
          }
          canvas.width = 0;
          canvas.height = 0;
        } catch {
          // Keep placeholder skeleton if thumbnail fails
        }
      }
    };

    void loadThumbs();
    return () => {
      controller.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pdfProxy, documentId, pageCount, collapsed]);

  const countByPage = new Map<number, number>();
  for (const r of regions) {
    countByPage.set(r.pageNumber, (countByPage.get(r.pageNumber) ?? 0) + 1);
  }

  if (collapsed) {
    return (
      <aside className="flex w-11 shrink-0 flex-col items-center border-r border-[var(--border-subtle)] bg-[var(--bg-secondary)] py-3">
        <button
          type="button"
          onClick={onToggleCollapse}
          title="Expand thumbnails sidebar"
          aria-label="Expand thumbnails sidebar"
          className="flex h-8 w-8 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
        >
          <PanelLeftOpen className="h-4 w-4" />
        </button>
        <div className="mt-4 flex flex-col items-center gap-1.5 text-[11px] font-mono-tabular text-[var(--text-muted)]">
          <span>{activePage}</span>
          <span>/</span>
          <span>{pageCount}</span>
        </div>
      </aside>
    );
  }

  return (
    <aside className="flex w-52 shrink-0 flex-col border-r border-[var(--border-subtle)] bg-[var(--bg-secondary)]">
      <div className="flex h-11 shrink-0 items-center justify-between border-b border-[var(--border-subtle)] px-3">
        <span className="text-xs font-semibold text-[var(--text-primary)]">
          Pages ({pageCount})
        </span>
        <button
          type="button"
          onClick={onToggleCollapse}
          title="Collapse thumbnails sidebar"
          aria-label="Collapse thumbnails sidebar"
          className="flex h-7 w-7 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
        >
          <PanelLeftClose className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="flex-1 space-y-2.5 overflow-y-auto p-3">
        {Array.from({ length: pageCount }, (_, i) => i + 1).map((pageNum) => {
          const isActive = pageNum === activePage;
          const count = countByPage.get(pageNum) ?? 0;
          const thumbUrl = thumbnails[pageNum];

          return (
            <button
              key={pageNum}
              type="button"
              onClick={() => onSelectPage(pageNum)}
              className={`group flex w-full flex-col items-center rounded-[var(--radius-md)] border p-2 text-left transition-colors ${
                isActive
                  ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-card)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-elevated)]'
              }`}
            >
              <div className="relative flex w-full items-center justify-center overflow-hidden rounded-[var(--radius-sm)] bg-white aspect-[3/4] border border-[var(--border-subtle)]">
                {thumbUrl ? (
                  <img
                    src={thumbUrl}
                    alt={`Page ${pageNum}`}
                    className="h-full w-full object-contain"
                  />
                ) : (
                  <div className="h-full w-full animate-pulse bg-[var(--bg-elevated)]" />
                )}

                {count > 0 ? (
                  <span
                    title={`${count} pending redaction${count === 1 ? '' : 's'} on page ${pageNum}`}
                    className="absolute right-1.5 top-1.5 inline-flex items-center gap-1 rounded-[var(--radius-sm)] bg-[#DC2626] px-1.5 py-0.5 text-[10px] font-semibold text-white tabular-nums shadow-sm"
                  >
                    <ShieldAlert className="h-2.5 w-2.5" />
                    <span>{count}</span>
                  </span>
                ) : null}
              </div>

              <div className="mt-1.5 flex w-full items-center justify-between px-0.5 text-[11px] tabular-nums">
                <span
                  className={
                    isActive
                      ? 'font-semibold text-[var(--accent-primary)]'
                      : 'text-[var(--text-secondary)]'
                  }
                >
                  Page {pageNum}
                </span>
                {count > 0 ? (
                  <span className="font-mono-tabular text-[10px] font-medium text-[#DC2626] dark:text-[#F87171]">
                    {count} marked
                  </span>
                ) : null}
              </div>
            </button>
          );
        })}
      </div>
    </aside>
  );
};
