import React from 'react';
import {
  Maximize2,
  Minimize2,
  PanelLeft,
  PanelRight,
  X,
} from 'lucide-react';
import type { ZoomMode } from '@/src/types';
import { PageNavigation } from './PageNavigation';
import { ZoomControls } from './ZoomControls';

interface PDFToolbarProps {
  currentPage: number;
  totalPages: number;
  scale: number;
  zoomMode: ZoomMode;
  leftSidebarOpen: boolean;
  rightInfoPanelOpen: boolean;
  isFullscreen: boolean;
  onPageChange: (page: number) => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onSelectScale: (scale: number) => void;
  onSelectZoomMode: (mode: ZoomMode) => void;
  onToggleLeftSidebar: () => void;
  onToggleRightInfoPanel: () => void;
  onToggleFullscreen: () => void;
  onCloseDocument: () => void;
}

export const PDFToolbar: React.FC<PDFToolbarProps> = ({
  currentPage,
  totalPages,
  scale,
  zoomMode,
  leftSidebarOpen,
  rightInfoPanelOpen,
  isFullscreen,
  onPageChange,
  onZoomIn,
  onZoomOut,
  onSelectScale,
  onSelectZoomMode,
  onToggleLeftSidebar,
  onToggleRightInfoPanel,
  onToggleFullscreen,
  onCloseDocument,
}) => {
  return (
    <div className="flex h-11 shrink-0 items-center justify-between gap-2 overflow-x-auto border-b border-[var(--border-subtle)] bg-[var(--bg-card)] px-3">
      {/* Left: Thumbnail sidebar toggle + Page navigation */}
      <div className="flex shrink-0 items-center gap-2">
        <button
          type="button"
          onClick={onToggleLeftSidebar}
          aria-label="Toggle thumbnail panel"
          title="Toggle thumbnail panel"
          aria-pressed={leftSidebarOpen}
          className={`flex h-8 w-8 items-center justify-center rounded-[var(--radius-sm)] transition-colors ${
            leftSidebarOpen
              ? 'bg-[var(--accent-soft)] text-[var(--accent-primary)]'
              : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
          }`}
        >
          <PanelLeft className="h-4 w-4" />
        </button>

        <div className="h-4 w-px bg-[var(--border-subtle)]" />

        <PageNavigation
          currentPage={currentPage}
          totalPages={totalPages}
          onPageChange={onPageChange}
        />
      </div>

      {/* Center: Zoom Controls */}
      <ZoomControls
        scale={scale}
        zoomMode={zoomMode}
        onZoomIn={onZoomIn}
        onZoomOut={onZoomOut}
        onSelectScale={onSelectScale}
        onSelectZoomMode={onSelectZoomMode}
      />

      {/* Right: Info panel, Fullscreen, Close */}
      <div className="flex shrink-0 items-center gap-1">
        <button
          type="button"
          onClick={onToggleRightInfoPanel}
          aria-label="Toggle document information panel"
          title="Toggle document information panel"
          aria-pressed={rightInfoPanelOpen}
          className={`flex h-8 w-8 items-center justify-center rounded-[var(--radius-sm)] transition-colors ${
            rightInfoPanelOpen
              ? 'bg-[var(--accent-soft)] text-[var(--accent-primary)]'
              : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
          }`}
        >
          <PanelRight className="h-4 w-4" />
        </button>

        <button
          type="button"
          onClick={onToggleFullscreen}
          aria-label={isFullscreen ? 'Exit full screen' : 'Full screen'}
          title={isFullscreen ? 'Exit full screen' : 'Full screen'}
          className="flex h-8 w-8 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
        >
          {isFullscreen ? (
            <Minimize2 className="h-4 w-4" />
          ) : (
            <Maximize2 className="h-4 w-4" />
          )}
        </button>

        <div className="mx-0.5 h-4 w-px bg-[var(--border-subtle)]" />

        <button
          type="button"
          onClick={onCloseDocument}
          aria-label="Close document"
          title="Close document"
          className="flex h-8 w-8 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-secondary)] transition-colors hover:bg-red-500/10 hover:text-[var(--danger-fg)]"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
};
