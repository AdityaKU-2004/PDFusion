import React from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  MousePointer,
  Redo2,
  Search,
  ShieldCheck,
  SquareDashed,
  Trash2,
  Type,
  Undo2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { Button } from '@/src/components/ui/Button';
import type { RedactionToolMode } from '@/src/types';

interface RedactToolbarProps {
  activeTool: RedactionToolMode;
  onSelectTool: (tool: RedactionToolMode) => void;
  activePage: number;
  pageCount: number;
  onChangePage: (page: number) => void;
  zoomScale: number;
  onChangeZoom: (scale: number) => void;
  isPreviewMode: boolean;
  onTogglePreview: () => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  regionCount: number;
  onClearAll: () => void;
  onApplyClick: () => void;
  isProcessing: boolean;
}

const TOOL_OPTIONS: Array<{
  id: RedactionToolMode;
  label: string;
  icon: React.FC<{ className?: string }>;
  hint: string;
}> = [
  {
    id: 'select',
    label: 'Select',
    icon: MousePointer,
    hint: 'Select, move, or resize marked redactions',
  },
  {
    id: 'rectangle',
    label: 'Rectangle',
    icon: SquareDashed,
    hint: 'Click and drag to mark a rectangular region',
  },
  {
    id: 'text',
    label: 'Select Text',
    icon: Type,
    hint: 'Highlight text directly on the page to mark it',
  },
  {
    id: 'search',
    label: 'Search & Redact',
    icon: Search,
    hint: 'Search keywords across the document and queue matches',
  },
];

export const RedactToolbar: React.FC<RedactToolbarProps> = ({
  activeTool,
  onSelectTool,
  activePage,
  pageCount,
  onChangePage,
  zoomScale,
  onChangeZoom,
  isPreviewMode,
  onTogglePreview,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  regionCount,
  onClearAll,
  onApplyClick,
  isProcessing,
}) => {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-2">
      {/* Tool Mode Segmented Bar */}
      <div className="flex flex-wrap items-center gap-1 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-1">
        {TOOL_OPTIONS.map((tool) => {
          const Icon = tool.icon;
          const active = activeTool === tool.id;
          return (
            <button
              key={tool.id}
              type="button"
              title={tool.hint}
              onClick={() => onSelectTool(tool.id)}
              className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[var(--radius-sm)] px-2.5 py-1.5 text-xs font-medium transition-colors ${
                active
                  ? 'bg-[var(--accent-primary)] text-white shadow-xs'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg-card)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" />
              <span>{tool.label}</span>
            </button>
          );
        })}
      </div>

      {/* Page Navigation + Zoom */}
      <div className="flex items-center gap-2">
        <div className="flex items-center rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-0.5 text-xs tabular-nums">
          <button
            type="button"
            disabled={activePage <= 1}
            onClick={() => onChangePage(activePage - 1)}
            aria-label="Previous page"
            className="flex h-7 w-7 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-card)] hover:text-[var(--text-primary)] disabled:opacity-40"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </button>
          <span className="px-2 font-mono-tabular text-[var(--text-primary)]">
            {activePage} / {pageCount}
          </span>
          <button
            type="button"
            disabled={activePage >= pageCount}
            onClick={() => onChangePage(activePage + 1)}
            aria-label="Next page"
            className="flex h-7 w-7 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-card)] hover:text-[var(--text-primary)] disabled:opacity-40"
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="flex items-center rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-0.5 text-xs tabular-nums">
          <button
            type="button"
            disabled={zoomScale <= 0.5}
            onClick={() => onChangeZoom(zoomScale - 0.15)}
            aria-label="Zoom out"
            className="flex h-7 w-7 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-card)] hover:text-[var(--text-primary)] disabled:opacity-40"
          >
            <ZoomOut className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onChangeZoom(1.0)}
            title="Reset zoom to 100%"
            className="px-2 font-mono-tabular text-[var(--text-primary)] hover:text-[var(--accent-primary)]"
          >
            {Math.round(zoomScale * 100)}%
          </button>
          <button
            type="button"
            disabled={zoomScale >= 2.6}
            onClick={() => onChangeZoom(zoomScale + 0.15)}
            aria-label="Zoom in"
            className="flex h-7 w-7 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-card)] hover:text-[var(--text-primary)] disabled:opacity-40"
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Undo / Redo / Preview / Apply */}
      <div className="flex flex-wrap items-center gap-1.5">
        <div className="flex items-center gap-0.5 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-0.5">
          <button
            type="button"
            disabled={!canUndo}
            onClick={onUndo}
            title="Undo (Ctrl+Z)"
            aria-label="Undo"
            className="flex h-7 w-7 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-card)] hover:text-[var(--text-primary)] disabled:opacity-40"
          >
            <Undo2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={!canRedo}
            onClick={onRedo}
            title="Redo (Ctrl+Y)"
            aria-label="Redo"
            className="flex h-7 w-7 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-card)] hover:text-[var(--text-primary)] disabled:opacity-40"
          >
            <Redo2 className="h-3.5 w-3.5" />
          </button>
        </div>

        <Button
          variant={isPreviewMode ? 'primary' : 'secondary'}
          size="sm"
          leftIcon={
            isPreviewMode ? (
              <Eye className="h-3.5 w-3.5" />
            ) : (
              <EyeOff className="h-3.5 w-3.5" />
            )
          }
          onClick={onTogglePreview}
        >
          {isPreviewMode ? 'Preview On' : 'Preview'}
        </Button>

        {regionCount > 0 ? (
          <Button
            variant="ghost"
            size="sm"
            leftIcon={<Trash2 className="h-3.5 w-3.5" />}
            onClick={onClearAll}
            disabled={isProcessing}
          >
            Clear
          </Button>
        ) : null}

        <Button
          variant="primary"
          size="sm"
          leftIcon={<ShieldCheck className="h-3.5 w-3.5" />}
          onClick={onApplyClick}
          disabled={regionCount === 0 || isProcessing}
          className="bg-[#DC2626] hover:bg-[#B91C1C]"
        >
          Apply Redactions ({regionCount})
        </Button>
      </div>
    </div>
  );
};
