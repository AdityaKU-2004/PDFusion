import React, { useEffect, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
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
import { isTauriRuntime } from '@/src/services/tauriBridge';
import type { CompressionJobResult } from '@/src/types';
import { formatFileSize } from '@/src/utils/format';

export type CompareModalMode = 'compressed' | 'original' | 'compare';

interface CompressionCompareModalProps {
  open: boolean;
  mode: CompareModalMode;
  result: CompressionJobResult | null;
  sourcePassword?: string;
  onClose: () => void;
  onSaveAs: (result: CompressionJobResult) => void;
  onOpenInFullViewer: (filePath: string) => void;
}

export const CompressionCompareModal: React.FC<CompressionCompareModalProps> = ({
  open,
  mode,
  result,
  sourcePassword,
  onClose,
  onSaveAs,
  onOpenInFullViewer,
}) => {
  const [activeMode, setActiveMode] = useState<CompareModalMode>(mode);
  const [pageNumber, setPageNumber] = useState(1);
  const [scale, setScale] = useState(1);

  const [origDoc, setOrigDoc] = useState<PDFDocumentProxy | null>(null);
  const [origLoading, setOrigLoading] = useState(false);
  const [origError, setOrigError] = useState<string | null>(null);

  const [compDoc, setCompDoc] = useState<PDFDocumentProxy | null>(null);
  const [compLoading, setCompLoading] = useState(false);
  const [compError, setCompError] = useState<string | null>(null);

  useEffect(() => {
    setActiveMode(mode);
    setPageNumber(1);
    setScale(1);
  }, [mode, result?.outputPath]);

  useEffect(() => {
    if (!open || !result) return;
    if (!isTauriRuntime()) {
      setOrigError('Previewing files from disk requires the desktop runtime.');
      setCompError('Previewing files from disk requires the desktop runtime.');
      return;
    }

    let cancelled = false;
    const origId = `cmp-modal-orig-${result.documentId}`;
    const compId = `cmp-modal-comp-${result.documentId}`;

    const needOrig = activeMode === 'original' || activeMode === 'compare';
    const needComp = activeMode === 'compressed' || activeMode === 'compare';

    if (needOrig && result.originalPath) {
      setOrigLoading(true);
      setOrigError(null);
      void getTauriPdfFileInfo(result.originalPath)
        .then((info) =>
          loadPdfDocument(
            {
              id: origId,
              name: info.fileName,
              filePath: info.filePath,
              sizeBytes: info.sizeBytes,
              sourceKind: 'tauri-path',
            },
            { password: sourcePassword }
          )
        )
        .then((proxy) => {
          if (!cancelled) setOrigDoc(proxy);
        })
        .catch((err) => {
          if (!cancelled) {
            setOrigError(
              err instanceof Error ? err.message : 'Unable to load original PDF.'
            );
          }
        })
        .finally(() => {
          if (!cancelled) setOrigLoading(false);
        });
    }

    if (needComp && result.outputPath) {
      setCompLoading(true);
      setCompError(null);
      void getTauriPdfFileInfo(result.outputPath)
        .then((info) =>
          loadPdfDocument({
            id: compId,
            name: info.fileName,
            filePath: info.filePath,
            sizeBytes: info.sizeBytes,
            sourceKind: 'tauri-path',
          })
        )
        .then((proxy) => {
          if (!cancelled) setCompDoc(proxy);
        })
        .catch((err) => {
          if (!cancelled) {
            setCompError(
              err instanceof Error
                ? err.message
                : 'Unable to load compressed PDF.'
            );
          }
        })
        .finally(() => {
          if (!cancelled) setCompLoading(false);
        });
    }

    return () => {
      cancelled = true;
      void closePdfDocument(origId);
      void closePdfDocument(compId);
      setOrigDoc(null);
      setCompDoc(null);
    };
  }, [activeMode, open, result, sourcePassword]);

  if (!open || !result) return null;

  const totalPages =
    compDoc?.numPages ??
    origDoc?.numPages ??
    result.validation?.expectedPages ??
    1;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Compressed PDF Preview and Comparison"
      className="fixed inset-0 z-50 flex flex-col bg-black/70 p-3 backdrop-blur-[2px] sm:p-5"
    >
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-[var(--radius-xl)] border border-[var(--border-subtle)] bg-[var(--bg-main)] shadow-[var(--shadow-elevated)]">
        {/* Top Bar */}
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-4 py-3">
          <div className="min-w-0">
            <h3 className="truncate text-sm font-semibold text-[var(--text-primary)]">
              {result.originalName}
            </h3>
            <p className="font-mono-tabular text-xs text-[var(--text-secondary)]">
              {formatFileSize(result.originalSizeBytes)} →{' '}
              {formatFileSize(result.compressedSizeBytes)} ·{' '}
              {result.sizeIncreased
                ? `+${formatFileSize(Math.abs(result.spaceSavedBytes))} larger`
                : `${result.compressionPercent}% smaller`}
            </p>
          </div>

          {/* Mode switcher */}
          <div className="flex items-center gap-1 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-1">
            {(
              [
                { id: 'compressed', label: 'Compressed' },
                { id: 'compare', label: 'Compare Side by Side' },
                { id: 'original', label: 'Original' },
              ] as Array<{ id: CompareModalMode; label: string }>
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveMode(tab.id)}
                className={`rounded-[var(--radius-sm)] px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                  activeMode === tab.id
                    ? 'bg-[var(--accent-primary)] text-white'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Page & Zoom Controls */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-card)] px-1.5 py-1 text-xs tabular-nums">
              <button
                type="button"
                disabled={pageNumber <= 1}
                onClick={() => setPageNumber((p) => Math.max(1, p - 1))}
                aria-label="Previous page"
                className="p-0.5 text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-40"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <span className="font-mono-tabular px-1.5 text-[var(--text-primary)]">
                {pageNumber} / {totalPages}
              </span>
              <button
                type="button"
                disabled={pageNumber >= totalPages}
                onClick={() => setPageNumber((p) => Math.min(totalPages, p + 1))}
                aria-label="Next page"
                className="p-0.5 text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-40"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>

            <div className="flex items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-card)] px-1.5 py-1 text-xs tabular-nums">
              <button
                type="button"
                onClick={() =>
                  setScale((s) => Math.max(0.5, Number((s - 0.15).toFixed(2))))
                }
                aria-label="Zoom out"
                className="p-0.5 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                <ZoomOut className="h-3.5 w-3.5" />
              </button>
              <span className="font-mono-tabular px-1 text-[var(--text-primary)]">
                {Math.round(scale * 100)}%
              </span>
              <button
                type="button"
                onClick={() =>
                  setScale((s) => Math.min(2.5, Number((s + 0.15).toFixed(2))))
                }
                aria-label="Zoom in"
                className="p-0.5 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                <ZoomIn className="h-3.5 w-3.5" />
              </button>
            </div>

            <Button
              variant="secondary"
              size="sm"
              leftIcon={<ExternalLink className="h-3.5 w-3.5" />}
              onClick={() =>
                onOpenInFullViewer(
                  activeMode === 'original'
                    ? result.originalPath
                    : result.outputPath
                )
              }
            >
              Open in Viewer
            </Button>

            <Button
              variant="primary"
              size="sm"
              leftIcon={<Download className="h-3.5 w-3.5" />}
              onClick={() => onSaveAs(result)}
            >
              Export PDF
            </Button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close preview modal"
              className="flex h-8 w-8 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </header>

        {/* Body reusing PDFPage */}
        <div
          className={`grid min-h-0 flex-1 ${
            activeMode === 'compare'
              ? 'grid-cols-1 divide-y divide-[var(--border-subtle)] lg:grid-cols-2 lg:divide-x lg:divide-y-0'
              : 'grid-cols-1'
          }`}
        >
          {(activeMode === 'original' || activeMode === 'compare') && (
            <div className="flex min-h-0 flex-col overflow-hidden">
              <div className="flex items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-4 py-1.5 text-xs">
                <span className="font-semibold text-[var(--text-primary)]">
                  Original PDF
                </span>
                <span className="font-mono-tabular text-[var(--text-muted)]">
                  {formatFileSize(result.originalSizeBytes)}
                </span>
              </div>
              <PDFPage
                pdfDoc={origDoc}
                docLoading={origLoading}
                loadProgress={100}
                loadError={origError}
                currentPage={pageNumber}
                zoomMode="custom"
                scale={scale}
                onResolvedScaleChange={() => {}}
              />
            </div>
          )}

          {(activeMode === 'compressed' || activeMode === 'compare') && (
            <div className="flex min-h-0 flex-col overflow-hidden">
              <div className="flex items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-4 py-1.5 text-xs">
                <span className="font-semibold text-[var(--text-primary)]">
                  Compressed Output ({result.presetLabel})
                </span>
                <span className="font-mono-tabular text-[var(--text-muted)]">
                  {formatFileSize(result.compressedSizeBytes)}
                </span>
              </div>
              <PDFPage
                pdfDoc={compDoc}
                docLoading={compLoading}
                loadProgress={100}
                loadError={compError}
                currentPage={pageNumber}
                zoomMode="custom"
                scale={scale}
                onResolvedScaleChange={() => {}}
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
