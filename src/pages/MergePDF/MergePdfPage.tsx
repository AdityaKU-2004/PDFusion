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
  ArrowDownToLine,
  ArrowUpToLine,
  CheckSquare,
  Combine,
  CopyPlus,
  Eye,
  FilePlus2,
  FileText,
  FileUp,
  Layers,
  RotateCcw,
  Square,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { PasswordDialog } from '@/src/components/dialogs/PasswordDialog';
import { MergeDocumentCard } from '@/src/components/merge/MergeDocumentCard';
import { MergeExportDialog } from '@/src/components/merge/MergeExportDialog';
import { MergePageCard } from '@/src/components/merge/MergePageCard';
import { MergePreviewPanel } from '@/src/components/merge/MergePreviewPanel';
import { Button } from '@/src/components/ui/Button';
import { useDocumentImport } from '@/src/hooks/useDocumentImport';
import { useMergeWorkspace } from '@/src/hooks/useMergeWorkspace';
import { importTauriPdfPaths } from '@/src/services/document/documentService';
import { isTauriRuntime } from '@/src/services/tauriBridge';
import {
  useDocumentsStore,
  useMergeStore,
  useUIStore,
  useViewerStore,
} from '@/src/stores';
import { formatFileSize } from '@/src/utils/format';

export const MergePdfPage: React.FC = () => {
  const navigate = useNavigate();
  const libraryDocuments = useDocumentsStore((s) => s.documents);
  const upsertDocuments = useDocumentsStore((s) => s.upsertDocuments);
  const openTab = useViewerStore((s) => s.openTab);
  const showToast = useUIStore((s) => s.showToast);

  const sourceDocuments = useMergeStore((s) => s.sourceDocuments);
  const orderedPages = useMergeStore((s) => s.orderedPages);
  const removedHistory = useMergeStore((s) => s.removedHistory);
  const selectedPageIds = useMergeStore((s) => s.selectedPageIds);
  const activeDocumentId = useMergeStore((s) => s.activeDocumentId);
  const isPreviewMode = useMergeStore((s) => s.isPreviewMode);

  const removeDocument = useMergeStore((s) => s.removeDocument);
  const reorderDocuments = useMergeStore((s) => s.reorderDocuments);
  const toggleDocumentCollapsed = useMergeStore(
    (s) => s.toggleDocumentCollapsed
  );
  const setActiveDocumentId = useMergeStore((s) => s.setActiveDocumentId);
  const selectPage = useMergeStore((s) => s.selectPage);
  const selectMultiplePages = useMergeStore((s) => s.selectMultiplePages);
  const selectDocumentPages = useMergeStore((s) => s.selectDocumentPages);
  const selectAllPages = useMergeStore((s) => s.selectAllPages);
  const deselectAllPages = useMergeStore((s) => s.deselectAllPages);
  const invertSelection = useMergeStore((s) => s.invertSelection);
  const reorderPages = useMergeStore((s) => s.reorderPages);
  const movePagesToDocumentPosition = useMergeStore(
    (s) => s.movePagesToDocumentPosition
  );
  const moveSelectedPagesToStart = useMergeStore(
    (s) => s.moveSelectedPagesToStart
  );
  const moveSelectedPagesToEnd = useMergeStore((s) => s.moveSelectedPagesToEnd);
  const duplicatePages = useMergeStore((s) => s.duplicatePages);
  const removePages = useMergeStore((s) => s.removePages);
  const restoreLastRemovedPages = useMergeStore(
    (s) => s.restoreLastRemovedPages
  );
  const restoreAllRemovedPages = useMergeStore(
    (s) => s.restoreAllRemovedPages
  );
  const setIsDragging = useMergeStore((s) => s.setIsDragging);
  const setPreviewMode = useMergeStore((s) => s.setPreviewMode);
  const resetMergeState = useMergeStore((s) => s.resetMergeState);
  const clearWorkspace = useMergeStore((s) => s.clearWorkspace);

  const { openExistingDocument } = useDocumentImport();
  const {
    proxyMap,
    passwordPrompt,
    addPdfsViaPicker,
    addBrowserFilesToMerge,
    addTauriPathsToMerge,
    addExistingLibraryDocToMerge,
    submitMergePassword,
    cancelMergePassword,
  } = useMergeWorkspace();

  const [activeDragId, setActiveDragId] = useState<string | null>(null);
  const [exportDialogOpen, setExportDialogOpen] = useState(false);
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

  // OS file drag-and-drop listeners (HTML5 Files & Tauri native drop) scoped to Merge page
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
      if (e.dataTransfer) {
        e.dataTransfer.dropEffect = 'copy';
      }
    };

    const onDragLeave = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      osDropCounterRef.current = Math.max(0, osDropCounterRef.current - 1);
      if (osDropCounterRef.current === 0) {
        setOsDropActive(false);
      }
    };

    const onDrop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      osDropCounterRef.current = 0;
      setOsDropActive(false);
      const files = e.dataTransfer ? Array.from(e.dataTransfer.files) : [];
      if (files.length > 0) {
        void addBrowserFilesToMerge(files);
      }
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
  }, [addBrowserFilesToMerge]);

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
            if (paths && paths.length > 0) {
              void addTauriPathsToMerge(paths);
            }
          }
        })
      )
      .then((fn) => {
        if (mounted) {
          unlisten = fn;
        } else {
          fn();
        }
      })
      .catch(() => {
        // Ignore if unavailable in browser
      });

    return () => {
      mounted = false;
      unlisten?.();
    };
  }, [addTauriPathsToMerge]);

  const selectedOutputPages = useMemo(
    () => orderedPages.filter((p) => p.selected),
    [orderedPages]
  );

  const collapsedDocIds = useMemo(
    () =>
      new Set(
        sourceDocuments.filter((d) => d.collapsed).map((d) => d.documentId)
      ),
    [sourceDocuments]
  );

  const visibleGridPages = useMemo(
    () =>
      orderedPages.filter((p) => !collapsedDocIds.has(p.sourceDocumentId)),
    [collapsedDocIds, orderedPages]
  );

  const docPageCounts = useMemo(() => {
    const counts = new Map<string, { total: number; selected: number }>();
    for (const p of orderedPages) {
      const entry = counts.get(p.sourceDocumentId) ?? { total: 0, selected: 0 };
      entry.total += 1;
      if (p.selected) entry.selected += 1;
      counts.set(p.sourceDocumentId, entry);
    }
    return counts;
  }, [orderedPages]);

  const libraryDocsAvailableToAdd = useMemo(() => {
    const inWorkspace = new Set(sourceDocuments.map((d) => d.documentId));
    return libraryDocuments.filter(
      (doc) =>
        !inWorkspace.has(doc.id) &&
        doc.loadingStatus === 'ready' &&
        doc.pageCount > 0
    );
  }, [libraryDocuments, sourceDocuments]);

  const handleDragStart = (event: DragStartEvent) => {
    setActiveDragId(String(event.active.id));
    setIsDragging(true);
  };

  const handleDragEnd = (event: DragEndEvent) => {
    setIsDragging(false);
    setActiveDragId(null);

    const { active, over } = event;
    if (!over) return;

    const activeId = String(active.id);
    const overId = String(over.id);
    if (activeId === overId) return;

    if (activeId.startsWith('doc:')) {
      const fromDocId = activeId.slice(4);
      const toDocId = overId.startsWith('doc:')
        ? overId.slice(4)
        : overId.startsWith('doc-drop:')
          ? overId.slice(9)
          : null;
      if (toDocId && fromDocId !== toDocId) {
        reorderDocuments(fromDocId, toDocId);
      }
      return;
    }

    if (activeId.startsWith('page:')) {
      const fromPageId = activeId.slice(5);
      if (overId.startsWith('page:')) {
        const toPageId = overId.slice(5);
        reorderPages(fromPageId, toPageId);
      } else if (overId.startsWith('doc-drop:') || overId.startsWith('doc:')) {
        const targetDocId = overId.startsWith('doc-drop:')
          ? overId.slice(9)
          : overId.slice(4);
        const movingIds =
          selectedPageIds.includes(fromPageId) && selectedPageIds.length > 1
            ? selectedPageIds
            : [fromPageId];
        movePagesToDocumentPosition(movingIds, targetDocId);
      }
    }
  };

  const handleDragCancel = () => {
    setIsDragging(false);
    setActiveDragId(null);
  };

  const handleOpenDocInViewer = useCallback(
    async (docId: string) => {
      const record = libraryDocuments.find((d) => d.id === docId);
      if (!record) {
        showToast('Document metadata is no longer in your local library.', 'info');
        return;
      }
      await openExistingDocument(record);
    },
    [libraryDocuments, openExistingDocument, showToast]
  );

  const handleOpenMergedPdf = useCallback(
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

  const activeDragDocument = useMemo(() => {
    if (!activeDragId || !activeDragId.startsWith('doc:')) return null;
    const id = activeDragId.slice(4);
    return sourceDocuments.find((d) => d.documentId === id) ?? null;
  }, [activeDragId, sourceDocuments]);

  const activeDragPage = useMemo(() => {
    if (!activeDragId || !activeDragId.startsWith('page:')) return null;
    const id = activeDragId.slice(5);
    return orderedPages.find((p) => p.id === id) ?? null;
  }, [activeDragId, orderedPages]);

  const expandAllCollapsedDocs = () => {
    for (const doc of sourceDocuments) {
      if (doc.collapsed) {
        toggleDocumentCollapsed(doc.documentId);
      }
    }
  };

  return (
    <div className="mx-auto max-w-[1440px] space-y-5">
      {/* Section A: Header Section */}
      <header className="surface-card flex flex-col justify-between gap-4 p-5 lg:flex-row lg:items-center">
        <div className="flex items-start gap-3.5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--accent-soft)] text-[var(--accent-primary)]">
            <Combine className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-[var(--text-primary)]">
              Merge PDF
            </h1>
            <p className="mt-1 text-sm text-[var(--text-secondary)]">
              Combine multiple PDF documents into one organized file.
            </p>
          </div>
        </div>

        {/* Live Workspace Metrics + Header Actions */}
        <div className="flex flex-wrap items-center gap-4 lg:gap-6">
          <div className="flex flex-wrap items-center gap-5 border-r border-[var(--border-subtle)] pr-5 text-xs tabular-nums">
            <div>
              <div className="text-[11px] text-[var(--text-muted)]">
                Imported Documents
              </div>
              <div className="font-mono-tabular mt-0.5 text-base font-semibold text-[var(--text-primary)]">
                {sourceDocuments.length}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-[var(--text-muted)]">
                Selected Pages
              </div>
              <div className="font-mono-tabular mt-0.5 text-base font-semibold text-[var(--text-primary)]">
                {selectedOutputPages.length}
                <span className="ml-1 text-xs font-normal text-[var(--text-muted)]">
                  / {orderedPages.length}
                </span>
              </div>
            </div>
            <div>
              <div className="text-[11px] text-[var(--text-muted)]">
                Estimated Output
              </div>
              <div className="font-mono-tabular mt-0.5 text-base font-semibold text-[var(--accent-primary)]">
                {selectedOutputPages.length}{' '}
                <span className="text-xs font-normal text-[var(--text-secondary)]">
                  {selectedOutputPages.length === 1 ? 'page' : 'pages'}
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<FilePlus2 className="h-3.5 w-3.5" />}
              onClick={() => void addPdfsViaPicker()}
            >
              Add PDFs
            </Button>
            {sourceDocuments.length > 0 ? (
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

      {/* Main Content: Empty State OR Preview Mode OR Active Edit Workspace */}
      {sourceDocuments.length === 0 ? (
        <div className="space-y-5">
          <section
            onClick={() => void addPdfsViaPicker()}
            className="surface-card group flex cursor-pointer flex-col items-center justify-center border-2 border-dashed border-[var(--border-strong)] px-6 py-16 text-center transition-colors hover:border-[var(--accent-primary)] hover:bg-[var(--accent-soft)]/30"
          >
            <div className="flex h-14 w-14 items-center justify-center rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--accent-soft)] text-[var(--accent-primary)] transition-transform duration-150 group-hover:scale-105">
              <UploadCloud className="h-7 w-7" />
            </div>
            <h2 className="mt-4 text-base font-semibold text-[var(--text-primary)]">
              Drop two or more PDF files here to merge
            </h2>
            <p className="mt-1.5 max-w-md text-xs leading-relaxed text-[var(--text-secondary)]">
              Select pages, drag to reorder documents or individual pages, preview the
              final sequence, and export locally using PDFusion’s Rust merger engine.
            </p>
            <Button
              variant="primary"
              size="md"
              className="mt-5"
              leftIcon={<FilePlus2 className="h-4 w-4" />}
              onClick={(e) => {
                e.stopPropagation();
                void addPdfsViaPicker();
              }}
            >
              Browse PDF Files
            </Button>
          </section>

          {libraryDocsAvailableToAdd.length > 0 ? (
            <section className="surface-card p-5">
              <div className="mb-3 flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                    Add from Recent Library
                  </h3>
                  <p className="text-xs text-[var(--text-muted)]">
                    Quickly queue PDFs already imported in this session.
                  </p>
                </div>
              </div>
              <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                {libraryDocsAvailableToAdd.slice(0, 6).map((doc) => (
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
                      onClick={() => void addExistingLibraryDocToMerge(doc)}
                    >
                      Add
                    </Button>
                  </div>
                ))}
              </div>
            </section>
          ) : null}
        </div>
      ) : isPreviewMode ? (
        <MergePreviewPanel
          pages={selectedOutputPages}
          proxyMap={proxyMap}
          onBackToEdit={() => setPreviewMode(false)}
          onMovePage={(fromId, toId) => reorderPages(fromId, toId)}
          onRemovePage={(id) => removePages([id])}
          onOpenExport={() => {
            resetMergeState();
            setExportDialogOpen(true);
          }}
        />
      ) : (
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          autoScroll
          onDragStart={handleDragStart}
          onDragEnd={handleDragEnd}
          onDragCancel={handleDragCancel}
        >
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            {/* Section B: Document Workspace (Left Column) */}
            <aside className="space-y-3 lg:col-span-4 xl:col-span-3">
              <div className="flex items-center justify-between px-0.5">
                <div>
                  <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                    Document Queue
                  </h2>
                  <p className="text-[11px] text-[var(--text-muted)]">
                    Drag cards to reorder or drop pages onto a document.
                  </p>
                </div>
              </div>

              <SortableContext
                items={sourceDocuments.map((d) => `doc:${d.documentId}`)}
                strategy={verticalListSortingStrategy}
              >
                <div className="space-y-2.5">
                  {sourceDocuments.map((doc, idx) => {
                    const counts = docPageCounts.get(doc.documentId) ?? {
                      total: 0,
                      selected: 0,
                    };
                    return (
                      <MergeDocumentCard
                        key={doc.documentId}
                        doc={doc}
                        index={idx}
                        totalDocs={sourceDocuments.length}
                        selectedInDocCount={counts.selected}
                        totalInDocCount={counts.total}
                        isActive={activeDocumentId === doc.documentId}
                        onSelectAllInDoc={(docId) =>
                          selectDocumentPages(docId, true)
                        }
                        onDeselectAllInDoc={(docId) =>
                          selectDocumentPages(docId, false)
                        }
                        onToggleCollapse={toggleDocumentCollapsed}
                        onMoveUp={() => {
                          if (idx > 0) {
                            reorderDocuments(
                              doc.documentId,
                              sourceDocuments[idx - 1].documentId
                            );
                          }
                        }}
                        onMoveDown={() => {
                          if (idx < sourceDocuments.length - 1) {
                            reorderDocuments(
                              doc.documentId,
                              sourceDocuments[idx + 1].documentId
                            );
                          }
                        }}
                        onOpenInViewer={(docId) =>
                          void handleOpenDocInViewer(docId)
                        }
                        onRemoveDoc={removeDocument}
                        onFocusDoc={setActiveDocumentId}
                      />
                    );
                  })}
                </div>
              </SortableContext>

              {/* Quick add more from library */}
              {libraryDocsAvailableToAdd.length > 0 ? (
                <div className="surface-card space-y-2 p-3.5">
                  <p className="text-xs font-semibold text-[var(--text-primary)]">
                    Quick-add from Library
                  </p>
                  <div className="space-y-1.5">
                    {libraryDocsAvailableToAdd.slice(0, 4).map((doc) => (
                      <div
                        key={doc.id}
                        className="flex items-center justify-between gap-2 text-xs"
                      >
                        <span
                          title={doc.name}
                          className="truncate text-[var(--text-secondary)]"
                        >
                          {doc.name}
                        </span>
                        <button
                          type="button"
                          onClick={() => void addExistingLibraryDocToMerge(doc)}
                          className="shrink-0 font-medium text-[var(--accent-primary)] hover:underline"
                        >
                          + Add
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}

              <button
                type="button"
                onClick={() => void addPdfsViaPicker()}
                className="flex w-full items-center justify-center gap-2 rounded-[var(--radius-md)] border border-dashed border-[var(--border-strong)] px-4 py-3 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--accent-primary)] hover:text-[var(--text-primary)]"
              >
                <FilePlus2 className="h-3.5 w-3.5" />
                <span>Add more PDFs or drop files anywhere</span>
              </button>
            </aside>

            {/* Section C: Page Thumbnail Grid & Batch Controls (Right Column) */}
            <section className="space-y-3 lg:col-span-8 xl:col-span-9">
              {/* Batch Toolbar */}
              <div className="surface-card flex flex-wrap items-center justify-between gap-2.5 p-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Button
                    variant="ghost"
                    size="sm"
                    leftIcon={<CheckSquare className="h-3.5 w-3.5" />}
                    onClick={selectAllPages}
                  >
                    Select All
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    leftIcon={<Square className="h-3.5 w-3.5" />}
                    onClick={deselectAllPages}
                  >
                    Deselect All
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    leftIcon={<Layers className="h-3.5 w-3.5" />}
                    onClick={invertSelection}
                  >
                    Invert
                  </Button>

                  <div className="mx-1 hidden h-4 w-px bg-[var(--border-subtle)] sm:block" />

                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={selectedPageIds.length === 0}
                    leftIcon={<CopyPlus className="h-3.5 w-3.5" />}
                    onClick={() => duplicatePages(selectedPageIds)}
                  >
                    Duplicate
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={selectedPageIds.length === 0}
                    leftIcon={<ArrowUpToLine className="h-3.5 w-3.5" />}
                    onClick={moveSelectedPagesToStart}
                  >
                    To Start
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={selectedPageIds.length === 0}
                    leftIcon={<ArrowDownToLine className="h-3.5 w-3.5" />}
                    onClick={moveSelectedPagesToEnd}
                  >
                    To End
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={selectedPageIds.length === 0}
                    leftIcon={<Trash2 className="h-3.5 w-3.5" />}
                    onClick={() => removePages(selectedPageIds)}
                  >
                    Remove
                  </Button>

                  {removedHistory.length > 0 ? (
                    <div className="flex items-center gap-1">
                      <Button
                        variant="secondary"
                        size="sm"
                        leftIcon={<RotateCcw className="h-3.5 w-3.5" />}
                        onClick={restoreLastRemovedPages}
                      >
                        Restore ({removedHistory.length})
                      </Button>
                      {removedHistory.length > 1 ? (
                        <button
                          type="button"
                          onClick={restoreAllRemovedPages}
                          className="px-2 text-xs font-medium text-[var(--accent-primary)] hover:underline"
                        >
                          Restore all
                        </button>
                      ) : null}
                    </div>
                  ) : null}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={selectedOutputPages.length === 0}
                    leftIcon={<Eye className="h-3.5 w-3.5" />}
                    onClick={() => setPreviewMode(true)}
                  >
                    Preview Output
                  </Button>
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={selectedOutputPages.length === 0}
                    leftIcon={<Combine className="h-3.5 w-3.5" />}
                    onClick={() => {
                      resetMergeState();
                      setExportDialogOpen(true);
                    }}
                  >
                    Merge PDF ({selectedOutputPages.length})
                  </Button>
                </div>
              </div>

              {collapsedDocIds.size > 0 ? (
                <div className="flex items-center justify-between rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 px-3.5 py-2 text-xs text-[var(--text-secondary)]">
                  <span>
                    {collapsedDocIds.size}{' '}
                    {collapsedDocIds.size === 1 ? 'document is' : 'documents are'}{' '}
                    collapsed in the grid (still included in output order).
                  </span>
                  <button
                    type="button"
                    onClick={expandAllCollapsedDocs}
                    className="font-medium text-[var(--accent-primary)] hover:underline"
                  >
                    Expand all
                  </button>
                </div>
              ) : null}

              {visibleGridPages.length === 0 ? (
                <div className="surface-card flex flex-col items-center justify-center px-6 py-14 text-center">
                  <p className="text-sm font-semibold text-[var(--text-primary)]">
                    {orderedPages.length === 0
                      ? 'All pages were removed from the merge queue'
                      : 'All queued documents are currently collapsed'}
                  </p>
                  <p className="mt-1 text-xs text-[var(--text-secondary)]">
                    {orderedPages.length === 0
                      ? 'Restore removed pages or add another PDF document to continue.'
                      : 'Expand a document card on the left to view and reorder its pages.'}
                  </p>
                  {orderedPages.length === 0 && removedHistory.length > 0 ? (
                    <Button
                      variant="secondary"
                      size="sm"
                      className="mt-4"
                      leftIcon={<RotateCcw className="h-3.5 w-3.5" />}
                      onClick={restoreAllRemovedPages}
                    >
                      Restore all removed pages
                    </Button>
                  ) : null}
                </div>
              ) : (
                <SortableContext
                  items={visibleGridPages.map((p) => `page:${p.id}`)}
                  strategy={rectSortingStrategy}
                >
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5">
                    {visibleGridPages.map((page) => (
                      <MergePageCard
                        key={page.id}
                        page={page}
                        pdfDoc={proxyMap[page.sourceDocumentId] ?? null}
                        onSelectClick={(pageId, event) =>
                          selectPage(pageId, {
                            range: event.shiftKey,
                            additive: event.ctrlOrMetaKey,
                            visiblePageOrder: visibleGridPages.map((p) => p.id),
                          })
                        }
                        onDuplicate={(id) => duplicatePages([id])}
                        onRemove={(id) => removePages([id])}
                        onMoveToStart={(id) => {
                          selectMultiplePages([id]);
                          moveSelectedPagesToStart();
                        }}
                        onMoveToEnd={(id) => {
                          selectMultiplePages([id]);
                          moveSelectedPagesToEnd();
                        }}
                      />
                    ))}
                  </div>
                </SortableContext>
              )}

              <p className="px-0.5 text-[11px] text-[var(--text-muted)]">
                Tip: Click to toggle page inclusion, Shift+click for range selection,
                Ctrl/Cmd+click for multi-select, or drag selected pages together to
                reposition or drop onto a document card.
              </p>
            </section>
          </div>

          <DragOverlay>
            {activeDragDocument ? (
              <div className="surface-card w-72 border-[var(--accent-primary)] p-3 shadow-[var(--shadow-elevated)]">
                <div className="flex items-center gap-2.5">
                  <FileText className="h-4 w-4 shrink-0 text-[var(--accent-primary)]" />
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-[var(--text-primary)]">
                      {activeDragDocument.name}
                    </p>
                    <p className="text-[11px] text-[var(--text-muted)] tabular-nums">
                      {activeDragDocument.pageCount} pages
                    </p>
                  </div>
                </div>
              </div>
            ) : activeDragPage ? (
              <div className="surface-card w-40 border-[var(--accent-primary)] p-2.5 shadow-[var(--shadow-elevated)]">
                <div className="flex items-center justify-between text-xs font-semibold text-[var(--text-primary)]">
                  <span className="font-mono-tabular">
                    #{activeDragPage.outputPosition}
                  </span>
                  <span className="text-[11px] font-normal text-[var(--text-muted)]">
                    p. {activeDragPage.originalPageNumber}
                  </span>
                </div>
                <p className="mt-1 truncate text-[11px] text-[var(--text-secondary)]">
                  {activeDragPage.sourceDocumentName}
                </p>
                {selectedPageIds.includes(activeDragPage.id) &&
                selectedPageIds.length > 1 ? (
                  <p className="mt-1 text-[11px] font-medium text-[var(--accent-primary)] tabular-nums">
                    Moving {selectedPageIds.length} selected pages
                  </p>
                ) : null}
              </div>
            ) : null}
          </DragOverlay>
        </DndContext>
      )}

      {/* OS File Drag-and-Drop Overlay scoped to Merge PDF */}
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
              Drop PDFs into Merge Workspace
            </h3>
            <p className="mt-1.5 text-sm text-[var(--text-secondary)]">
              Release to add local PDF files directly to the current merge queue.
            </p>
          </div>
        </div>
      ) : null}

      <MergeExportDialog
        open={exportDialogOpen}
        onClose={() => setExportDialogOpen(false)}
        onOpenMergedPdf={handleOpenMergedPdf}
        onMergeAnother={() => {
          clearWorkspace();
          setExportDialogOpen(false);
        }}
      />

      <PasswordDialog
        prompt={passwordPrompt}
        onSubmit={submitMergePassword}
        onCancel={cancelMergePassword}
      />
    </div>
  );
};
