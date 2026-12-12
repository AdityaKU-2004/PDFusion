import React, { useCallback, useEffect, useState } from 'react';
import {
  FilePlus2,
  FolderOpen,
  RefreshCw,
  ShieldOff,
  UploadCloud,
} from 'lucide-react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { useNavigate } from 'react-router-dom';
import { PasswordDialog } from '@/src/components/dialogs/PasswordDialog';
import { RedactExportDialog } from '@/src/components/redact/RedactExportDialog';
import { RedactPageCanvas } from '@/src/components/redact/RedactPageCanvas';
import { RedactPropertiesPanel } from '@/src/components/redact/RedactPropertiesPanel';
import { RedactSearchDrawer } from '@/src/components/redact/RedactSearchDrawer';
import { RedactThumbSidebar } from '@/src/components/redact/RedactThumbSidebar';
import { RedactToolbar } from '@/src/components/redact/RedactToolbar';
import { Button } from '@/src/components/ui/Button';
import { ConfirmModal } from '@/src/components/ui/ConfirmModal';
import { useSinglePdfWorkspace } from '@/src/hooks/useSinglePdfWorkspace';
import { importTauriPdfPaths } from '@/src/services/document/documentService';
import { searchPdfTextLocal } from '@/src/services/pdf/redactionService';
import { isTauriRuntime } from '@/src/services/tauriBridge';
import {
  useDocumentsStore,
  useRedactionStore,
  useUIStore,
  useViewerStore,
} from '@/src/stores';
import type { RedactionSearchMatch } from '@/src/types';
import { formatFileSize } from '@/src/utils/format';
import type { VisualRect } from '@/src/utils/redactionCoordinates';

export const RedactPdfPage: React.FC = () => {
  const navigate = useNavigate();
  const documents = useDocumentsStore((s) => s.documents);
  const upsertDocuments = useDocumentsStore((s) => s.upsertDocuments);
  const openTab = useViewerStore((s) => s.openTab);
  const showToast = useUIStore((s) => s.showToast);

  const sourceDocument = useRedactionStore((s) => s.sourceDocument);
  const activePage = useRedactionStore((s) => s.activePage);
  const zoomScale = useRedactionStore((s) => s.zoomScale);
  const activeTool = useRedactionStore((s) => s.activeTool);
  const redactionRegions = useRedactionStore((s) => s.redactionRegions);
  const selectedRegionId = useRedactionStore((s) => s.selectedRegionId);
  const searchQuery = useRedactionStore((s) => s.searchQuery);
  const searchCaseSensitive = useRedactionStore((s) => s.searchCaseSensitive);
  const searchResults = useRedactionStore((s) => s.searchResults);
  const selectedSearchResults = useRedactionStore((s) => s.selectedSearchResults);
  const isSearching = useRedactionStore((s) => s.isSearching);
  const redactionAppearance = useRedactionStore((s) => s.redactionAppearance);
  const isPreviewMode = useRedactionStore((s) => s.isPreviewMode);
  const processingStatus = useRedactionStore((s) => s.processingStatus);
  const undoStack = useRedactionStore((s) => s.undoStack);
  const redoStack = useRedactionStore((s) => s.redoStack);

  const setSourceDocument = useRedactionStore((s) => s.setSourceDocument);
  const setActivePage = useRedactionStore((s) => s.setActivePage);
  const setZoomScale = useRedactionStore((s) => s.setZoomScale);
  const setActiveTool = useRedactionStore((s) => s.setActiveTool);
  const addRedactionRegion = useRedactionStore((s) => s.addRedactionRegion);
  const addRedactionRegionsBatch = useRedactionStore(
    (s) => s.addRedactionRegionsBatch
  );
  const updateRedactionRegion = useRedactionStore((s) => s.updateRedactionRegion);
  const removeRedactionRegion = useRedactionStore((s) => s.removeRedactionRegion);
  const selectRegion = useRedactionStore((s) => s.selectRegion);
  const clearRedactions = useRedactionStore((s) => s.clearRedactions);
  const setSearchQuery = useRedactionStore((s) => s.setSearchQuery);
  const setSearchCaseSensitive = useRedactionStore(
    (s) => s.setSearchCaseSensitive
  );
  const setSearchResults = useRedactionStore((s) => s.setSearchResults);
  const setIsSearching = useRedactionStore((s) => s.setIsSearching);
  const toggleSearchMatchSelection = useRedactionStore(
    (s) => s.toggleSearchMatchSelection
  );
  const selectSearchResults = useRedactionStore((s) => s.selectSearchResults);
  const addSelectedSearchMatchesToQueue = useRedactionStore(
    (s) => s.addSelectedSearchMatchesToQueue
  );
  const setRedactionAppearance = useRedactionStore((s) => s.setRedactionAppearance);
  const previewRedactions = useRedactionStore((s) => s.previewRedactions);
  const undo = useRedactionStore((s) => s.undo);
  const redo = useRedactionStore((s) => s.redo);
  const resetWorkspace = useRedactionStore((s) => s.resetWorkspace);

  const [leftCollapsed, setLeftCollapsed] = useState(false);
  const [rightCollapsed, setRightCollapsed] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const [dragHover, setDragHover] = useState(false);

  const handleDocumentSelected = useCallback(
    async (
      record: Parameters<typeof setSourceDocument>[0],
      _proxy: PDFDocumentProxy,
      password?: string
    ) => {
      setSourceDocument(record, {}, password);
    },
    [setSourceDocument]
  );

  const {
    pdfProxy,
    passwordPrompt,
    pickSinglePdf,
    importBrowserFile,
    importTauriPath,
    selectExistingLibraryDoc,
    submitPassword,
    cancelPassword,
  } = useSinglePdfWorkspace({
    currentDocumentId: sourceDocument?.documentId ?? null,
    sessionPassword: sourceDocument?.sessionPassword,
    onDocumentSelected: handleDocumentSelected,
  });

  // Tauri native drag-and-drop support directly on Redact PDF route
  useEffect(() => {
    if (!isTauriRuntime()) return;
    let active = true;
    let unlisten: (() => void) | undefined;

    void import('@tauri-apps/api/webviewWindow')
      .then(({ getCurrentWebviewWindow }) =>
        getCurrentWebviewWindow().onDragDropEvent((event) => {
          if (!active) return;
          if (event.payload.type === 'enter' || event.payload.type === 'over') {
            setDragHover(true);
          } else if (event.payload.type === 'leave') {
            setDragHover(false);
          } else if (event.payload.type === 'drop') {
            setDragHover(false);
            const paths = event.payload.paths;
            if (paths && paths.length > 0) {
              void importTauriPath(paths);
            }
          }
        })
      )
      .then((fn) => {
        if (active) unlisten = fn;
        else fn();
      })
      .catch(() => {});

    return () => {
      active = false;
      unlisten?.();
    };
  }, [importTauriPath]);

  // Keyboard shortcuts for Undo / Redo / Delete Selected Redaction
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.isContentEditable;
      if (inInput) return;

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        redo();
      } else if (
        (e.key === 'Delete' || e.key === 'Backspace') &&
        selectedRegionId
      ) {
        e.preventDefault();
        removeRedactionRegion(selectedRegionId);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [redo, removeRedactionRegion, selectedRegionId, undo]);

  const handleRunSearch = async () => {
    if (!sourceDocument || !searchQuery.trim()) return;
    setIsSearching(true);
    try {
      const matches = await searchPdfTextLocal(
        sourceDocument.filePath,
        searchQuery,
        searchCaseSensitive,
        pdfProxy,
        sourceDocument.sessionPassword
      );
      setSearchResults(matches);
      if (matches.length === 0) {
        showToast('No matching text found in this document.', 'info');
      } else {
        setActivePage(matches[0].pageNumber);
      }
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'PDF search failed.',
        'info'
      );
    } finally {
      setIsSearching(false);
    }
  };

  const handleJumpToMatch = (match: RedactionSearchMatch) => {
    setActivePage(match.pageNumber);
  };

  const handleQueueMatches = () => {
    const added = addSelectedSearchMatchesToQueue();
    if (added > 0) {
      showToast(
        `Added ${added} redaction region${added === 1 ? '' : 's'} to queue.`,
        'success'
      );
    }
  };

  const handleAddRegion = useCallback(
    (
      rect: VisualRect,
      sourceType: 'rectangle' | 'text',
      selectedText?: string
    ) => {
      addRedactionRegion({
        pageNumber: activePage,
        x: rect.x,
        y: rect.y,
        width: rect.width,
        height: rect.height,
        sourceType,
        selectedText,
      });
    },
    [activePage, addRedactionRegion]
  );

  const handleAddRegionsBatch = useCallback(
    (rects: VisualRect[], sourceType: 'text', selectedText?: string) => {
      addRedactionRegionsBatch(
        rects.map((rect) => ({
          pageNumber: activePage,
          x: rect.x,
          y: rect.y,
          width: rect.width,
          height: rect.height,
          sourceType,
          selectedText,
        })),
        'Mark selected text for redaction'
      );
    },
    [activePage, addRedactionRegionsBatch]
  );

  const handleOpenGeneratedPdf = async (filePath: string) => {
    const existing = documents.find((d) => d.filePath === filePath);
    if (existing) {
      openTab(existing.id);
      navigate('/viewer');
      return;
    }

    if (!isTauriRuntime()) return;
    const outcome = await importTauriPdfPaths([filePath], documents);
    if (outcome.imported.length > 0) {
      upsertDocuments(outcome.imported);
      openTab(outcome.imported[0].id);
      navigate('/viewer');
    }
  };

  const selectedRegion =
    redactionRegions.find((r) => r.id === selectedRegionId) ?? null;
  const isProcessing =
    processingStatus !== 'idle' &&
    processingStatus !== 'completed' &&
    processingStatus !== 'error' &&
    processingStatus !== 'cancelled';

  const readyLibraryDocs = documents.filter(
    (d) => d.loadingStatus === 'ready' || d.validationStatus === 'valid'
  );

  return (
    <div
      onDragOver={(e) => {
        if (Array.from(e.dataTransfer.types).includes('Files')) {
          e.preventDefault();
          setDragHover(true);
        }
      }}
      onDragLeave={() => setDragHover(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragHover(false);
        const files = Array.from(e.dataTransfer.files);
        if (files.length > 0) {
          void importBrowserFile(files);
        }
      }}
      className="relative flex h-[calc(100vh-4rem)] flex-col overflow-hidden"
    >
      {/* Header Bar */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-5 py-3.5">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[#DC2626]/10 text-[#DC2626] dark:text-[#F87171]">
            <ShieldOff className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-lg font-semibold tracking-tight text-[var(--text-primary)]">
              Redact PDF
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Securely remove sensitive information from your PDF documents.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {sourceDocument ? (
            <>
              <span className="hidden font-mono-tabular text-xs text-[var(--text-muted)] md:inline">
                {sourceDocument.name} · {sourceDocument.pageCount} pages ·{' '}
                {formatFileSize(sourceDocument.sizeBytes)}
              </span>
              <Button
                variant="secondary"
                size="sm"
                leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
                onClick={() => void pickSinglePdf()}
              >
                Replace PDF
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => resetWorkspace()}
              >
                Close
              </Button>
            </>
          ) : (
            <Button
              variant="primary"
              size="sm"
              leftIcon={<FilePlus2 className="h-3.5 w-3.5" />}
              onClick={() => void pickSinglePdf()}
            >
              Browse PDF
            </Button>
          )}
        </div>
      </div>

      {/* Empty State or Three-Column Redaction Workspace */}
      {!sourceDocument ? (
        <div className="flex-1 overflow-y-auto p-6">
          <div className="mx-auto max-w-4xl space-y-6">
            <section
              onClick={() => void pickSinglePdf()}
              onDragOver={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setDragHover(true);
              }}
              onDragLeave={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setDragHover(false);
              }}
              onDrop={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setDragHover(false);
                const files = Array.from(e.dataTransfer.files);
                if (files.length > 0) {
                  void importBrowserFile(files);
                }
              }}
              className="surface-card group flex cursor-pointer flex-col items-center justify-center border-2 border-dashed border-[var(--border-strong)] px-6 py-16 text-center transition-colors hover:border-[var(--accent-primary)] hover:bg-[var(--accent-soft)]/30"
            >
              <div className="flex h-14 w-14 items-center justify-center rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--accent-soft)] text-[var(--accent-primary)] transition-transform duration-150 group-hover:scale-105">
                <UploadCloud className="h-7 w-7" />
              </div>
              <h3 className="mt-4 text-base font-semibold text-[var(--text-primary)]">
                Drop a PDF to redact sensitive content
              </h3>
              <p className="mt-1.5 max-w-md text-xs leading-relaxed text-[var(--text-secondary)]">
                Select or drop a local PDF file. Original documents remain untouched; permanent removal runs offline in Rust.
              </p>
              <Button
                variant="primary"
                size="md"
                className="mt-5"
                leftIcon={<FilePlus2 className="h-4 w-4" />}
                onClick={(e) => {
                  e.stopPropagation();
                  void pickSinglePdf();
                }}
              >
                Browse PDF File
              </Button>
            </section>

            {readyLibraryDocs.length > 0 ? (
              <section className="surface-card p-5">
                <div className="mb-3 flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                    Or Open from Imported Session Documents
                  </h3>
                  <span className="text-xs text-[var(--text-muted)] tabular-nums">
                    {readyLibraryDocs.length} available
                  </span>
                </div>
                <div className="grid gap-2.5 sm:grid-cols-2">
                  {readyLibraryDocs.slice(0, 6).map((doc) => (
                    <button
                      key={doc.id}
                      type="button"
                      onClick={() => void selectExistingLibraryDoc(doc)}
                      className="flex items-center justify-between gap-3 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3.5 py-2.5 text-left transition-colors hover:border-[var(--accent-primary)] hover:bg-[var(--bg-card)]"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-[var(--text-primary)]">
                          {doc.name}
                        </p>
                        <p className="mt-0.5 text-[11px] text-[var(--text-muted)] tabular-nums">
                          {doc.pageCount} pages · {formatFileSize(doc.sizeBytes)}
                        </p>
                      </div>
                      <FolderOpen className="h-4 w-4 shrink-0 text-[var(--text-secondary)]" />
                    </button>
                  ))}
                </div>
              </section>
            ) : null}
          </div>
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 overflow-hidden">
          {/* Left Thumbnails Sidebar */}
          <RedactThumbSidebar
            pdfProxy={pdfProxy}
            documentId={sourceDocument.documentId}
            pageCount={sourceDocument.pageCount}
            activePage={activePage}
            regions={redactionRegions}
            collapsed={leftCollapsed}
            onToggleCollapse={() => setLeftCollapsed((v) => !v)}
            onSelectPage={(p) => setActivePage(p)}
          />

          {/* Center Canvas & Selection Tools */}
          <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
            <RedactToolbar
              activeTool={activeTool}
              onSelectTool={setActiveTool}
              activePage={activePage}
              pageCount={sourceDocument.pageCount}
              onChangePage={setActivePage}
              zoomScale={zoomScale}
              onChangeZoom={setZoomScale}
              isPreviewMode={isPreviewMode}
              onTogglePreview={() => previewRedactions()}
              canUndo={undoStack.length > 0}
              canRedo={redoStack.length > 0}
              onUndo={undo}
              onRedo={redo}
              regionCount={redactionRegions.length}
              onClearAll={() => setConfirmClearOpen(true)}
              onApplyClick={() => setExportOpen(true)}
              isProcessing={isProcessing}
            />

            {activeTool === 'search' ? (
              <RedactSearchDrawer
                query={searchQuery}
                caseSensitive={searchCaseSensitive}
                isSearching={isSearching}
                results={searchResults}
                selectedIds={selectedSearchResults}
                onQueryChange={setSearchQuery}
                onToggleCaseSensitive={setSearchCaseSensitive}
                onRunSearch={() => void handleRunSearch()}
                onToggleMatch={toggleSearchMatchSelection}
                onSelectAll={() =>
                  selectSearchResults(searchResults.map((m) => m.id))
                }
                onDeselectAll={() => selectSearchResults([])}
                onJumpToMatch={handleJumpToMatch}
                onQueueSelected={handleQueueMatches}
              />
            ) : null}

            {pdfProxy ? (
              <RedactPageCanvas
                pdfProxy={pdfProxy}
                pageNumber={activePage}
                zoomScale={zoomScale}
                activeTool={activeTool}
                regions={redactionRegions}
                selectedRegionId={selectedRegionId}
                isPreviewMode={isPreviewMode}
                onSelectRegion={selectRegion}
                onAddRegion={handleAddRegion}
                onAddRegionsBatch={handleAddRegionsBatch}
                onUpdateRegion={updateRedactionRegion}
                onRemoveRegion={removeRedactionRegion}
              />
            ) : (
              <div className="flex flex-1 items-center justify-center bg-[var(--bg-main)] p-6 text-sm text-[var(--text-secondary)]">
                Loading PDF pages locally...
              </div>
            )}
          </div>

          {/* Right Properties & Appearance Panel */}
          <RedactPropertiesPanel
            collapsed={rightCollapsed}
            onToggleCollapse={() => setRightCollapsed((v) => !v)}
            regions={redactionRegions}
            selectedRegion={selectedRegion}
            appearance={redactionAppearance}
            onSelectRegion={(id) => selectRegion(id)}
            onUpdateRegion={(id, patch) => updateRedactionRegion(id, patch, true)}
            onRemoveRegion={removeRedactionRegion}
            onChangeAppearance={setRedactionAppearance}
          />
        </div>
      )}

      {/* Drag Overlay */}
      {dragHover ? (
        <div className="pointer-events-none absolute inset-0 z-40 flex items-center justify-center bg-black/45 backdrop-blur-[2px]">
          <div className="surface-card border-2 border-dashed border-[var(--accent-primary)] px-8 py-6 text-center">
            <p className="text-sm font-semibold text-[var(--text-primary)]">
              Drop PDF to open in Redact PDF
            </p>
          </div>
        </div>
      ) : null}

      {/* Pre-Export Warning, 9-Stage Progress, & Mandatory Verification Modal */}
      <RedactExportDialog
        open={exportOpen}
        pdfProxy={pdfProxy}
        onClose={() => setExportOpen(false)}
        onOpenGeneratedPdf={handleOpenGeneratedPdf}
      />

      {/* Confirm Clear All Pending Redactions */}
      <ConfirmModal
        open={confirmClearOpen}
        title="Clear All Pending Redactions?"
        description={`Remove all ${redactionRegions.length} queued redaction regions from the workspace? You can still undo this action.`}
        confirmLabel="Clear All"
        onConfirm={() => {
          clearRedactions();
          setConfirmClearOpen(false);
        }}
        onCancel={() => setConfirmClearOpen(false)}
      />

      {/* Password Dialog for Encrypted Source PDFs */}
      <PasswordDialog
        prompt={passwordPrompt}
        onSubmit={submitPassword}
        onCancel={cancelPassword}
      />
    </div>
  );
};
