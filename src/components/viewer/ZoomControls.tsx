import React from 'react';
import {
  Maximize,
  MoveHorizontal,
  Scan,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { MAX_ZOOM_SCALE, MIN_ZOOM_SCALE } from '@/src/stores';
import type { ZoomMode } from '@/src/types';

interface ZoomControlsProps {
  scale: number;
  zoomMode: ZoomMode;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onSelectScale: (scale: number) => void;
  onSelectZoomMode: (mode: ZoomMode) => void;
}

const ZOOM_PRESETS = [0.5, 0.75, 1, 1.25, 1.5, 2, 2.5];

export const ZoomControls: React.FC<ZoomControlsProps> = ({
  scale,
  zoomMode,
  onZoomIn,
  onZoomOut,
  onSelectScale,
  onSelectZoomMode,
}) => {
  const percentage = Math.round(scale * 100);

  return (
    <div className="flex shrink-0 items-center gap-1">
      <button
        type="button"
        onClick={onZoomOut}
        disabled={scale <= MIN_ZOOM_SCALE}
        aria-label="Zoom out"
        title="Zoom out"
        className="flex h-8 w-8 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] disabled:opacity-40 disabled:pointer-events-none"
      >
        <ZoomOut className="h-4 w-4" />
      </button>

      <select
        aria-label="Zoom percentage"
        value={ZOOM_PRESETS.includes(Number(scale.toFixed(2))) ? String(Number(scale.toFixed(2))) : 'custom'}
        onChange={(e) => {
          const val = Number.parseFloat(e.target.value);
          if (Number.isFinite(val)) {
            onSelectScale(val);
          }
        }}
        className="h-7 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 font-mono-tabular text-xs font-medium text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
      >
        {!ZOOM_PRESETS.includes(Number(scale.toFixed(2))) ? (
          <option value="custom">{percentage}%</option>
        ) : null}
        {ZOOM_PRESETS.map((preset) => (
          <option key={preset} value={String(preset)}>
            {Math.round(preset * 100)}%
          </option>
        ))}
      </select>

      <button
        type="button"
        onClick={onZoomIn}
        disabled={scale >= MAX_ZOOM_SCALE}
        aria-label="Zoom in"
        title="Zoom in"
        className="flex h-8 w-8 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] disabled:opacity-40 disabled:pointer-events-none"
      >
        <ZoomIn className="h-4 w-4" />
      </button>

      <div className="mx-1 hidden h-4 w-px bg-[var(--border-subtle)] sm:block" />

      <button
        type="button"
        onClick={() => onSelectZoomMode('fit-width')}
        aria-label="Fit to width"
        title="Fit to width"
        aria-pressed={zoomMode === 'fit-width'}
        className={`hidden h-8 items-center gap-1.5 rounded-[var(--radius-sm)] px-2 text-xs font-medium transition-colors sm:inline-flex whitespace-nowrap ${
          zoomMode === 'fit-width'
            ? 'bg-[var(--accent-soft)] text-[var(--accent-primary)]'
            : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
        }`}
      >
        <MoveHorizontal className="h-3.5 w-3.5" />
        <span className="hidden md:inline">Fit Width</span>
      </button>

      <button
        type="button"
        onClick={() => onSelectZoomMode('fit-page')}
        aria-label="Fit to page"
        title="Fit to page"
        aria-pressed={zoomMode === 'fit-page'}
        className={`hidden h-8 items-center gap-1.5 rounded-[var(--radius-sm)] px-2 text-xs font-medium transition-colors sm:inline-flex whitespace-nowrap ${
          zoomMode === 'fit-page'
            ? 'bg-[var(--accent-soft)] text-[var(--accent-primary)]'
            : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
        }`}
      >
        <Maximize className="h-3.5 w-3.5" />
        <span className="hidden md:inline">Fit Page</span>
      </button>

      <button
        type="button"
        onClick={() => onSelectZoomMode('actual-size')}
        aria-label="Actual size (100%)"
        title="Actual size (100%)"
        aria-pressed={zoomMode === 'actual-size'}
        className={`hidden h-8 items-center gap-1.5 rounded-[var(--radius-sm)] px-2 text-xs font-medium transition-colors lg:inline-flex whitespace-nowrap ${
          zoomMode === 'actual-size'
            ? 'bg-[var(--accent-soft)] text-[var(--accent-primary)]'
            : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
        }`}
      >
        <Scan className="h-3.5 w-3.5" />
        <span>100%</span>
      </button>
    </div>
  );
};
