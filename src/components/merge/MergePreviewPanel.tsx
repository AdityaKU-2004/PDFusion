import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  Download,
  Loader2,
  Trash2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { Button } from '@/src/components/ui/Button';
import { usePDFRendering } from '@/src/hooks/usePDFRendering';
import type { MergePageReference } from '@/src/types';
import { MergePageThumbnail } from './MergePageThumbnail';

interface MergePreviewPanelProps {
  pages: MergePageReference[];
  proxyMap: Record<string, PDFDocumentProxy>;
  onBackToEdit: () => void;
  onMovePage: (fromPageId: string, toPageId: string) => void;
  onRemovePage: (pageId: string) => void;
  onOpenExport: () => void;
}

export const MergePreviewPanel: React.FC<MergePreviewPanelProps> = ({
  pages,
  proxyMap,
  onBackToEdit,
  onMovePage,
  onRemovePage,
  onOpenExport,
}) => {
  const [previewIndex, setPreviewIndex] = useState(0);
  const [scale, setScale] = useState(1);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const clampedIndex = Math.max(0, Math.min(pages.length - 1, previewIndex));
  const currentPageRef = pages[clampedIndex] ?? null;

  useEffect(() => {
    if (previewIndex !== clampedIndex) {
      setPreviewIndex(clampedIndex);
    }
  }, [clampedIndex, previewIndex]);

  const activeProxy = currentPageRef
    ? proxyMap[currentPageRef.sourceDocumentId] ?? null
    : null;

  const { rendering, renderError } = usePDFRendering(
    activeProxy,
    currentPageRef?.originalPageNumber ?? 1,
    scale,
    canvasRef
  );

  const sourceBreakdown = useMemo(() => {
    const counts = new Map<string, { name: string; count: number }>();
    for (const p of pages) {
      const existing = counts.get(p.sourceDocumentId);
      if (existing) {
        existing.count += 1;
      } else {
        counts.set(p.sourceDocumentId, { name: p.sourceDocumentName, count: 1 });
      }
    }
    return Array.from(counts.values());
  }, [pages]);

  if (pages.length === 0) {
    return (
      <div className="surface-card flex flex-col items-center justify-center p-12 text-center">
        <p className="text-sm font-semibold text-[var(--text-primary)]">
          No pages included in the merge preview
        </p>
        <p className="mt-1 text-xs text-[var(--text-secondary)]">
          Select at least one page in the workspace to preview the merged output.
        </p>
        <Button variant="primary" size="sm" className="mt-4" onClick={onBackToEdit}>
          Return to Editing
        </Button>
      </div>
    );
  }

  return (
    <div className="flex h-[calc(100vh-11rem)] min-h-[560px] flex-col overflow-hidden rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-main)]">
      {/* Preview Toolbar */}
      <div className="flex h-12 shrink-0 items-center justify-between gap-3 overflow-x-auto border-b border-[var(--border-subtle)] bg-[var(--bg-card)] px-4">
        <div className="flex shrink-0 items-center gap-3">
          <Button
            variant="secondary"
            size="sm"
            leftIcon={<ArrowLeft className="h-3.5 w-3.5" />}
            onClick={onBackToEdit}
          >
            Back to Editing
          </Button>
          <div className="hidden text-xs text-[var(--text-secondary)] sm:block tabular-nums">
            Merge Preview ·{' '}
            <span className="font-semibold text-[var(--text-primary)]">
              {pages.length} output {pages.length === 1 ? 'page' : 'pages'}
            </span>
          </div>
        </div>

        {/* Navigation & Zoom */}
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            disabled={clampedIndex <= 0}
            onClick={() => setPreviewIndex((i) => Math.max(0, i - 1))}
            aria-label="Previous output page"
            className="flex h-8 w-8 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] disabled:opacity-40"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="font-mono-tabular text-xs font-medium text-[var(--text-primary)] whitespace-nowrap">
            Page {clampedIndex + 1} / {pages.length}
          </span>
          <button
            type="button"
            disabled={clampedIndex >= pages.length - 1}
            onClick={() =>
              setPreviewIndex((i) => Math.min(pages.length - 1, i + 1))
            }
            aria-label="Next output page"
            className="flex h-8 w-8 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] disabled:opacity-40"
          >
            <ChevronRight className="h-4 w-4" />
          </button>

          <div className="mx-1 h-4 w-px bg-[var(--border-subtle)]" />

          <button
            type="button"
            disabled={scale <= 0.4}
            onClick={() => setScale((s) => Math.max(0.4, Number((s - 0.15).toFixed(2))))}
            aria-label="Zoom out"
            className="flex h-8 w-8 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] disabled:opacity-40"
          >
            <ZoomOut className="h-4 w-4" />
          </button>
          <span className="font-mono-tabular w-12 text-center text-xs text-[var(--text-primary)]">
            {Math.round(scale * 100)}%
          </span>
          <button
            type="button"
            disabled={scale >= 2.5}
            onClick={() => setScale((s) => Math.min(2.5, Number((s + 0.15).toFixed(2))))}
            aria-label="Zoom in"
            className="flex h-8 w-8 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] disabled:opacity-40"
          >
            <ZoomIn className="h-4 w-4" />
          </button>
        </div>

        <Button
          variant="primary"
          size="sm"
          leftIcon={<Download className="h-3.5 w-3.5" />}
          onClick={onOpenExport}
        >
          Export Merged PDF
        </Button>
      </div>

      {/* Main Split: Output Sequence Rail + Live Page Preview */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Left Output Sequence Rail */}
        <aside className="flex w-[240px] shrink-0 flex-col border-r border-[var(--border-subtle)] bg-[var(--bg-secondary)]">
          <div className="border-b border-[var(--border-subtle)] px-3 py-2.5 text-xs">
            <p className="font-semibold text-[var(--text-primary)]">
              Final Output Order
            </p>
            <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
              {sourceBreakdown.length} source{' '}
              {sourceBreakdown.length === 1 ? 'file' : 'files'} · {pages.length}{' '}
              pages
            </p>
          </div>

          <div className="flex-1 space-y-2 overflow-y-auto p-2.5">
            {pages.map((p, idx) => {
              const active = idx === clampedIndex;
              return (
                <div
                  key={p.id}
                  onClick={() => setPreviewIndex(idx)}
                  className={`flex cursor-pointer items-center gap-2.5 rounded-[var(--radius-md)] border p-2 transition-colors ${
                    active
                      ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-card)] hover:border-[var(--border-strong)]'
                  }`}
                >
                  <div className="h-14 w-10 shrink-0 overflow-hidden rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-white">
                    <MergePageThumbnail
                      pdfDoc={proxyMap[p.sourceDocumentId] ?? null}
                      pageNumber={p.originalPageNumber}
                      width={72}
                      className="h-full w-full"
                    />
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="font-mono-tabular text-xs font-semibold text-[var(--text-primary)]">
                      Output #{idx + 1}
                    </div>
                    <div className="truncate text-[11px] text-[var(--text-secondary)]">
                      {p.sourceDocumentName}
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)] tabular-nums">
                      Orig. p. {p.originalPageNumber}
                    </div>
                  </div>

                  <div
                    className="flex shrink-0 flex-col gap-0.5"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => {
                        onMovePage(p.id, pages[idx - 1].id);
                        setPreviewIndex(idx - 1);
                      }}
                      title="Move up"
                      aria-label={`Move output page ${idx + 1} earlier`}
                      className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] disabled:opacity-30"
                    >
                      <ArrowUp className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      disabled={idx >= pages.length - 1}
                      onClick={() => {
                        onMovePage(p.id, pages[idx + 1].id);
                        setPreviewIndex(idx + 1);
                      }}
                      title="Move down"
                      aria-label={`Move output page ${idx + 1} later`}
                      className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] disabled:opacity-30"
                    >
                      <ArrowDown className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onRemovePage(p.id)}
                      title="Remove from merge"
                      aria-label={`Remove output page ${idx + 1}`}
                      className="rounded p-1 text-[var(--text-muted)] hover:bg-red-500/10 hover:text-[var(--danger-fg)]"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </aside>

        {/* Center Canvas Preview */}
        <div className="flex flex-1 flex-col overflow-auto p-6">
          {currentPageRef ? (
            <div className="mb-3 flex flex-wrap items-center justify-center gap-2 text-xs text-[var(--text-secondary)]">
              <span className="font-medium text-[var(--text-primary)]">
                {currentPageRef.sourceDocumentName}
              </span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">
                Original page {currentPageRef.originalPageNumber}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-tabular">
                Output position #{clampedIndex + 1}
              </span>
            </div>
          ) : null}

          <div className="flex flex-1 items-start justify-center">
            {renderError ? (
              <div className="py-12 text-xs text-[var(--danger-fg)]">
                {renderError}
              </div>
            ) : !activeProxy ? (
              <div className="flex items-center gap-2 py-12 text-xs text-[var(--text-secondary)]">
                <Loader2 className="h-4 w-4 animate-spin text-[var(--accent-primary)]" />
                <span>Preparing PDF page preview...</span>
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
    </div>
  );
};
