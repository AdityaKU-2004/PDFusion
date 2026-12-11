import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Loader2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { Button } from '@/src/components/ui/Button';
import { usePDFRendering } from '@/src/hooks/usePDFRendering';
import type { OrganizedPageItem } from '@/src/types';

interface OrganizePreviewModalProps {
  open: boolean;
  initialIndex: number;
  pages: OrganizedPageItem[];
  pdfDoc: PDFDocumentProxy | null;
  onClose: () => void;
  onExport: () => void;
}

export const OrganizePreviewModal: React.FC<OrganizePreviewModalProps> = ({
  open,
  initialIndex,
  pages,
  pdfDoc,
  onClose,
  onExport,
}) => {
  const [cursor, setCursor] = useState(initialIndex);
  const [scale, setScale] = useState(1.0);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (open) {
      setCursor(Math.max(0, Math.min(pages.length - 1, initialIndex)));
    }
  }, [initialIndex, open, pages.length]);

  const clampedCursor = Math.max(0, Math.min(pages.length - 1, cursor));
  const currentPage = pages[clampedCursor] ?? null;

  const { rendering, renderError, pageDimensions } = usePDFRendering(
    open ? pdfDoc : null,
    currentPage?.originalPageNumber ?? 1,
    scale,
    canvasRef,
    currentPage?.rotationDelta ?? 0
  );

  if (!open || !currentPage) return null;

  const netRotation = (currentPage.baseRotation + currentPage.rotationDelta) % 360;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="organize-preview-title"
      className="fixed inset-0 z-50 flex flex-col bg-black/70 p-4 backdrop-blur-[2px]"
    >
      <div className="mx-auto flex h-full w-full max-w-5xl flex-col overflow-hidden rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-main)] shadow-[var(--shadow-elevated)]">
        {/* Header Bar */}
        <div className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-[var(--border-subtle)] bg-[var(--bg-card)] px-4">
          <div className="min-w-0">
            <h2
              id="organize-preview-title"
              className="truncate text-sm font-semibold text-[var(--text-primary)]"
            >
              Output Preview · Output Page #{clampedCursor + 1} of{' '}
              {pages.length}
            </h2>
            <p className="text-[11px] text-[var(--text-muted)] tabular-nums">
              Original p. {currentPage.originalPageNumber} · Effective Rotation{' '}
              {netRotation}°
              {pageDimensions
                ? ` · ${Math.round(pageDimensions.width)} × ${Math.round(
                    pageDimensions.height
                  )} pt`
                : ''}
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              disabled={clampedCursor <= 0}
              onClick={() => setCursor((c) => Math.max(0, c - 1))}
              aria-label="Previous page"
              className="flex h-8 w-8 items-center justify-center rounded text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] disabled:opacity-40"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="font-mono-tabular w-16 text-center text-xs text-[var(--text-primary)]">
              {clampedCursor + 1} / {pages.length}
            </span>
            <button
              type="button"
              disabled={clampedCursor >= pages.length - 1}
              onClick={() =>
                setCursor((c) => Math.min(pages.length - 1, c + 1))
              }
              aria-label="Next page"
              className="flex h-8 w-8 items-center justify-center rounded text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] disabled:opacity-40"
            >
              <ChevronRight className="h-4 w-4" />
            </button>

            <div className="mx-1 h-4 w-px bg-[var(--border-subtle)]" />

            <button
              type="button"
              disabled={scale <= 0.4}
              onClick={() =>
                setScale((s) => Math.max(0.4, Number((s - 0.15).toFixed(2))))
              }
              aria-label="Zoom out"
              className="flex h-8 w-8 items-center justify-center rounded text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] disabled:opacity-40"
            >
              <ZoomOut className="h-4 w-4" />
            </button>
            <span className="font-mono-tabular w-11 text-center text-xs text-[var(--text-primary)]">
              {Math.round(scale * 100)}%
            </span>
            <button
              type="button"
              disabled={scale >= 2.2}
              onClick={() =>
                setScale((s) => Math.min(2.2, Number((s + 0.15).toFixed(2))))
              }
              aria-label="Zoom in"
              className="flex h-8 w-8 items-center justify-center rounded text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] disabled:opacity-40"
            >
              <ZoomIn className="h-4 w-4" />
            </button>

            <Button
              variant="primary"
              size="sm"
              className="ml-2"
              leftIcon={<Download className="h-3.5 w-3.5" />}
              onClick={() => {
                onClose();
                onExport();
              }}
            >
              Export
            </Button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close preview"
              className="ml-1 rounded p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Canvas Viewport */}
        <div className="flex flex-1 items-start justify-center overflow-auto p-6">
          {renderError ? (
            <p className="py-12 text-xs text-[var(--danger-fg)]">{renderError}</p>
          ) : !pdfDoc ? (
            <div className="flex items-center gap-2 py-12 text-xs text-[var(--text-secondary)]">
              <Loader2 className="h-4 w-4 animate-spin text-[var(--accent-primary)]" />
              <span>Preparing rotated PDF preview...</span>
            </div>
          ) : (
            <div className="relative inline-block rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-white shadow-[var(--shadow-elevated)]">
              <canvas ref={canvasRef} className="block" />
              {rendering ? (
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-white/40">
                  <Loader2 className="h-5 w-5 animate-spin text-[var(--accent-primary)]" />
                </div>
              ) : null}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
