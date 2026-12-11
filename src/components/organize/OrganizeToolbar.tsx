import React, { useEffect, useRef, useState } from 'react';
import {
  CheckSquare,
  CopyPlus,
  Download,
  Eye,
  LayoutGrid,
  LayoutList,
  Layers,
  Redo2,
  RotateCcw,
  RotateCw,
  Search,
  Square,
  Trash2,
  Undo2,
} from 'lucide-react';
import { Button } from '@/src/components/ui/Button';
import type {
  DeletedPageEntry,
  OrganizeViewMode,
  RotationAngle,
} from '@/src/types';

interface OrganizeToolbarProps {
  totalPages: number;
  selectedCount: number;
  canUndo: boolean;
  canRedo: boolean;
  deletedPages: DeletedPageEntry[];
  activeView: OrganizeViewMode;
  thumbnailSize: number;
  searchPageQuery: string;
  onUndo: () => void;
  onRedo: () => void;
  onSelectAll: () => void;
  onDeselectAll: () => void;
  onInvertSelection: () => void;
  onRotateSelectedOrAll: (delta: RotationAngle, allPages?: boolean) => void;
  onDuplicateSelected: (position: 'after' | 'end') => void;
  onDeleteSelected: () => void;
  onRestoreDeletedPage: (pageId: string) => void;
  onRestoreAllDeleted: () => void;
  onResetAllChanges: () => void;
  onChangeView: (view: OrganizeViewMode) => void;
  onChangeThumbnailSize: (size: number) => void;
  onChangeSearchQuery: (q: string) => void;
  onOpenPreview: () => void;
  onOpenExport: () => void;
}

export const OrganizeToolbar: React.FC<OrganizeToolbarProps> = ({
  totalPages,
  selectedCount,
  canUndo,
  canRedo,
  deletedPages,
  activeView,
  thumbnailSize,
  searchPageQuery,
  onUndo,
  onRedo,
  onSelectAll,
  onDeselectAll,
  onInvertSelection,
  onRotateSelectedOrAll,
  onDuplicateSelected,
  onDeleteSelected,
  onRestoreDeletedPage,
  onRestoreAllDeleted,
  onResetAllChanges,
  onChangeView,
  onChangeThumbnailSize,
  onChangeSearchQuery,
  onOpenPreview,
  onOpenExport,
}) => {
  const [restoreOpen, setRestoreOpen] = useState(false);
  const restoreRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!restoreOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (restoreRef.current && !restoreRef.current.contains(e.target as Node)) {
        setRestoreOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [restoreOpen]);

  const hasSelection = selectedCount > 0;

  return (
    <div className="surface-card space-y-2.5 p-3">
      {/* Row 1: History, Selection, Transform Operations, Export */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1">
          <Button
            variant="ghost"
            size="sm"
            disabled={!canUndo}
            title="Undo (Ctrl+Z)"
            leftIcon={<Undo2 className="h-3.5 w-3.5" />}
            onClick={onUndo}
          >
            Undo
          </Button>
          <Button
            variant="ghost"
            size="sm"
            disabled={!canRedo}
            title="Redo (Ctrl+Shift+Z / Ctrl+Y)"
            leftIcon={<Redo2 className="h-3.5 w-3.5" />}
            onClick={onRedo}
          >
            Redo
          </Button>

          <div className="mx-1 h-4 w-px bg-[var(--border-subtle)]" />

          <Button
            variant="ghost"
            size="sm"
            leftIcon={<CheckSquare className="h-3.5 w-3.5" />}
            onClick={onSelectAll}
          >
            All
          </Button>
          <Button
            variant="ghost"
            size="sm"
            leftIcon={<Square className="h-3.5 w-3.5" />}
            onClick={onDeselectAll}
          >
            None
          </Button>
          <Button
            variant="ghost"
            size="sm"
            leftIcon={<Layers className="h-3.5 w-3.5" />}
            onClick={onInvertSelection}
          >
            Invert
          </Button>

          <div className="mx-1 h-4 w-px bg-[var(--border-subtle)]" />

          <Button
            variant="ghost"
            size="sm"
            disabled={totalPages === 0}
            title={
              hasSelection
                ? 'Rotate selected pages 90° CCW'
                : 'Rotate all pages 90° CCW'
            }
            leftIcon={<RotateCcw className="h-3.5 w-3.5" />}
            onClick={() => onRotateSelectedOrAll(270, !hasSelection)}
          >
            {hasSelection ? 'CCW 90°' : 'All CCW'}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            disabled={totalPages === 0}
            title={
              hasSelection
                ? 'Rotate selected pages 90° CW'
                : 'Rotate all pages 90° CW'
            }
            leftIcon={<RotateCw className="h-3.5 w-3.5" />}
            onClick={() => onRotateSelectedOrAll(90, !hasSelection)}
          >
            {hasSelection ? 'CW 90°' : 'All CW'}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            disabled={totalPages === 0}
            title={
              hasSelection
                ? 'Rotate selected pages 180°'
                : 'Rotate all pages 180°'
            }
            onClick={() => onRotateSelectedOrAll(180, !hasSelection)}
          >
            180°
          </Button>

          <div className="mx-1 h-4 w-px bg-[var(--border-subtle)]" />

          <Button
            variant="ghost"
            size="sm"
            disabled={!hasSelection}
            leftIcon={<CopyPlus className="h-3.5 w-3.5" />}
            onClick={() => onDuplicateSelected('after')}
          >
            Duplicate
          </Button>
          <Button
            variant="ghost"
            size="sm"
            disabled={!hasSelection}
            onClick={() => onDuplicateSelected('end')}
          >
            Dup to End
          </Button>
          <Button
            variant="ghost"
            size="sm"
            disabled={!hasSelection}
            leftIcon={<Trash2 className="h-3.5 w-3.5" />}
            onClick={onDeleteSelected}
          >
            Delete
          </Button>

          {deletedPages.length > 0 ? (
            <div className="relative" ref={restoreRef}>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setRestoreOpen((v) => !v)}
              >
                Restore Deleted ({deletedPages.length})
              </Button>

              {restoreOpen ? (
                <div className="absolute left-0 z-40 mt-1.5 w-64 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-card)] p-2 shadow-[var(--shadow-elevated)]">
                  <div className="mb-2 flex items-center justify-between px-1 text-xs">
                    <span className="font-semibold text-[var(--text-primary)]">
                      Deleted Pages
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        onRestoreAllDeleted();
                        setRestoreOpen(false);
                      }}
                      className="font-medium text-[var(--accent-primary)] hover:underline"
                    >
                      Restore all
                    </button>
                  </div>
                  <div className="max-h-48 space-y-1 overflow-y-auto">
                    {deletedPages.map((entry) => (
                      <div
                        key={entry.page.id}
                        className="flex items-center justify-between rounded px-2 py-1 text-xs hover:bg-[var(--bg-elevated)]"
                      >
                        <span className="font-mono-tabular text-[var(--text-secondary)]">
                          Orig. p. {entry.page.originalPageNumber}
                        </span>
                        <button
                          type="button"
                          onClick={() => onRestoreDeletedPage(entry.page.id)}
                          className="font-medium text-[var(--accent-primary)] hover:underline"
                        >
                          Restore
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="ghost"
            size="sm"
            onClick={onResetAllChanges}
          >
            Reset
          </Button>
          <Button
            variant="secondary"
            size="sm"
            disabled={totalPages === 0}
            leftIcon={<Eye className="h-3.5 w-3.5" />}
            onClick={onOpenPreview}
          >
            Preview Changes
          </Button>
          <Button
            variant="primary"
            size="sm"
            disabled={totalPages === 0}
            leftIcon={<Download className="h-3.5 w-3.5" />}
            onClick={onOpenExport}
          >
            Export PDF ({totalPages})
          </Button>
        </div>
      </div>

      {/* Row 2: View Mode, Thumbnail Zoom, Search/Navigate Page */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] pt-2.5 text-xs">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-secondary)] p-0.5">
            <button
              type="button"
              onClick={() => onChangeView('grid')}
              className={`inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] px-2.5 py-1 text-xs font-medium transition-colors ${
                activeView === 'grid'
                  ? 'bg-[var(--accent-primary)] text-white'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              <span>Grid</span>
            </button>
            <button
              type="button"
              onClick={() => onChangeView('list')}
              className={`inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] px-2.5 py-1 text-xs font-medium transition-colors ${
                activeView === 'list'
                  ? 'bg-[var(--accent-primary)] text-white'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <LayoutList className="h-3.5 w-3.5" />
              <span>List</span>
            </button>
          </div>

          {activeView === 'grid' ? (
            <label className="flex items-center gap-2 text-[var(--text-secondary)]">
              <span className="whitespace-nowrap">Thumb Size</span>
              <input
                type="range"
                min={120}
                max={260}
                step={12}
                value={thumbnailSize}
                onChange={(e) => onChangeThumbnailSize(Number(e.target.value))}
                className="w-24 accent-[var(--accent-primary)]"
              />
              <span className="font-mono-tabular w-10 text-[11px] text-[var(--text-muted)]">
                {thumbnailSize}px
              </span>
            </label>
          ) : null}
        </div>

        <div className="flex items-center gap-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
            <input
              type="text"
              value={searchPageQuery}
              onChange={(e) => onChangeSearchQuery(e.target.value)}
              placeholder="Find page #..."
              aria-label="Filter or jump to page number"
              className="h-8 w-36 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] pl-8 pr-2.5 font-mono-tabular text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none"
            />
          </div>

          <span className="font-mono-tabular text-[var(--text-secondary)]">
            {selectedCount} selected
          </span>
        </div>
      </div>
    </div>
  );
};
