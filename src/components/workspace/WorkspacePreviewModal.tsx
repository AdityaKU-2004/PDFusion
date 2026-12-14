import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Loader2,
  Maximize2,
  RotateCw,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { Button } from '@/src/components/ui/Button';
import { usePDFRendering } from '@/src/hooks/usePDFRendering';
import { getActivePdfProxy } from '@/src/services/pdf/pdfLoader';
import type { WorkspacePageReference } from '@/src/types';
import {
  clampOneBasedPage,
  formatWorkspaceDimensions,
  normalizeWorkspaceRotation,
} from '@/src/utils/workspaceIndexing';

interface WorkspacePreviewModalProps {
  open: boolean;
  initialOneBasedPage: number;
  pages: WorkspacePageReference[];
  documentName: string;
  onClose: () => void;
  onRotatePage: (pageId: string, delta: 90 | -90 | 180) => void;
  onExportCurrentDocument: () => void;
}

export const WorkspacePreviewModal: React.FC<WorkspacePreviewModalProps> = ({
  open,
  initialOneBasedPage,
  pages,
  documentName,
  onClose,
  onRotatePage,
  onExportCurrentDocument,
}) => {
  const [pageNumber, setPageNumber] = useState(initialOneBasedPage);
  const [jumpInput, setJumpInput] = useState(String(initialOneBasedPage));
  const [zoomMode, setZoomMode] = useState<'fit-page' | 'fit-width' | 'custom'>(
    'fit-page'
  );
  const [customScale, setCustomScale] = useState(1.1);
  const [containerSize, setContainerSize] = useState({
    width: 820,
    height: 620,
  });

  const viewportRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (open) {
      const clamped = clampOneBasedPage(initialOneBasedPage, pages.length);
      setPageNumber(clamped);
      setJumpInput(String(clamped));
    }
  }, [initialOneBasedPage, open, pages.length]);

  useEffect(() => {
    setJumpInput(String(pageNumber));
  }, [pageNumber]);

  useEffect(() => {
    const el = viewportRef.current;
    if (!open || !el) return;
    const update = () => {
      setContainerSize({
        width: Math.max(200, el.clientWidth - 48),
        height: Math.max(200, el.clientHeight - 48),
      });
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [open]);

  const clampedPage = clampOneBasedPage(pageNumber, pages.length);
  const currentPage = pages[clampedPage - 1] ?? null;
  const pdfProxy = currentPage
    ? (getActivePdfProxy(currentPage.sourceDocumentId) ?? null)
    : null;

  const effectiveRotation = currentPage
    ? normalizeWorkspaceRotation(
        currentPage.baseRotation + currentPage.rotationDelta
      )
    : 0;

  const resolvedScale = useMemo(() => {
    if (!currentPage || zoomMode === 'custom') return customScale;
    const dims = formatWorkspaceDimensions(
      currentPage.widthPt,
      currentPage.heightPt,
      effectiveRotation
    );
    const wScale = containerSize.width / Math.max(1, dims.widthPt);
    if (zoomMode === 'fit-width') {
      return Math.min(2.6, Math.max(0.35, Number(wScale.toFixed(2))));
    }
    const hScale = containerSize.height / Math.max(1, dims.heightPt);
    return Math.min(
      2.6,
      Math.max(0.35, Number(Math.min(wScale, hScale).toFixed(2)))
    );
  }, [containerSize.height, containerSize.width, currentPage, customScale, effectiveRotation, zoomMode]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setPageNumber((p) => Math.max(1, p - 1));
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setPageNumber((p) => Math.min(pages.length, p + 1));
      } else if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        setZoomMode('custom');
        setCustomScale(Math.min(2.6, Number((resolvedScale + 0.15).toFixed(2))));
      } else if (e.key === '-') {
        e.preventDefault();
        setZoomMode('custom');
        setCustomScale(Math.max(0.35, Number((resolvedScale - 0.15).toFixed(2))));
      } else if (e.key.toLowerCase() === 'r' && currentPage) {
        e.preventDefault();
        onRotatePage(currentPage.id, 90);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [currentPage, onClose, onRotatePage, open, pages.length, resolvedScale]);

  const { rendering, renderError, pageDimensions } = usePDFRendering(
    open ? pdfProxy : null,
    currentPage?.sourcePageNumber ?? 1,
    resolvedScale,
    canvasRef,
    currentPage?.rotationDelta ?? 0
  );

  if (!open || !currentPage) return null;

  const handleJumpSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = Number.parseInt(jumpInput, 10);
    if (!Number.isNaN(parsed)) {
      setPageNumber(clampOneBasedPage(parsed, pages.length));
    } else {
      setJumpInput(String(clampedPage));
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="workspace-preview-title"
      className="fixed inset-0 z-50 flex flex-col bg-black/70 p-3 backdrop-blur-[2px] sm:p-5"
    >
      <div className="mx-auto flex h-full w-full max-w-6xl flex-col overflow-hidden rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-main)] shadow-[var(--shadow-elevated)]">
        {/* Header Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] bg-[var(--bg-card)] px-4 py-2.5">
          <div className="min-w-0">
            <h2
              id="workspace-preview-title"
              className="truncate text-sm font-semibold text-[var(--text-primary)]"
            >
              {documentName} · Page {clampedPage} of {pages.length}
            </h2>
            <p className="font-mono-tabular text-[11px] text-[var(--text-muted)]">
              {currentPage.sourceFileName} (src p. {currentPage.sourcePageNumber}) ·{' '}
              {effectiveRotation}°
              {pageDimensions
                ? ` · ${Math.round(pageDimensions.width)} × ${Math.round(pageDimensions.height)} pt`
                : ''}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              disabled={clampedPage <= 1}
              onClick={() => setPageNumber((p) => Math.max(1, p - 1))}
              aria-label="Previous page"
              className="flex h-8 w-8 items-center justify-center rounded text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] disabled:opacity-40"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>

            <form onSubmit={handleJumpSubmit} className="flex items-center gap-1">
              <input
                type="text"
                inputMode="numeric"
                value={jumpInput}
                onChange={(e) => setJumpInput(e.target.value)}
                aria-label="Jump to page number"
                className="font-mono-tabular h-7 w-12 rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-1.5 text-center text-xs text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
              />
              <span className="font-mono-tabular text-xs text-[var(--text-muted)]">
                / {pages.length}
              </span>
            </form>

            <button
              type="button"
              disabled={clampedPage >= pages.length}
              onClick={() => setPageNumber((p) => Math.min(pages.length, p + 1))}
              aria-label="Next page"
              className="flex h-8 w-8 items-center justify-center rounded text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] disabled:opacity-40"
            >
              <ChevronRight className="h-4 w-4" />
            </button>

            <div className="mx-1 h-4 w-px bg-[var(--border-subtle)]" />

            <button
              type="button"
              onClick={() => {
                setZoomMode('custom');
                setCustomScale(
                  Math.max(0.35, Number((resolvedScale - 0.15).toFixed(2)))
                );
              }}
              aria-label="Zoom out"
              className="flex h-8 w-8 items-center justify-center rounded text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]"
            >
              <ZoomOut className="h-4 w-4" />
            </button>

            <span className="font-mono-tabular w-12 text-center text-xs text-[var(--text-primary)]">
              {Math.round(resolvedScale * 100)}%
            </span>

            <button
              type="button"
              onClick={() => {
                setZoomMode('custom');
                setCustomScale(
                  Math.min(2.6, Number((resolvedScale + 0.15).toFixed(2)))
                );
              }}
              aria-label="Zoom in"
              className="flex h-8 w-8 items-center justify-center rounded text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]"
            >
              <ZoomIn className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() => setZoomMode('fit-page')}
              className={`h-7 rounded px-2 text-xs font-medium ${
                zoomMode === 'fit-page'
                  ? 'bg-[var(--accent-soft)] text-[var(--accent-primary)]'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]'
              }`}
            >
              Fit Page
            </button>

            <button
              type="button"
              onClick={() => setZoomMode('fit-width')}
              className={`inline-flex h-7 items-center gap-1 rounded px-2 text-xs font-medium ${
                zoomMode === 'fit-width'
                  ? 'bg-[var(--accent-soft)] text-[var(--accent-primary)]'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]'
              }`}
            >
              <Maximize2 className="h-3 w-3" />
              <span>Fit Width</span>
            </button>

            <button
              type="button"
              onClick={() => onRotatePage(currentPage.id, 90)}
              title="Rotate page 90° CW (R)"
              className="inline-flex h-8 items-center gap-1 rounded px-2 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
            >
              <RotateCw className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Rotate</span>
            </button>

            <Button
              variant="primary"
              size="sm"
              leftIcon={<Download className="h-3.5 w-3.5" />}
              onClick={onExportCurrentDocument}
            >
              Export PDF
            </Button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close preview"
              className="flex h-8 w-8 items-center justify-center rounded text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Rendered Canvas Area */}
        <div
          ref={viewportRef}
          className="flex flex-1 items-center justify-center overflow-auto p-6"
        >
          {!pdfProxy ? (
            <p className="text-xs text-[var(--text-muted)]">
              Unlock or reload the source PDF to preview this page.
            </p>
          ) : renderError ? (
            <p className="text-xs text-[var(--danger-fg)]">{renderError}</p>
          ) : (
            <div className="relative rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-white shadow-[var(--shadow-elevated)]">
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
