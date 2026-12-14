import React, { useState } from 'react';
import {
  CheckSquare,
  Columns2,
  Download,
  Eye,
  FilePlus2,
  Grid2X2,
  Keyboard,
  List,
  PanelLeft,
  PanelRight,
  Redo2,
  RefreshCw,
  RotateCcw,
  Undo2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { Button } from '@/src/components/ui/Button';
import type {
  WorkspaceSelectionPreset,
  WorkspaceThumbnailSize,
  WorkspaceViewMode,
} from '@/src/types';

interface WorkspaceToolbarProps {
  hasActiveDoc: boolean;
  totalPages: number;
  selectedCount: number;
  hasModifiedAny: boolean;
  hasMultipleDocs: boolean;
  canUndo: boolean;
  canRedo: boolean;
  undoLabel?: string;
  redoLabel?: string;
  viewMode: WorkspaceViewMode;
  thumbnailSize: WorkspaceThumbnailSize;
  zoomScale: number;
  libraryOpen: boolean;
  inspectorOpen: boolean;
  onToggleLibrary: () => void;
  onToggleInspector: () => void;
  onOpenFiles: () => void;
  onSetViewMode: (mode: WorkspaceViewMode) => void;
  onSetThumbnailSize: (size: WorkspaceThumbnailSize) => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onResetFit: () => void;
  onRefreshThumbnails: () => void;
  onSelectPreset: (preset: WorkspaceSelectionPreset) => void;
  onSelectRange: (rangeInput: string) => { ok: boolean; error?: string };
  onUndo: () => void;
  onRedo: () => void;
  onOpenPreview: () => void;
  onOpenCompare: () => void;
  onDiscardActive: () => void;
  onOpenExport: () => void;
  onOpenShortcuts: () => void;
}

export const WorkspaceToolbar: React.FC<WorkspaceToolbarProps> = ({
  hasActiveDoc,
  totalPages,
  selectedCount,
  hasModifiedAny,
  hasMultipleDocs,
  canUndo,
  canRedo,
  undoLabel,
  redoLabel,
  viewMode,
  thumbnailSize,
  zoomScale,
  libraryOpen,
  inspectorOpen,
  onToggleLibrary,
  onToggleInspector,
  onOpenFiles,
  onSetViewMode,
  onSetThumbnailSize,
  onZoomIn,
  onZoomOut,
  onResetFit,
  onRefreshThumbnails,
  onSelectPreset,
  onSelectRange,
  onUndo,
  onRedo,
  onOpenPreview,
  onOpenCompare,
  onDiscardActive,
  onOpenExport,
  onOpenShortcuts,
}) => {
  const [rangeMenuOpen, setRangeMenuOpen] = useState(false);
  const [rangeText, setRangeText] = useState('');
  const [rangeError, setRangeError] = useState<string | null>(null);

  const handleApplyRange = (e: React.FormEvent) => {
    e.preventDefault();
    const res = onSelectRange(rangeText);
    if (!res.ok) {
      setRangeError(res.error ?? 'Invalid page range.');
      return;
    }
    setRangeError(null);
    setRangeMenuOpen(false);
  };

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-card)] px-3.5 py-2.5">
      {/* Left: Panel Toggles, Open, Undo/Redo */}
      <div className="flex flex-wrap items-center gap-1.5">
        {!libraryOpen ? (
          <button
            type="button"
            onClick={onToggleLibrary}
            aria-label="Show documents panel"
            title="Show documents panel"
            className="flex h-8 w-8 items-center justify-center rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          >
            <PanelLeft className="h-4 w-4" />
          </button>
        ) : null}

        <Button
          variant="secondary"
          size="sm"
          leftIcon={<FilePlus2 className="h-3.5 w-3.5" />}
          onClick={onOpenFiles}
        >
          Open PDF
        </Button>

        <div className="mx-0.5 h-5 w-px bg-[var(--border-subtle)]" />

        <button
          type="button"
          disabled={!canUndo}
          onClick={onUndo}
          title={undoLabel ? `Undo: ${undoLabel} (Ctrl+Z)` : 'Undo (Ctrl+Z)'}
          aria-label="Undo"
          className="flex h-8 w-8 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] disabled:opacity-40"
        >
          <Undo2 className="h-4 w-4" />
        </button>

        <button
          type="button"
          disabled={!canRedo}
          onClick={onRedo}
          title={redoLabel ? `Redo: ${redoLabel} (Ctrl+Shift+Z)` : 'Redo (Ctrl+Shift+Z)'}
          aria-label="Redo"
          className="flex h-8 w-8 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] disabled:opacity-40"
        >
          <Redo2 className="h-4 w-4" />
        </button>

        {hasActiveDoc ? (
          <>
            <div className="mx-0.5 h-5 w-px bg-[var(--border-subtle)]" />
            {/* Selection Controls */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setRangeMenuOpen((v) => !v)}
                className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                <CheckSquare className="h-3.5 w-3.5" />
                <span className="tabular-nums">
                  {selectedCount > 0
                    ? `${selectedCount} / ${totalPages} selected`
                    : `Select (${totalPages})`}
                </span>
              </button>

              {rangeMenuOpen ? (
                <div className="absolute left-0 top-9 z-30 w-72 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-card)] p-3 shadow-[var(--shadow-elevated)]">
                  <div className="grid grid-cols-2 gap-1.5">
                    {(
                      [
                        ['all', 'Select All'],
                        ['none', 'Deselect All'],
                        ['invert', 'Invert Selection'],
                        ['odd', 'Odd Pages'],
                        ['even', 'Even Pages'],
                      ] as Array<[WorkspaceSelectionPreset, string]>
                    ).map(([preset, label]) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => {
                          onSelectPreset(preset);
                          setRangeMenuOpen(false);
                        }}
                        className="rounded-[var(--radius-sm)] px-2.5 py-1.5 text-left text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
                      >
                        {label}
                      </button>
                    ))}
                  </div>

                  <form
                    onSubmit={handleApplyRange}
                    className="mt-3 border-t border-[var(--border-subtle)] pt-3"
                  >
                    <label
                      htmlFor="ws-page-range-select"
                      className="block text-[11px] font-medium text-[var(--text-secondary)]"
                    >
                      Select Page Range (1–{totalPages})
                    </label>
                    <div className="mt-1.5 flex items-center gap-1.5">
                      <input
                        id="ws-page-range-select"
                        type="text"
                        value={rangeText}
                        onChange={(e) => {
                          setRangeText(e.target.value);
                          setRangeError(null);
                        }}
                        placeholder="e.g. 1-3, 5, 8-10"
                        className="h-8 min-w-0 flex-1 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 font-mono-tabular text-xs text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
                      />
                      <Button type="submit" variant="primary" size="sm">
                        Select
                      </Button>
                    </div>
                    {rangeError ? (
                      <p className="mt-1 text-[11px] text-[var(--danger-fg)]">
                        {rangeError}
                      </p>
                    ) : null}
                  </form>
                </div>
              ) : null}
            </div>
          </>
        ) : null}
      </div>

      {/* Right: View, Size, Zoom, Preview, Compare, Export */}
      <div className="flex flex-wrap items-center gap-1.5">
        {hasActiveDoc ? (
          <>
            {/* Grid / List View Switch */}
            <div className="flex items-center rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-0.5">
              <button
                type="button"
                onClick={() => onSetViewMode('grid')}
                aria-label="Grid view"
                title="Grid view"
                className={`flex h-7 items-center gap-1 rounded px-2 text-xs font-medium transition-colors ${
                  viewMode === 'grid'
                    ? 'bg-[var(--bg-card)] text-[var(--text-primary)] shadow-xs'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Grid2X2 className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Grid</span>
              </button>
              <button
                type="button"
                onClick={() => onSetViewMode('list')}
                aria-label="List view"
                title="List view"
                className={`flex h-7 items-center gap-1 rounded px-2 text-xs font-medium transition-colors ${
                  viewMode === 'list'
                    ? 'bg-[var(--bg-card)] text-[var(--text-primary)] shadow-xs'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                <List className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">List</span>
              </button>
            </div>

            {viewMode === 'grid' ? (
              <div className="hidden items-center rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-0.5 md:flex">
                {(['small', 'medium', 'large'] as WorkspaceThumbnailSize[]).map(
                  (sz) => (
                    <button
                      key={sz}
                      type="button"
                      onClick={() => onSetThumbnailSize(sz)}
                      className={`h-7 rounded px-2 text-xs font-medium capitalize transition-colors ${
                        thumbnailSize === sz
                          ? 'bg-[var(--bg-card)] text-[var(--text-primary)] shadow-xs'
                          : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {sz[0].toUpperCase()}
                    </button>
                  )
                )}
              </div>
            ) : null}

            <div className="hidden items-center gap-0.5 sm:flex">
              <button
                type="button"
                onClick={onZoomOut}
                disabled={zoomScale <= 0.7}
                aria-label="Zoom out thumbnails"
                title="Zoom out thumbnails (Ctrl+-)"
                className="flex h-8 w-8 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] disabled:opacity-40"
              >
                <ZoomOut className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={onResetFit}
                title="Reset grid zoom fit"
                className="font-mono-tabular h-8 rounded-[var(--radius-sm)] px-1.5 text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
              >
                {Math.round(zoomScale * 100)}%
              </button>
              <button
                type="button"
                onClick={onZoomIn}
                disabled={zoomScale >= 1.6}
                aria-label="Zoom in thumbnails"
                title="Zoom in thumbnails (Ctrl++)"
                className="flex h-8 w-8 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] disabled:opacity-40"
              >
                <ZoomIn className="h-3.5 w-3.5" />
              </button>
            </div>

            <button
              type="button"
              onClick={onRefreshThumbnails}
              aria-label="Refresh thumbnails"
              title="Refresh rendered thumbnails"
              className="flex h-8 w-8 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
            >
              <RefreshCw className="h-3.5 w-3.5" />
            </button>

            <div className="mx-0.5 h-5 w-px bg-[var(--border-subtle)]" />

            <Button
              variant="secondary"
              size="sm"
              leftIcon={<Eye className="h-3.5 w-3.5" />}
              onClick={onOpenPreview}
            >
              Preview
            </Button>

            <Button
              variant="secondary"
              size="sm"
              disabled={!hasMultipleDocs && totalPages < 2}
              leftIcon={<Columns2 className="h-3.5 w-3.5" />}
              onClick={onOpenCompare}
            >
              Compare
            </Button>

            {hasModifiedAny ? (
              <Button
                variant="ghost"
                size="sm"
                leftIcon={<RotateCcw className="h-3.5 w-3.5" />}
                onClick={onDiscardActive}
              >
                Revert
              </Button>
            ) : null}

            <Button
              variant="primary"
              size="sm"
              leftIcon={<Download className="h-3.5 w-3.5" />}
              onClick={onOpenExport}
            >
              Export
            </Button>
          </>
        ) : null}

        <button
          type="button"
          onClick={onOpenShortcuts}
          aria-label="Keyboard shortcuts"
          title="Keyboard shortcuts (?)"
          className="flex h-8 w-8 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
        >
          <Keyboard className="h-4 w-4" />
        </button>

        {!inspectorOpen ? (
          <button
            type="button"
            onClick={onToggleInspector}
            aria-label="Show page inspector"
            title="Show page inspector"
            className="flex h-8 w-8 items-center justify-center rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          >
            <PanelRight className="h-4 w-4" />
          </button>
        ) : null}
      </div>
    </div>
  );
};
