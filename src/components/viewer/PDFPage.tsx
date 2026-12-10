import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, Loader2 } from 'lucide-react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { usePDFRendering } from '@/src/hooks/usePDFRendering';
import { MAX_ZOOM_SCALE, MIN_ZOOM_SCALE } from '@/src/stores';
import type { ZoomMode } from '@/src/types';

interface PDFPageProps {
  pdfDoc: PDFDocumentProxy | null;
  docLoading: boolean;
  loadProgress: number;
  loadError: string | null;
  currentPage: number;
  zoomMode: ZoomMode;
  scale: number;
  onResolvedScaleChange: (scale: number) => void;
}

export const PDFPage: React.FC<PDFPageProps> = ({
  pdfDoc,
  docLoading,
  loadProgress,
  loadError,
  currentPage,
  zoomMode,
  scale,
  onResolvedScaleChange,
}) => {
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [containerSize, setContainerSize] = useState({ width: 800, height: 600 });

  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;

    const updateSize = () => {
      setContainerSize({
        width: el.clientWidth,
        height: el.clientHeight,
      });
    };
    updateSize();

    const observer = new ResizeObserver(updateSize);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Measure base dimensions of the active page so fit-width / fit-page are exact
  const [baseDimensions, setBaseDimensions] = useState<{
    width: number;
    height: number;
  } | null>(null);

  useEffect(() => {
    if (!pdfDoc || currentPage < 1 || currentPage > pdfDoc.numPages) {
      setBaseDimensions(null);
      return;
    }
    let cancelled = false;
    pdfDoc
      .getPage(currentPage)
      .then((page) => {
        if (cancelled) {
          page.cleanup();
          return;
        }
        const vp = page.getViewport({ scale: 1 });
        setBaseDimensions({ width: vp.width, height: vp.height });
        page.cleanup();
      })
      .catch(() => {
        // Error surfaced by usePDFRendering
      });
    return () => {
      cancelled = true;
    };
  }, [pdfDoc, currentPage]);

  const effectiveScale = useMemo(() => {
    if (zoomMode === 'actual-size') return 1;
    if (!baseDimensions || zoomMode === 'custom') return scale;

    const availW = Math.max(120, containerSize.width - 56);
    const availH = Math.max(120, containerSize.height - 56);

    let computed = scale;
    if (zoomMode === 'fit-width') {
      computed = availW / Math.max(1, baseDimensions.width);
    } else if (zoomMode === 'fit-page') {
      computed = Math.min(
        availW / Math.max(1, baseDimensions.width),
        availH / Math.max(1, baseDimensions.height)
      );
    }

    return Math.min(
      MAX_ZOOM_SCALE,
      Math.max(MIN_ZOOM_SCALE, Number(computed.toFixed(2)))
    );
  }, [baseDimensions, containerSize.height, containerSize.width, scale, zoomMode]);

  useEffect(() => {
    if (
      (zoomMode === 'fit-width' || zoomMode === 'fit-page') &&
      Math.abs(effectiveScale - scale) >= 0.01
    ) {
      onResolvedScaleChange(effectiveScale);
    }
  }, [effectiveScale, onResolvedScaleChange, scale, zoomMode]);

  const { rendering, renderError } = usePDFRendering(
    pdfDoc,
    currentPage,
    effectiveScale,
    canvasRef
  );

  // Smooth scroll to top when switching pages
  useEffect(() => {
    scrollContainerRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  }, [currentPage]);

  const combinedError = loadError || renderError;

  return (
    <div
      ref={scrollContainerRef}
      className="relative flex-1 overflow-auto bg-[var(--bg-main)] p-6 sm:p-7"
    >
      {combinedError ? (
        <div className="flex h-full min-h-[320px] flex-col items-center justify-center text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-[var(--radius-md)] bg-red-500/10 text-[var(--danger-fg)]">
            <AlertCircle className="h-6 w-6" />
          </div>
          <h3 className="mt-4 text-sm font-semibold text-[var(--text-primary)]">
            Unable to Render Document
          </h3>
          <p className="mt-1 max-w-md text-xs leading-relaxed text-[var(--text-secondary)]">
            {combinedError}
          </p>
        </div>
      ) : docLoading ? (
        <div className="flex h-full min-h-[320px] flex-col items-center justify-center gap-3 text-center">
          <Loader2 className="h-6 w-6 animate-spin text-[var(--accent-primary)]" />
          <div className="space-y-1">
            <p className="text-sm font-medium text-[var(--text-primary)]">
              Loading PDF document...
            </p>
            <p className="font-mono-tabular text-xs text-[var(--text-muted)]">
              {loadProgress}% loaded
            </p>
          </div>
        </div>
      ) : (
        <div className="flex min-h-full min-w-full items-start justify-center">
          <div className="relative inline-block rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-white shadow-[var(--shadow-elevated)]">
            <canvas ref={canvasRef} className="block" />
            {rendering ? (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-white/40 backdrop-blur-[1px]">
                <Loader2 className="h-5 w-5 animate-spin text-[var(--accent-primary)]" />
              </div>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
};
