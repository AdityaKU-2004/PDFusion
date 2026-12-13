import React, { useEffect, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { Button } from '@/src/components/ui/Button';
import { PDFPage } from '@/src/components/viewer/PDFPage';
import { getTauriPdfFileInfo } from '@/src/services/document/fileService';
import {
  closePdfDocument,
  loadPdfDocument,
} from '@/src/services/pdf/pdfLoader';
import { MAX_ZOOM_SCALE, MIN_ZOOM_SCALE } from '@/src/stores';
import type { MetadataExportResult, ZoomMode } from '@/src/types';
import { formatFileSize } from '@/src/utils/format';

interface MetadataPreviewModalProps {
  open: boolean;
  result: MetadataExportResult | null;
  onClose: () => void;
}

export const MetadataPreviewModal: React.FC<MetadataPreviewModalProps> = ({
  open,
  result,
  onClose,
}) => {
  const [proxy, setProxy] = useState<PDFDocumentProxy | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [scale, setScale] = useState(1);
  const [zoomMode, setZoomMode] = useState<ZoomMode>('fit-width');

  useEffect(() => {
    if (!open || !result?.outputPath) {
      setProxy(null);
      setError(null);
      setCurrentPage(1);
      return;
    }

    const previewId = `meta-preview-${result.jobId}`;
    let cancelled = false;
    setLoading(true);
    setError(null);
    setCurrentPage(1);

    void (async () => {
      try {
        const info = await getTauriPdfFileInfo(result.outputPath);
        const loaded = await loadPdfDocument({
          id: previewId,
          name: info.fileName,
          filePath: info.filePath,
          sizeBytes: info.sizeBytes,
          sourceKind: 'tauri-path',
        });
        if (!cancelled) {
          setProxy(loaded);
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : 'Unable to load sanitized PDF preview.'
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    })();

    return () => {
      cancelled = true;
      void closePdfDocument(previewId);
    };
  }, [open, result?.jobId, result?.outputPath]);

  if (!open || !result) return null;

  const totalPages = proxy?.numPages ?? result.validation?.actualPages ?? 1;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="metadata-preview-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-[2px]"
    >
      <div className="flex h-[88vh] w-full max-w-5xl flex-col overflow-hidden rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-[var(--shadow-elevated)]">
        {/* Header Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] px-5 py-3">
          <div className="min-w-0">
            <h2
              id="metadata-preview-title"
              className="truncate text-sm font-semibold text-[var(--text-primary)]"
            >
              Output Preview · {result.outputName}
            </h2>
            <p className="mt-0.5 font-mono-tabular text-xs text-[var(--text-muted)] tabular-nums">
              {formatFileSize(result.outputSizeBytes)} · {totalPages}{' '}
              {totalPages === 1 ? 'page' : 'pages'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 py-1 text-xs tabular-nums">
              <button
                type="button"
                disabled={currentPage <= 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                aria-label="Previous page"
                className="p-0.5 text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-40"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <span className="px-1.5 font-mono-tabular">
                {currentPage} / {totalPages}
              </span>
              <button
                type="button"
                disabled={currentPage >= totalPages}
                onClick={() =>
                  setCurrentPage((p) => Math.min(totalPages, p + 1))
                }
                aria-label="Next page"
                className="p-0.5 text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-40"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>

            <div className="flex items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 py-1 text-xs tabular-nums">
              <button
                type="button"
                onClick={() => {
                  setZoomMode('custom');
                  setScale((s) =>
                    Math.max(MIN_ZOOM_SCALE, Number((s - 0.15).toFixed(2)))
                  );
                }}
                aria-label="Zoom out"
                className="p-0.5 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                <ZoomOut className="h-4 w-4" />
              </button>
              <span className="px-1.5 font-mono-tabular">
                {Math.round(scale * 100)}%
              </span>
              <button
                type="button"
                onClick={() => {
                  setZoomMode('custom');
                  setScale((s) =>
                    Math.min(MAX_ZOOM_SCALE, Number((s + 0.15).toFixed(2)))
                  );
                }}
                aria-label="Zoom in"
                className="p-0.5 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                <ZoomIn className="h-4 w-4" />
              </button>
            </div>

            <Button
              variant="ghost"
              size="sm"
              leftIcon={<X className="h-4 w-4" />}
              onClick={onClose}
            >
              Close
            </Button>
          </div>
        </div>

        {/* Viewer Body */}
        <PDFPage
          pdfDoc={proxy}
          docLoading={loading}
          loadProgress={loading ? 50 : 100}
          loadError={error}
          currentPage={currentPage}
          zoomMode={zoomMode}
          scale={scale}
          onResolvedScaleChange={setScale}
        />
      </div>
    </div>
  );
};
