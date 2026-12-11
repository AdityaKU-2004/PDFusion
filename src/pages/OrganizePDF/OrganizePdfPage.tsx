import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  rectSortingStrategy,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import {
  FilePlus2,
  FileText,
  FileUp,
  Layers,
  RefreshCw,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { PasswordDialog } from '@/src/components/dialogs/PasswordDialog';
import { OrganizeExportDialog } from '@/src/components/organize/OrganizeExportDialog';
import { OrganizePageCard } from '@/src/components/organize/OrganizePageCard';
import { OrganizePreviewModal } from '@/src/components/organize/OrganizePreviewModal';
import { OrganizeToolbar } from '@/src/components/organize/OrganizeToolbar';
import { Button } from '@/src/components/ui/Button';
import { ConfirmModal } from '@/src/components/ui/ConfirmModal';
import { useSinglePdfWorkspace } from '@/src/hooks/useSinglePdfWorkspace';
import { importTauriPdfPaths } from '@/src/services/document/documentService';
import { fetchSourcePageRotationsBackend } from '@/src/services/pdf/organizeService';
import { extractPageBaseRotations } from '@/src/services/pdf/thumbnailService';
import { isTauriRuntime } from '@/src/services/tauriBridge';
import {
  useDocumentsStore,
  useOrganizeStore,
  useUIStore,
  useViewerStore,
} from '@/src/stores';
import type { RotationAngle } from '@/src/types';
import { formatFileSize } from '@/src/utils/format';

export const OrganizePdfPage: React.FC = () => {
  const navigate = useNavigate();
  const libraryDocuments = useDocumentsStore((s) => s.documents);
  const upsertDocuments = useDocumentsStore((s) => s.upsertDocuments);
  const openTab = useViewerStore((s) => s.openTab);
  const showToast = useUIStore((s) => s.showToast);

  const sourceDocument = useOrganizeStore((s) => s.sourceDocument);
  const orderedPages = useOrganizeStore((s) => s.orderedPages);
  const selectedPageIds = useOrganizeStore((s) => s.selectedPageIds);
  const deletedPages = useOrganizeStore((s) => s.deletedPages);
  const undoStack = useOrganizeStore((s) => s.undoStack);
  const redoStack = useOrganizeStore((s) => s.redoStack);
  const activeView = useOrganizeStore((s) => s.activeView);
  const thumbnailSize = useOrganizeStore((s) => s.thumbnailSize);
  const searchPageQuery = useOrganizeStore((s) => s.searchPageQuery);

  const setSourceDocument = useOrganizeStore((s) => s.setSourceDocument);
  const selectPage = useOrganizeStore((s) => s.selectPage);
  const selectAllPages = useOrganizeStore((s) => s.selectAllPages);
  const deselectAllPages = useOrganizeStore((s) => s.deselectAllPages);
  const invertSelection = useOrganizeStore((s) => s.invertSelection);
  const setActiveView = useOrganizeStore((s) => s.setActiveView);
  const setThumbnailSize = useOrganizeStore((s) => s.setThumbnailSize);
  const setSearchPageQuery = useOrganizeStore((s) => s.setSearchPageQuery);
  const reorderPages = useOrganizeStore((s) => s.reorderPages);
  const movePageToIndex = useOrganizeStore((s) => s.movePageToIndex);
  const rotatePages = useOrganizeStore((s) => s.rotatePages);
  const rotateAllPages = useOrganizeStore((s) => s.rotateAllPages);
  const deletePages = useOrganizeStore((s) => s.deletePages);
  const duplicatePages = useOrganizeStore((s) => s.duplicatePages);
  const restoreDeletedPage = useOrganizeStore((s) => s.restoreDeletedPage);
  const restoreAllDeletedPages = useOrganizeStore(
    (s) => s.restoreAllDeletedPages
  );
  const undo = useOrganizeStore((s) => s.undo);
  const redo = useOrganizeStore((s) => s.redo);
  const clearChanges = useOrganizeStore((s) => s.clearChanges);
  const resetOrganizeStatus = useOrganizeStore((s) => s.resetOrganizeStatus);
  const clearWorkspace = useOrganizeStore((s) => s.clearWorkspace);

  const [activeDragId, setActiveDragId] = useState<string | null>(null);
  const [exportDialogOpen, setExportDialogOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewStartIdx, setPreviewStartIdx] = useState(0);
  const [pendingBulkDeleteIds, setPendingBulkDeleteIds] = useState<
    string[] | null
  >(null);
  const [osDropActive, setOsDropActive] = useState(false);
  const osDropCounterRef = useRef(0);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 6,
      },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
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
    onDocumentSelected: useCallback(
      async (record, proxy, password) => {
        const rotationsFromRust =
          record.sourceKind === 'tauri-path'
            ? await fetchSourcePageRotationsBackend(record.filePath, password)
            : null;
        const baseRotations =
          rotationsFromRust ?? (await extractPageBaseRotations(proxy));
        setSourceDocument(record, baseRotations, password);
      },
      [setSourceDocument]
    ),
  });

  // Keyboard shortcuts for Undo (Ctrl/Cmd+Z) and Redo (Ctrl/Cmd+Shift+Z or Ctrl/Cmd+Y)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!sourceDocument || exportDialogOpen || previewOpen) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }

      const mod = e.ctrlKey || e.metaKey;
      if (!mod) return;

      const key = e.key.toLowerCase();
      if (key === 'z' && !e.shiftKey) {
        e.preventDefault();
        undo();
      } else if ((key === 'z' && e.shiftKey) || key === 'y') {
        e.preventDefault();
        redo();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [exportDialogOpen, previewOpen, redo, sourceDocument, undo]);

  // OS drag-and-drop scoped to Organize PDF page
  useEffect(() => {
    const hasFiles = (e: DragEvent): boolean => {
      if (!e.dataTransfer) return false;
      return Array.from(e.dataTransfer.types).includes('Files');
    };

    const onDragEnter = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      osDropCounterRef.current += 1;
      setOsDropActive(true);
    };

    const onDragOver = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
    };

    const onDragLeave = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      osDropCounterRef.current = Math.max(0, osDropCounterRef.current - 1);
      if (osDropCounterRef.current === 0) setOsDropActive(false);
    };

    const onDrop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      osDropCounterRef.current = 0;
      setOsDropActive(false);
      const files = e.dataTransfer ? Array.from(e.dataTransfer.files) : [];
      if (files.length > 0) void importBrowserFile(files);
    };

    window.addEventListener('dragenter', onDragEnter);
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('dragleave', onDragLeave);
    window.addEventListener('drop', onDrop);

    return () => {
      window.removeEventListener('dragenter', onDragEnter);
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('dragleave', onDragLeave);
      window.removeEventListener('drop', onDrop);
    };
  }, [importBrowserFile]);

  useEffect(() => {
    if (!isTauriRuntime()) return;

    let unlisten: (() => void) | undefined;
    let mounted = true;

    void import('@tauri-apps/api/webviewWindow')
      .then(({ getCurrentWebviewWindow }) =>
        getCurrentWebviewWindow().onDragDropEvent((event) => {
          if (!mounted) return;
          if (event.payload.type === 'enter' || event.payload.type === 'over') {
            setOsDropActive(true);
          } else if (event.payload.type === 'leave') {
            setOsDropActive(false);
          } else if (event.payload.type === 'drop') {
            setOsDropActive(false);
            const paths = event.payload.paths;
            if (paths && paths.length > 0) void importTauriPath(paths);
          }
        })
      )
      .then((fn) => {
        if (mounted) unlisten = fn;
        else fn();
      })
      .catch(() => {
        // Ignore outside Tauri
      });

    return () => {
      mounted = false;
      unlisten?.();
    };
  }, [importTauriPath]);

  const readyLibraryDocs = useMemo(
    () =>
      libraryDocuments.filter(
        (d) => d.loadingStatus === 'ready' && d.pageCount > 0
      ),
    [libraryDocuments]
  );

  const normalizedSearch = searchPageQuery.trim().replace(/^#/, '');
  const visibleEntries = useMemo(() => {
    const entries = orderedPages.map((page, index) => ({
      page,
      outputPosition: index + 1,
    }));
    if (!normalizedSearch) return entries;
    return entries.filter(
      ({ page, outputPosition }) =>
        String(outputPosition) === normalizedSearch ||
        String(page.originalPageNumber) === normalizedSearch
    );
  }, [normalizedSearch, orderedPages]);

  const requestDeletePages = useCallback(
    (ids: string[]) => {
      if (ids.length === 0) return;
      if (ids.length >= orderedPages.length) {
        showToast(
          'Cannot delete every page. At least 1 page must remain to export a PDF.',
          'info'
        );
        return;
      }

      if (ids.length >= 3 || ids.length >= Math.ceil(orderedPages.length / 2)) {
        setPendingBulkDeleteIds(ids);
        return;
      }
      deletePages(ids);
    },
    [deletePages, orderedPages.length, showToast]
  );

  const handleRotateSelectedOrAll = useCallback(
    (delta: RotationAngle, allPages = false) => {
      if (allPages || selectedPageIds.length === 0) {
        rotateAllPages(delta);
      } else {
        rotatePages(selectedPageIds, delta);
      }
    },
    [rotateAllPages, rotatePages, selectedPageIds]
  );

  const handleDragStart = (event: DragStartEvent) => {
    setActiveDragId(String(event.active.id));
  };

  const handleDragEnd = (event: DragEndEvent) => {
    setActiveDragId(null);
    const { active, over } = event;
    if (!over) return;

    const activeId = String(active.id);
    const overId = String(over.id);
    if (activeId === overId) return;

    if (activeId.startsWith('org:') && overId.startsWith('org:')) {
      reorderPages(activeId.slice(4), overId.slice(4));
    }
  };

  const activeDragEntry = useMemo(() => {
    if (!activeDragId || !activeDragId.startsWith('org:')) return null;
    const id = activeDragId.slice(4);
    const idx = orderedPages.findIndex((p) => p.id === id);
    if (idx === -1) return null;
    return { page: orderedPages[idx], outputPosition: idx + 1 };
  }, [activeDragId, orderedPages]);

  const handleOpenOrganizedPdf = useCallback(
    async (outputPath: string) => {
      if (!isTauriRuntime()) return;
      const outcome = await importTauriPdfPaths(
        [outputPath],
        useDocumentsStore.getState().documents
      );
      if (outcome.imported.length > 0) {
        upsertDocuments(outcome.imported);
        openTab(outcome.imported[0].id);
        navigate('/viewer');
      } else if (outcome.errors.length > 0) {
        showToast(outcome.errors[0].reason, 'info');
      }
    },
    [navigate, openTab, showToast, upsertDocuments]
  );

  return (
    <div className="mx-auto max-w-[1440px] space-y-5">
      {/* Header */}
      <header className="surface-card flex flex-col justify-between gap-4 p-5 lg:flex-row lg:items-center">
        <div className="flex items-start gap-3.5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--accent-soft)] text-[var(--accent-primary)]">
            <Layers className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-[var(--text-primary)]">
              Organize PDF
            </h1>
            <p className="mt-1 text-sm text-[var(--text-secondary)]">
              Reorder, rotate, duplicate, and remove pages with full undo/redo before saving a new PDF.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4 lg:gap-5">
          {sourceDocument ? (
            <div className="flex flex-wrap items-center gap-5 border-r border-[var(--border-subtle)] pr-5 text-xs tabular-nums">
              <div className="max-w-[220px]">
                <div className="text-[11px] text-[var(--text-muted)]">
                  Document
                </div>
                <div
                  title={sourceDocument.name}
                  className="mt-0.5 truncate font-semibold text-[var(--text-primary)]"
                >
                  {sourceDocument.name}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[var(--text-muted)]">
                  Output Pages
                </div>
                <div className="font-mono-tabular mt-0.5 text-base font-semibold text-[var(--accent-primary)]">
                  {orderedPages.length}
                  <span className="ml-1 text-xs font-normal text-[var(--text-muted)]">
                    (orig. {sourceDocument.pageCount})
                  </span>
                </div>
              </div>
            </div>
          ) : null}

          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant={sourceDocument ? 'secondary' : 'primary'}
              size="sm"
              leftIcon={
                sourceDocument ? (
                  <RefreshCw className="h-3.5 w-3.5" />
                ) : (
                  <FilePlus2 className="h-3.5 w-3.5" />
                )
              }
              onClick={() => void pickSinglePdf()}
            >
              {sourceDocument ? 'Replace Document' : 'Import PDF'}
            </Button>
            {sourceDocument ? (
              <Button
                variant="ghost"
                size="sm"
                leftIcon={<Trash2 className="h-3.5 w-3.5" />}
                onClick={clearWorkspace}
              >
                Clear workspace
              </Button>
            ) : null}
          </div>
        </div>
      </header>

      {/* Main Content */}
      {!sourceDocument ? (
        <div className="space-y-5">
          <section
            onClick={() => void pickSinglePdf()}
            className="surface-card group flex cursor-pointer flex-col items-center justify-center border-2 border-dashed border-[var(--border-strong)] px-6 py-16 text-center transition-colors hover:border-[var(--accent-primary)] hover:bg-[var(--accent-soft)]/30"
          >
            <div className="flex h-14 w-14 items-center justify-center rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--accent-soft)] text-[var(--accent-primary)] transition-transform duration-150 group-hover:scale-105">
              <UploadCloud className="h-7 w-7" />
            </div>
            <h2 className="mt-4 text-base font-semibold text-[var(--text-primary)]">
              Import or drop a PDF to organize its pages
            </h2>
            <p className="mt-1.5 max-w-md text-xs leading-relaxed text-[var(--text-secondary)]">
              Drag pages to reorder, rotate 90°/180°, duplicate or delete pages,
              and preview changes before writing a new PDF—keeping your original untouched.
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
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                Select from Recent Library
              </h3>
              <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                Open a previously imported local PDF in the Page Organizer.
              </p>
              <div className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                {readyLibraryDocs.slice(0, 6).map((doc) => (
                  <div
                    key={doc.id}
                    className="flex items-center justify-between gap-3 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/50 px-3.5 py-2.5"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <FileText className="h-4 w-4 shrink-0 text-[var(--accent-primary)]" />
                      <div className="min-w-0">
                        <p
                          title={doc.name}
                          className="truncate text-xs font-medium text-[var(--text-primary)]"
                        >
                          {doc.name}
                        </p>
                        <p className="text-[11px] text-[var(--text-muted)] tabular-nums">
                          {doc.pageCount} pages · {formatFileSize(doc.sizeBytes)}
                        </p>
                      </div>
                    </div>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => void selectExistingLibraryDoc(doc)}
                    >
                      Open
                    </Button>
                  </div>
                ))}
              </div>
            </section>
          ) : null}
        </div>
      ) : (
        <div className="space-y-4">
          <OrganizeToolbar
            totalPages={orderedPages.length}
            selectedCount={selectedPageIds.length}
            canUndo={undoStack.length > 0}
            canRedo={redoStack.length > 0}
            deletedPages={deletedPages}
            activeView={activeView}
            thumbnailSize={thumbnailSize}
            searchPageQuery={searchPageQuery}
            onUndo={undo}
            onRedo={redo}
            onSelectAll={selectAllPages}
            onDeselectAll={deselectAllPages}
            onInvertSelection={invertSelection}
            onRotateSelectedOrAll={handleRotateSelectedOrAll}
            onDuplicateSelected={(pos) => duplicatePages(selectedPageIds, pos)}
            onDeleteSelected={() => requestDeletePages(selectedPageIds)}
            onRestoreDeletedPage={restoreDeletedPage}
            onRestoreAllDeleted={restoreAllDeletedPages}
            onResetAllChanges={clearChanges}
            onChangeView={setActiveView}
            onChangeThumbnailSize={setThumbnailSize}
            onChangeSearchQuery={setSearchPageQuery}
            onOpenPreview={() => {
              setPreviewStartIdx(0);
              setPreviewOpen(true);
            }}
            onOpenExport={() => {
              resetOrganizeStatus();
              setExportDialogOpen(true);
            }}
          />

          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            autoScroll
            onDragStart={handleDragStart}
            onDragEnd={handleDragEnd}
            onDragCancel={() => setActiveDragId(null)}
          >
            {visibleEntries.length === 0 ? (
              <div className="surface-card flex flex-col items-center justify-center px-6 py-12 text-center">
                <p className="text-sm font-semibold text-[var(--text-primary)]">
                  No pages match “{searchPageQuery}”
                </p>
                <p className="mt-1 text-xs text-[var(--text-secondary)]">
                  Clear the page filter to view all {orderedPages.length} organized pages.
                </p>
                <Button
                  variant="secondary"
                  size="sm"
                  className="mt-4"
                  onClick={() => setSearchPageQuery('')}
                >
                  Clear Filter
                </Button>
              </div>
            ) : activeView === 'list' ? (
              <SortableContext
                items={visibleEntries.map(({ page }) => `org:${page.id}`)}
                strategy={verticalListSortingStrategy}
              >
                <div className="space-y-2">
                  {visibleEntries.map(({ page, outputPosition }) => (
                    <OrganizePageCard
                      key={page.id}
                      page={page}
                      outputPosition={outputPosition}
                      pdfDoc={pdfProxy}
                      viewMode="list"
                      thumbnailWidth={thumbnailSize}
                      isHighlighted={Boolean(normalizedSearch)}
                      onSelectClick={(pageId, evt) =>
                        selectPage(pageId, {
                          range: evt.shiftKey,
                          additive: evt.ctrlOrMetaKey,
                          visiblePageIds: visibleEntries.map((e) => e.page.id),
                        })
                      }
                      onRotate={(id, delta) => rotatePages([id], delta)}
                      onDuplicate={(id, pos) => duplicatePages([id], pos)}
                      onDelete={(id) => requestDeletePages([id])}
                      onMoveToStart={(id) => movePageToIndex(id, 0)}
                      onMoveToEnd={(id) =>
                        movePageToIndex(id, orderedPages.length - 1)
                      }
                      onPreviewPage={(idx) => {
                        setPreviewStartIdx(idx);
                        setPreviewOpen(true);
                      }}
                    />
                  ))}
                </div>
              </SortableContext>
            ) : (
              <SortableContext
                items={visibleEntries.map(({ page }) => `org:${page.id}`)}
                strategy={rectSortingStrategy}
              >
                <div
                  style={{
                    gridTemplateColumns: `repeat(auto-fill, minmax(${thumbnailSize}px, 1fr))`,
                  }}
                  className="grid gap-3"
                >
                  {visibleEntries.map(({ page, outputPosition }) => (
                    <OrganizePageCard
                      key={page.id}
                      page={page}
                      outputPosition={outputPosition}
                      pdfDoc={pdfProxy}
                      viewMode="grid"
                      thumbnailWidth={thumbnailSize}
                      isHighlighted={Boolean(normalizedSearch)}
                      onSelectClick={(pageId, evt) =>
                        selectPage(pageId, {
                          range: evt.shiftKey,
                          additive: evt.ctrlOrMetaKey,
                          visiblePageIds: visibleEntries.map((e) => e.page.id),
                        })
                      }
                      onRotate={(id, delta) => rotatePages([id], delta)}
                      onDuplicate={(id, pos) => duplicatePages([id], pos)}
                      onDelete={(id) => requestDeletePages([id])}
                      onMoveToStart={(id) => movePageToIndex(id, 0)}
                      onMoveToEnd={(id) =>
                        movePageToIndex(id, orderedPages.length - 1)
                      }
                      onPreviewPage={(idx) => {
                        setPreviewStartIdx(idx);
                        setPreviewOpen(true);
                      }}
                    />
                  ))}
                </div>
              </SortableContext>
            )}

            <DragOverlay>
              {activeDragEntry ? (
                <div className="surface-card w-44 border-[var(--accent-primary)] p-2.5 shadow-[var(--shadow-elevated)]">
                  <div className="flex items-center justify-between text-xs font-semibold text-[var(--text-primary)]">
                    <span className="font-mono-tabular">
                      #{activeDragEntry.outputPosition}
                    </span>
                    <span className="text-[11px] font-normal text-[var(--text-muted)]">
                      Orig. p. {activeDragEntry.page.originalPageNumber}
                    </span>
                  </div>
                  {selectedPageIds.includes(activeDragEntry.page.id) &&
                  selectedPageIds.length > 1 ? (
                    <p className="mt-1 text-[11px] font-medium text-[var(--accent-primary)] tabular-nums">
                      Moving {selectedPageIds.length} selected pages
                    </p>
                  ) : null}
                </div>
              ) : null}
            </DragOverlay>
          </DndContext>

          <p className="px-0.5 text-[11px] text-[var(--text-muted)]">
            Shortcuts: Ctrl/Cmd+Z to Undo, Ctrl/Cmd+Shift+Z or Ctrl+Y to Redo · Double-click
            any page to preview orientation · Original source PDF remains unmodified.
          </p>
        </div>
      )}

      {/* OS Drag-and-drop Overlay */}
      {osDropActive ? (
        <div
          aria-live="polite"
          className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-6 backdrop-blur-[3px]"
        >
          <div className="flex w-full max-w-md flex-col items-center rounded-[var(--radius-xl)] border-2 border-dashed border-[var(--accent-primary)] bg-[var(--bg-card)] px-8 py-10 text-center shadow-[var(--shadow-elevated)]">
            <div className="flex h-14 w-14 items-center justify-center rounded-[var(--radius-lg)] bg-[var(--accent-soft)] text-[var(--accent-primary)]">
              <FileUp className="h-7 w-7" />
            </div>
            <h3 className="mt-4 text-lg font-semibold text-[var(--text-primary)]">
              Drop PDF to Open in Page Organizer
            </h3>
            <p className="mt-1.5 text-sm text-[var(--text-secondary)]">
              Release to reorder, rotate, duplicate, or delete pages locally.
            </p>
          </div>
        </div>
      ) : null}

      <ConfirmModal
        open={Boolean(pendingBulkDeleteIds)}
        title={`Delete ${pendingBulkDeleteIds?.length ?? 0} pages?`}
        description="These pages will be removed from your current workspace queue. You can still undo or restore them anytime before exporting, and your original PDF remains unchanged."
        confirmLabel="Delete Pages"
        onConfirm={() => {
          if (pendingBulkDeleteIds) {
            deletePages(pendingBulkDeleteIds);
          }
          setPendingBulkDeleteIds(null);
        }}
        onCancel={() => setPendingBulkDeleteIds(null)}
      />

      <OrganizePreviewModal
        open={previewOpen}
        initialIndex={previewStartIdx}
        pages={orderedPages}
        pdfDoc={pdfProxy}
        onClose={() => setPreviewOpen(false)}
        onExport={() => {
          resetOrganizeStatus();
          setExportDialogOpen(true);
        }}
      />

      <OrganizeExportDialog
        open={exportDialogOpen}
        onClose={() => setExportDialogOpen(false)}
        onOpenOrganizedPdf={handleOpenOrganizedPdf}
        onOrganizeAnother={() => {
          clearWorkspace();
          setExportDialogOpen(false);
        }}
      />

      <PasswordDialog
        prompt={passwordPrompt}
        onSubmit={submitPassword}
        onCancel={cancelPassword}
      />
    </div>
  );
};
