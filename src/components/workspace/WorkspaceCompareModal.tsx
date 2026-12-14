import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Loader2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { Switch } from '@/src/components/ui/Switch';
import { usePDFRendering } from '@/src/hooks/usePDFRendering';
import { getActivePdfProxy } from '@/src/services/pdf/pdfLoader';
import type { WorkspaceDocumentEntry } from '@/src/types';
import {
  clampOneBasedPage,
  formatWorkspaceDimensions,
  normalizeWorkspaceRotation,
} from '@/src/utils/workspaceIndexing';

interface ComparePaneProps {
  label: string;
  documents: WorkspaceDocumentEntry[];
  docId: string;
  pageNumber: number;
  scale: number;
  onChangeDoc: (docId: string) => void;
  onChangePage: (pageNumber: number) => void;
}

const ComparePane: React.FC<ComparePaneProps> = ({
  label,
  documents,
  docId,
  pageNumber,
  scale,
  onChangeDoc,
  onChangePage,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const doc = documents.find((d) => d.id === docId) ?? documents[0] ?? null;
  const total = doc?.pages.length ?? 0;
  const clamped = clampOneBasedPage(pageNumber, total);
  const pageRef = doc?.pages[clamped - 1] ?? null;
  const proxy = pageRef
    ? (getActivePdfProxy(pageRef.sourceDocumentId) ?? null)
    : null;

  const effectiveRotation = pageRef
    ? normalizeWorkspaceRotation(pageRef.baseRotation + pageRef.rotationDelta)
    : 0;
  const dims = pageRef
    ? formatWorkspaceDimensions(
        pageRef.widthPt,
        pageRef.heightPt,
        effectiveRotation
      )
    : null;

  const { rendering, renderError } = usePDFRendering(
    proxy,
    pageRef?.sourcePageNumber ?? 1,
    scale,
    canvasRef,
    pageRef?.rotationDelta ?? 0
  );

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-card)]">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-3 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
            {label}
          </span>
          <select
            value={doc?.id ?? ''}
            onChange={(e) => onChangeDoc(e.target.value)}
            aria-label={`${label} document`}
            className="h-7 max-w-[190px] truncate rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 text-xs text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
          >
            {documents.map((d) => (
              <option key={d.id} value={d.id}>
                {d.customLabel ?? d.name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={clamped <= 1}
            onClick={() => onChangePage(Math.max(1, clamped - 1))}
            aria-label={`${label} previous page`}
            className="flex h-7 w-7 items-center justify-center rounded text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] disabled:opacity-40"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </button>
          <span className="font-mono-tabular text-xs text-[var(--text-primary)]">
            {clamped} / {Math.max(1, total)}
          </span>
          <button
            type="button"
            disabled={clamped >= total}
            onClick={() => onChangePage(Math.min(total, clamped + 1))}
            aria-label={`${label} next page`}
            className="flex h-7 w-7 items-center justify-center rounded text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] disabled:opacity-40"
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {pageRef && dims ? (
        <div className="flex flex-wrap items-center gap-x-2 border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)]/40 px-3 py-1.5 font-mono-tabular text-[11px] text-[var(--text-muted)]">
          <span>Src: {pageRef.sourceFileName} (p. {pageRef.sourcePageNumber})</span>
          <span>·</span>
          <span>
            {dims.widthPt} × {dims.heightPt} pt ({dims.orientation})
          </span>
          <span>·</span>
          <span>{effectiveRotation}°</span>
        </div>
      ) : null}

      <div className="flex flex-1 items-start justify-center overflow-auto bg-[var(--bg-main)] p-4">
        {!proxy ? (
          <p className="mt-10 text-xs text-[var(--text-muted)]">
            PDF preview proxy is not loaded for this page.
          </p>
        ) : renderError ? (
          <p className="mt-10 text-xs text-[var(--danger-fg)]">{renderError}</p>
        ) : (
          <div className="relative rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-white shadow-[var(--shadow-elevated)]">
            <canvas ref={canvasRef} className="block" />
            {rendering ? (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-white/40">
                <Loader2 className="h-4 w-4 animate-spin text-[var(--accent-primary)]" />
              </div>
            ) : null}
          </div>
        )}
      </div>
    </div>
  );
};

interface WorkspaceCompareModalProps {
  open: boolean;
  documents: WorkspaceDocumentEntry[];
  initialLeftDocId: string;
  initialLeftPage: number;
  initialRightDocId: string;
  initialRightPage: number;
  onClose: () => void;
}

export const WorkspaceCompareModal: React.FC<WorkspaceCompareModalProps> = ({
  open,
  documents,
  initialLeftDocId,
  initialLeftPage,
  initialRightDocId,
  initialRightPage,
  onClose,
}) => {
  const [leftDocId, setLeftDocId] = useState(initialLeftDocId);
  const [rightDocId, setRightDocId] = useState(initialRightDocId);
  const [leftPage, setLeftPage] = useState(initialLeftPage);
  const [rightPage, setRightPage] = useState(initialRightPage);
  const [syncZoom, setSyncZoom] = useState(true);
  const [syncNav, setSyncNav] = useState(false);
  const [leftScale, setLeftScale] = useState(0.9);
  const [rightScale, setRightScale] = useState(0.9);

  useEffect(() => {
    if (open) {
      setLeftDocId(initialLeftDocId);
      setRightDocId(initialRightDocId);
      setLeftPage(initialLeftPage);
      setRightPage(initialRightPage);
    }
  }, [
    initialLeftDocId,
    initialLeftPage,
    initialRightDocId,
    initialRightPage,
    open,
  ]);

  if (!open || documents.length === 0) return null;

  const handleLeftPageChange = (next: number) => {
    const delta = next - leftPage;
    setLeftPage(next);
    if (syncNav) {
      const rightDoc = documents.find((d) => d.id === rightDocId);
      setRightPage(
        clampOneBasedPage(rightPage + delta, rightDoc?.pages.length ?? 1)
      );
    }
  };

  const handleRightPageChange = (next: number) => {
    const delta = next - rightPage;
    setRightPage(next);
    if (syncNav) {
      const leftDoc = documents.find((d) => d.id === leftDocId);
      setLeftPage(
        clampOneBasedPage(leftPage + delta, leftDoc?.pages.length ?? 1)
      );
    }
  };

  const adjustZoom = (delta: number) => {
    setLeftScale((s) =>
      Math.min(2.2, Math.max(0.4, Number((s + delta).toFixed(2))))
    );
    if (syncZoom) {
      setRightScale((s) =>
        Math.min(2.2, Math.max(0.4, Number((s + delta).toFixed(2))))
      );
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="workspace-compare-title"
      className="fixed inset-0 z-50 flex flex-col bg-black/70 p-3 backdrop-blur-[2px] sm:p-5"
    >
      <div className="mx-auto flex h-full w-full max-w-7xl flex-col overflow-hidden rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-main)] shadow-[var(--shadow-elevated)]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] bg-[var(--bg-card)] px-4 py-2.5">
          <div>
            <h2
              id="workspace-compare-title"
              className="text-sm font-semibold text-[var(--text-primary)]"
            >
              Side-by-Side Comparison
            </h2>
            <p className="text-[11px] text-[var(--text-muted)]">
              Compare page layout, dimensions, rotation, and sequence across pages or open documents.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2">
              <span className="text-xs text-[var(--text-secondary)]">
                Sync Zoom
              </span>
              <Switch
                id="ws-compare-sync-zoom"
                label="Sync Zoom"
                checked={syncZoom}
                onChange={(v) => {
                  setSyncZoom(v);
                  if (v) setRightScale(leftScale);
                }}
              />
            </div>

            <div className="flex items-center gap-2">
              <span className="text-xs text-[var(--text-secondary)]">
                Sync Pages
              </span>
              <Switch
                id="ws-compare-sync-nav"
                label="Sync Pages"
                checked={syncNav}
                onChange={setSyncNav}
              />
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => adjustZoom(-0.15)}
                aria-label="Zoom out comparison"
                className="flex h-8 w-8 items-center justify-center rounded text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]"
              >
                <ZoomOut className="h-4 w-4" />
              </button>
              <span className="font-mono-tabular w-12 text-center text-xs text-[var(--text-primary)]">
                {Math.round(leftScale * 100)}%
              </span>
              <button
                type="button"
                onClick={() => adjustZoom(0.15)}
                aria-label="Zoom in comparison"
                className="flex h-8 w-8 items-center justify-center rounded text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]"
              >
                <ZoomIn className="h-4 w-4" />
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close comparison"
              className="flex h-8 w-8 items-center justify-center rounded text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex min-h-0 flex-1 flex-col gap-3 p-3 md:flex-row">
          <ComparePane
            label="Left"
            documents={documents}
            docId={leftDocId}
            pageNumber={leftPage}
            scale={leftScale}
            onChangeDoc={(id) => {
              setLeftDocId(id);
              setLeftPage(1);
            }}
            onChangePage={handleLeftPageChange}
          />
          <ComparePane
            label="Right"
            documents={documents}
            docId={rightDocId}
            pageNumber={rightPage}
            scale={syncZoom ? leftScale : rightScale}
            onChangeDoc={(id) => {
              setRightDocId(id);
              setRightPage(1);
            }}
            onChangePage={handleRightPageChange}
          />
        </div>
      </div>
    </div>
  );
};
