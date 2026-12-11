import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckSquare,
  FilePlus2,
  FileText,
  FileUp,
  Layers,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  RefreshCw,
  Scissors,
  Square,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { PasswordDialog } from '@/src/components/dialogs/PasswordDialog';
import { SplitExportDialog } from '@/src/components/split/SplitExportDialog';
import { SplitModePanel } from '@/src/components/split/SplitModePanel';
import { SplitPageThumb } from '@/src/components/split/SplitPageThumb';
import { SplitPreviewPanel } from '@/src/components/split/SplitPreviewPanel';
import { Button } from '@/src/components/ui/Button';
import { useSinglePdfWorkspace } from '@/src/hooks/useSinglePdfWorkspace';
import { importTauriPdfPaths } from '@/src/services/document/documentService';
import { isTauriRuntime } from '@/src/services/tauriBridge';
import {
  useDocumentsStore,
  useSplitStore,
  useUIStore,
  useViewerStore,
} from '@/src/stores';
import { formatFileSize } from '@/src/utils/format';

export const SplitPdfPage: React.FC = () => {
  const navigate = useNavigate();
  const libraryDocuments = useDocumentsStore((s) => s.documents);
  const upsertDocuments = useDocumentsStore((s) => s.upsertDocuments);
  const openTab = useViewerStore((s) => s.openTab);
  const showToast = useUIStore((s) => s.showToast);

  const sourceDocument = useSplitStore((s) => s.sourceDocument);
  const selectedPages = useSplitStore((s) => s.selectedPages);
  const splitMode = useSplitStore((s) => s.splitMode);
  const pageRangesInput = useSplitStore((s) => s.pageRangesInput);
  const preserveRangeOrder = useSplitStore((s) => s.preserveRangeOrder);
  const splitInterval = useSplitStore((s) => s.splitInterval);
  const groupCount = useSplitStore((s) => s.groupCount);
  const outputGroups = useSplitStore((s) => s.outputGroups);
  const rangeValidationError = useSplitStore((s) => s.rangeValidationError);
  const rangeWarning = useSplitStore((s) => s.rangeWarning);
  const isPreviewMode = useSplitStore((s) => s.isPreviewMode);
  const exportSettings = useSplitStore((s) => s.exportSettings);

  const setSourceDocument = useSplitStore((s) => s.setSourceDocument);
  const selectPage = useSplitStore((s) => s.selectPage);
  const selectPages = useSplitStore((s) => s.selectPages);
  const selectAllPages = useSplitStore((s) => s.selectAllPages);
  const deselectAllPages = useSplitStore((s) => s.deselectAllPages);
  const invertSelection = useSplitStore((s) => s.invertSelection);
  const updateSplitMode = useSplitStore((s) => s.updateSplitMode);
  const updatePageRanges = useSplitStore((s) => s.updatePageRanges);
  const setPreserveRangeOrder = useSplitStore((s) => s.setPreserveRangeOrder);
  const updateSplitInterval = useSplitStore((s) => s.updateSplitInterval);
  const updateGroupCount = useSplitStore((s) => s.updateGroupCount);
  const reorderOutputGroups = useSplitStore((s) => s.reorderOutputGroups);
  const renameOutputGroup = useSplitStore((s) => s.renameOutputGroup);
  const toggleOutputGroupSelected = useSplitStore(
    (s) => s.toggleOutputGroupSelected
  );
  const removeOutputGroup = useSplitStore((s) => s.removeOutputGroup);
  const setPreviewMode = useSplitStore((s) => s.setPreviewMode);
  const setExportSettings = useSplitStore((s) => s.setExportSettings);
  const resetSplitStatus = useSplitStore((s) => s.resetSplitStatus);
  const clearWorkspace = useSplitStore((s) => s.clearWorkspace);

  const [exportDialogOpen, setExportDialogOpen] = useState(false);
  const [osDropActive, setOsDropActive] = useState(false);
  const [leftCollapsed, setLeftCollapsed] = useState(false);
  const [rightCollapsed, setRightCollapsed] = useState(false);
  const [rightWidthPct, setRightWidthPct] = useState<38 | 46>(38);
  const osDropCounterRef = useRef(0);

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
      (record, _proxy, password) => {
        setSourceDocument(record, password);
      },
      [setSourceDocument]
    ),
  });

  // OS Drag-and-drop scoped to Split PDF page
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
        void importBrowserFile(files);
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
            if (paths && paths.length > 0) {
              void importTauriPath(paths);
            }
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

  const selectedOrderMap = useMemo(() => {
    const map = new Map<number, number>();
    selectedPages.forEach((p, idx) => map.set(p, idx + 1));
    return map;
  }, [selectedPages]);

  const pageNumbers = useMemo(() => {
    const total = sourceDocument?.pageCount ?? 0;
    return Array.from({ length: total }, (_, idx) => idx + 1);
  }, [sourceDocument?.pageCount]);

  const handleOpenGeneratedPdf = useCallback(
    async (filePath: string) => {
      if (!isTauriRuntime()) return;
      const outcome = await importTauriPdfPaths(
        [filePath],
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
            <Scissors className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-[var(--text-primary)]">
              Split PDF
            </h1>
            <p className="mt-1 text-sm text-[var(--text-secondary)]">
              Extract pages, divide documents, and create separate PDFs with complete control.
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
                  Total Pages
                </div>
                <div className="font-mono-tabular mt-0.5 text-base font-semibold text-[var(--text-primary)]">
                  {sourceDocument.pageCount}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[var(--text-muted)]">
                  Output PDFs
                </div>
                <div className="font-mono-tabular mt-0.5 text-base font-semibold text-[var(--accent-primary)]">
                  {outputGroups.length}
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
              Import or drop a PDF document to split
            </h2>
            <p className="mt-1.5 max-w-md text-xs leading-relaxed text-[var(--text-secondary)]">
              Extract selected pages, define custom ranges, burst every page, split at
              fixed intervals, or divide evenly into groups—completely offline.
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
                Open a previously imported local PDF in the Split workspace.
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
      ) : isPreviewMode ? (
        <SplitPreviewPanel
          pdfDoc={pdfProxy}
          groups={outputGroups}
          onBackToConfig={() => setPreviewMode(false)}
          onReorderGroup={reorderOutputGroups}
          onRenameGroup={renameOutputGroup}
          onToggleGroupSelected={toggleOutputGroupSelected}
          onRemoveGroup={removeOutputGroup}
          onOpenExport={() => {
            resetSplitStatus();
            setExportDialogOpen(true);
          }}
        />
      ) : (
        <div className="space-y-3">
          {/* Panel Visibility & Width Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-0.5 text-xs">
            <div className="flex items-center gap-2">
              <Button
                variant="ghost"
                size="sm"
                leftIcon={
                  leftCollapsed ? (
                    <PanelLeftOpen className="h-3.5 w-3.5" />
                  ) : (
                    <PanelLeftClose className="h-3.5 w-3.5" />
                  )
                }
                onClick={() => {
                  setLeftCollapsed((v) => !v);
                  if (rightCollapsed) setRightCollapsed(false);
                }}
              >
                {leftCollapsed ? 'Show Thumbnails' : 'Collapse Thumbnails'}
              </Button>
              <Button
                variant="ghost"
                size="sm"
                leftIcon={
                  rightCollapsed ? (
                    <PanelRightOpen className="h-3.5 w-3.5" />
                  ) : (
                    <PanelRightClose className="h-3.5 w-3.5" />
                  )
                }
                onClick={() => {
                  setRightCollapsed((v) => !v);
                  if (leftCollapsed) setLeftCollapsed(false);
                }}
              >
                {rightCollapsed ? 'Show Config' : 'Collapse Config'}
              </Button>
            </div>

            {!leftCollapsed && !rightCollapsed ? (
              <div className="hidden items-center gap-1.5 text-[11px] text-[var(--text-muted)] lg:flex">
                <span>Panel Width:</span>
                <button
                  type="button"
                  onClick={() => setRightWidthPct(38)}
                  className={`rounded px-2 py-0.5 font-medium ${
                    rightWidthPct === 38
                      ? 'bg-[var(--accent-soft)] text-[var(--accent-primary)]'
                      : 'hover:bg-[var(--bg-elevated)]'
                  }`}
                >
                  Balanced
                </button>
                <button
                  type="button"
                  onClick={() => setRightWidthPct(46)}
                  className={`rounded px-2 py-0.5 font-medium ${
                    rightWidthPct === 46
                      ? 'bg-[var(--accent-soft)] text-[var(--accent-primary)]'
                      : 'hover:bg-[var(--bg-elevated)]'
                  }`}
                >
                  Wide Config
                </button>
              </div>
            ) : null}
          </div>

          <div className="flex flex-col gap-5 lg:flex-row lg:items-start">
            {/* Left Panel: Scrollable Page Thumbnails & Selection */}
            {!leftCollapsed ? (
              <section className="min-w-0 flex-1 space-y-3">
                <div className="surface-card flex flex-wrap items-center justify-between gap-2 p-3">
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
                  </div>

                  <span className="font-mono-tabular text-xs text-[var(--text-secondary)]">
                    {selectedPages.length} of {sourceDocument.pageCount} selected
                  </span>
                </div>

                <div className="surface-card max-h-[calc(100vh-19rem)] overflow-y-auto p-4">
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5">
                    {pageNumbers.map((pageNum) => {
                      const selOrder = selectedOrderMap.get(pageNum);
                      const isSelected = selOrder !== undefined;

                      return (
                        <div
                          key={pageNum}
                          onClick={(e) =>
                            selectPage(pageNum, {
                              range: e.shiftKey,
                              additive: e.ctrlKey || e.metaKey,
                            })
                          }
                          className={`group relative flex cursor-pointer flex-col rounded-[var(--radius-md)] border p-2 select-none transition-all duration-150 ${
                            isSelected
                              ? 'border-[var(--accent-primary)] ring-2 ring-[var(--accent-primary)]/25 bg-[var(--accent-soft)]'
                              : 'border-[var(--border-subtle)] bg-[var(--bg-card)] hover:border-[var(--border-strong)]'
                          }`}
                        >
                          <div className="mb-1.5 flex items-center justify-between text-[11px] tabular-nums">
                            <div className="flex items-center gap-1.5">
                              <input
                                type="checkbox"
                                checked={isSelected}
                                aria-label={`Select page ${pageNum}`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  selectPage(pageNum, {
                                    range: e.shiftKey,
                                    additive: e.ctrlKey || e.metaKey,
                                  });
                                }}
                                onChange={() => {}}
                                className="h-3.5 w-3.5 cursor-pointer accent-[var(--accent-primary)]"
                              />
                              <span className="font-mono-tabular font-semibold text-[var(--text-primary)]">
                                p. {pageNum}
                              </span>
                            </div>

                            {isSelected ? (
                              <span className="font-mono-tabular font-semibold text-[var(--accent-primary)]">
                                #{selOrder}
                              </span>
                            ) : null}
                          </div>

                          <div className="flex aspect-[3/4] w-full items-center justify-center overflow-hidden rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-white">
                            <SplitPageThumb
                              pdfDoc={pdfProxy}
                              pageNumber={pageNum}
                              width={168}
                              className="h-full w-full"
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <p className="px-0.5 text-[11px] text-[var(--text-muted)]">
                  Tip: Click pages in the order you want them extracted, Shift+click
                  for range selection, or Ctrl/Cmd+click for multi-select.
                </p>
              </section>
            ) : null}

            {/* Right Panel: Split Configuration */}
            {!rightCollapsed ? (
              <aside
                className={`shrink-0 ${
                  leftCollapsed
                    ? 'w-full'
                    : rightWidthPct === 46
                      ? 'w-full lg:w-[46%]'
                      : 'w-full lg:w-[38%]'
                }`}
              >
                <SplitModePanel
                  totalPages={sourceDocument.pageCount}
                  selectedPages={selectedPages}
                  splitMode={splitMode}
                  pageRangesInput={pageRangesInput}
                  preserveRangeOrder={preserveRangeOrder}
                  splitInterval={splitInterval}
                  groupCount={groupCount}
                  filenamePrefix={exportSettings.filenamePrefix}
                  customFilename={exportSettings.customFilename}
                  outputGroups={outputGroups}
                  validationError={rangeValidationError}
                  validationWarning={rangeWarning}
                  onChangeMode={updateSplitMode}
                  onChangeRanges={updatePageRanges}
                  onChangePreserveOrder={setPreserveRangeOrder}
                  onChangeInterval={updateSplitInterval}
                  onChangeGroupCount={updateGroupCount}
                  onChangePrefix={(val) =>
                    setExportSettings({ filenamePrefix: val })
                  }
                  onChangeCustomFilename={(val) =>
                    setExportSettings({ customFilename: val })
                  }
                  onSortSelectedAscending={() =>
                    selectPages([...selectedPages].sort((a, b) => a - b))
                  }
                  onOpenPreview={() => setPreviewMode(true)}
                  onOpenExport={() => {
                    resetSplitStatus();
                    setExportDialogOpen(true);
                  }}
                />
              </aside>
            ) : null}
          </div>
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
              Drop PDF to Load in Split Workspace
            </h3>
            <p className="mt-1.5 text-sm text-[var(--text-secondary)]">
              Release to inspect pages and configure local PDF splitting.
            </p>
          </div>
        </div>
      ) : null}

      <SplitExportDialog
        open={exportDialogOpen}
        onClose={() => setExportDialogOpen(false)}
        onOpenGeneratedPdf={handleOpenGeneratedPdf}
        onSplitAnother={() => {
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
