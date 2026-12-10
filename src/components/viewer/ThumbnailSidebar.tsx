import React, { useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { renderPageThumbnailToCanvas } from '@/src/services/pdf/thumbnailService';

interface ThumbnailItemProps {
  pdfDoc: PDFDocumentProxy;
  pageNumber: number;
  isActive: boolean;
  scrollRoot: HTMLDivElement | null;
  onSelect: (pageNumber: number) => void;
}

const ThumbnailItem: React.FC<ThumbnailItemProps> = ({
  pdfDoc,
  pageNumber,
  isActive,
  scrollRoot,
  onSelect,
}) => {
  const itemRef = useRef<HTMLButtonElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [inView, setInView] = useState(false);
  const [rendered, setRendered] = useState(false);

  useEffect(() => {
    const el = itemRef.current;
    if (!el) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setInView(true);
          observer.disconnect();
        }
      },
      {
        root: scrollRoot,
        rootMargin: '220px 0px',
      }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [scrollRoot]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!inView || rendered || !canvas) return;

    const controller = new AbortController();
    renderPageThumbnailToCanvas(pdfDoc, pageNumber, canvas, 152, controller.signal)
      .then(() => {
        if (!controller.signal.aborted) {
          setRendered(true);
        }
      })
      .catch(() => {
        // Silently skip failed thumbnail render
      });

    return () => {
      controller.abort();
    };
  }, [inView, rendered, pdfDoc, pageNumber]);

  useEffect(() => {
    if (isActive && itemRef.current) {
      itemRef.current.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }, [isActive]);

  return (
    <button
      ref={itemRef}
      type="button"
      onClick={() => onSelect(pageNumber)}
      aria-current={isActive ? 'page' : undefined}
      className={`group flex w-full flex-col items-center gap-1.5 rounded-[var(--radius-md)] p-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] ${
        isActive
          ? 'bg-[var(--accent-soft)]'
          : 'hover:bg-[var(--bg-elevated)]'
      }`}
    >
      <div
        className={`relative flex min-h-[180px] w-[152px] items-center justify-center overflow-hidden rounded-[var(--radius-sm)] border bg-white shadow-xs transition-shadow ${
          isActive
            ? 'border-[var(--accent-primary)] ring-2 ring-[var(--accent-primary)]/40'
            : 'border-[var(--border-subtle)] group-hover:border-[var(--border-strong)]'
        }`}
      >
        <canvas ref={canvasRef} className="block max-w-full" />
        {!rendered ? (
          <span className="font-mono-tabular absolute text-[11px] text-slate-400">
            {pageNumber}
          </span>
        ) : null}
      </div>
      <span
        className={`font-mono-tabular text-xs ${
          isActive
            ? 'font-semibold text-[var(--accent-primary)]'
            : 'text-[var(--text-secondary)]'
        }`}
      >
        {pageNumber}
      </span>
    </button>
  );
};

interface ThumbnailSidebarProps {
  pdfDoc: PDFDocumentProxy | null;
  totalPages: number;
  currentPage: number;
  open: boolean;
  onSelectPage: (page: number) => void;
}

export const ThumbnailSidebar: React.FC<ThumbnailSidebarProps> = ({
  pdfDoc,
  totalPages,
  currentPage,
  open,
  onSelectPage,
}) => {
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const [scrollRoot, setScrollRoot] = useState<HTMLDivElement | null>(null);

  useEffect(() => {
    setScrollRoot(scrollContainerRef.current);
  }, [open]);

  if (!open) return null;

  const pages = Array.from({ length: totalPages }, (_, idx) => idx + 1);

  return (
    <aside
      aria-label="Page thumbnails"
      className="flex w-[212px] shrink-0 flex-col border-r border-[var(--border-subtle)] bg-[var(--bg-secondary)]"
    >
      <div className="flex h-9 shrink-0 items-center justify-between border-b border-[var(--border-subtle)] px-3 text-xs">
        <span className="font-medium text-[var(--text-secondary)]">Pages</span>
        <span className="font-mono-tabular text-[var(--text-muted)]">
          {totalPages}
        </span>
      </div>

      <div
        ref={scrollContainerRef}
        className="flex-1 space-y-1 overflow-y-auto p-2.5"
      >
        {pdfDoc ? (
          pages.map((pageNum) => (
            <ThumbnailItem
              key={`${pdfDoc.fingerprints[0] ?? 'doc'}-${pageNum}`}
              pdfDoc={pdfDoc}
              pageNumber={pageNum}
              isActive={pageNum === currentPage}
              scrollRoot={scrollRoot}
              onSelect={onSelectPage}
            />
          ))
        ) : (
          <div className="py-8 text-center text-xs text-[var(--text-muted)]">
            Loading pages...
          </div>
        )}
      </div>
    </aside>
  );
};
