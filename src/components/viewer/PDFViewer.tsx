import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, X } from 'lucide-react';
import { DocumentTabs } from '@/src/components/document/DocumentTabs';
import { useDocumentImport } from '@/src/hooks/useDocumentImport';
import { usePDFDocument } from '@/src/hooks/usePDFDocument';
import {
  assessLargePdfWarning,
  closePdfDocument,
} from '@/src/services/pdf/pdfLoader';
import { useDocumentsStore, useViewerStore } from '@/src/stores';
import type { ZoomMode } from '@/src/types';
import { DocumentInfoPanel } from './DocumentInfoPanel';
import { PDFPage } from './PDFPage';
import { PDFToolbar } from './PDFToolbar';
import { ThumbnailSidebar } from './ThumbnailSidebar';

export const PDFViewer: React.FC = () => {
  const viewerRootRef = useRef<HTMLDivElement>(null);
  const { browseAndImport } = useDocumentImport();

  const documents = useDocumentsStore((s) => s.documents);
  const openTabs = useViewerStore((s) => s.openTabs);
  const activeDocId = useViewerStore((s) => s.activeDocId);
  const leftSidebarOpen = useViewerStore((s) => s.leftSidebarOpen);
  const rightInfoPanelOpen = useViewerStore((s) => s.rightInfoPanelOpen);
  const isFullscreen = useViewerStore((s) => s.isFullscreen);

  const closeTab = useViewerStore((s) => s.closeTab);
  const setCurrentPage = useViewerStore((s) => s.setCurrentPage);
  const setZoomMode = useViewerStore((s) => s.setZoomMode);
  const setScale = useViewerStore((s) => s.setScale);
  const zoomIn = useViewerStore((s) => s.zoomIn);
  const zoomOut = useViewerStore((s) => s.zoomOut);
  const toggleLeftSidebar = useViewerStore((s) => s.toggleLeftSidebar);
  const toggleRightInfoPanel = useViewerStore((s) => s.toggleRightInfoPanel);
  const setFullscreen = useViewerStore((s) => s.setFullscreen);

  const activeTab = openTabs.find((t) => t.docId === activeDocId);
  const activeDoc = documents.find((d) => d.id === activeDocId);

  const { pdfDoc, loading, progress, error } = usePDFDocument(activeDoc);
  const totalPages = pdfDoc?.numPages ?? activeDoc?.pageCount ?? 0;
  const [dismissedLargeDocId, setDismissedLargeDocId] = useState<string | null>(
    null
  );
  const largePdfWarning = activeDoc
    ? assessLargePdfWarning(activeDoc.sizeBytes, totalPages)
    : null;

  const handleResolvedScaleChange = useCallback(
    (resolvedScale: number) => {
      if (!activeTab) return;
      setZoomMode(activeTab.docId, activeTab.zoomMode, resolvedScale);
    },
    [activeTab, setZoomMode]
  );

  const handleSelectZoomMode = useCallback(
    (mode: ZoomMode) => {
      if (!activeTab) return;
      setZoomMode(activeTab.docId, mode);
    },
    [activeTab, setZoomMode]
  );

  const handleToggleFullscreen = useCallback(() => {
    const el = viewerRootRef.current;
    if (!el) return;

    if (!isFullscreen) {
      if (typeof el.requestFullscreen === 'function') {
        el.requestFullscreen()
          .then(() => setFullscreen(true))
          .catch(() => setFullscreen(true));
      } else {
        setFullscreen(true);
      }
    } else {
      if (document.fullscreenElement && typeof document.exitFullscreen === 'function') {
        document
          .exitFullscreen()
          .then(() => setFullscreen(false))
          .catch(() => setFullscreen(false));
      } else {
        setFullscreen(false);
      }
    }
  }, [isFullscreen, setFullscreen]);

  // Sync store if user exits native fullscreen with Escape
  useEffect(() => {
    const onFullscreenChange = () => {
      if (!document.fullscreenElement && isFullscreen) {
        setFullscreen(false);
      }
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () =>
      document.removeEventListener('fullscreenchange', onFullscreenChange);
  }, [isFullscreen, setFullscreen]);

  // Keyboard shortcuts for active viewer workspace
  useEffect(() => {
    if (!activeTab) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT')
      ) {
        return;
      }

      if (e.key === 'ArrowRight' || e.key === 'PageDown') {
        e.preventDefault();
        setCurrentPage(
          activeTab.docId,
          Math.min(totalPages || activeTab.currentPage, activeTab.currentPage + 1),
          totalPages
        );
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault();
        setCurrentPage(
          activeTab.docId,
          Math.max(1, activeTab.currentPage - 1),
          totalPages
        );
      } else if ((e.ctrlKey || e.metaKey) && (e.key === '=' || e.key === '+')) {
        e.preventDefault();
        zoomIn(activeTab.docId);
      } else if ((e.ctrlKey || e.metaKey) && e.key === '-') {
        e.preventDefault();
        zoomOut(activeTab.docId);
      } else if (e.key === 'Escape' && isFullscreen && !document.fullscreenElement) {
        setFullscreen(false);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeTab,
    isFullscreen,
    setCurrentPage,
    setFullscreen,
    totalPages,
    zoomIn,
    zoomOut,
  ]);

  if (!activeTab || !activeDoc) {
    return null;
  }

  return (
    <div
      ref={viewerRootRef}
      className={`flex flex-col overflow-hidden bg-[var(--bg-main)] ${
        isFullscreen && !document.fullscreenElement
          ? 'fixed inset-0 z-50 h-screen w-screen'
          : 'h-full min-h-[600px] rounded-[var(--radius-lg)] border border-[var(--border-subtle)]'
      }`}
    >
      <DocumentTabs onOpenFiles={() => void browseAndImport({ openInViewer: true })} />

      <PDFToolbar
        currentPage={activeTab.currentPage}
        totalPages={totalPages}
        scale={activeTab.scale}
        zoomMode={activeTab.zoomMode}
        leftSidebarOpen={leftSidebarOpen}
        rightInfoPanelOpen={rightInfoPanelOpen}
        isFullscreen={isFullscreen}
        onPageChange={(page) =>
          setCurrentPage(activeTab.docId, page, totalPages)
        }
        onZoomIn={() => zoomIn(activeTab.docId)}
        onZoomOut={() => zoomOut(activeTab.docId)}
        onSelectScale={(scale) => setScale(activeTab.docId, scale, 'custom')}
        onSelectZoomMode={handleSelectZoomMode}
        onToggleLeftSidebar={toggleLeftSidebar}
        onToggleRightInfoPanel={toggleRightInfoPanel}
        onToggleFullscreen={handleToggleFullscreen}
        onCloseDocument={() => {
          closeTab(activeTab.docId);
          void closePdfDocument(activeTab.docId);
        }}
      />

      {largePdfWarning?.isLarge &&
      dismissedLargeDocId !== activeDoc.id ? (
        <div className="flex items-center justify-between gap-3 border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 py-1.5 text-xs text-[var(--text-secondary)]">
          <div className="flex items-center gap-2 min-w-0">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[var(--warning-fg)]" />
            <span className="truncate">{largePdfWarning.advisory}</span>
          </div>
          <button
            type="button"
            onClick={() => setDismissedLargeDocId(activeDoc.id)}
            aria-label="Dismiss large PDF notice"
            className="rounded p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : null}

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <ThumbnailSidebar
          pdfDoc={pdfDoc}
          totalPages={totalPages}
          currentPage={activeTab.currentPage}
          open={leftSidebarOpen}
          onSelectPage={(page) =>
            setCurrentPage(activeTab.docId, page, totalPages)
          }
        />

        <PDFPage
          pdfDoc={pdfDoc}
          docLoading={loading}
          loadProgress={progress}
          loadError={error}
          currentPage={activeTab.currentPage}
          zoomMode={activeTab.zoomMode}
          scale={activeTab.scale}
          onResolvedScaleChange={handleResolvedScaleChange}
        />

        <DocumentInfoPanel
          document={activeDoc}
          open={rightInfoPanelOpen}
        />
      </div>
    </div>
  );
};
