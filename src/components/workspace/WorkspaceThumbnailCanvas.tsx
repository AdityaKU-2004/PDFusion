import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  SortableContext,
  rectSortingStrategy,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import {
  ArrowRightLeft,
  Columns2,
  Copy,
  CopyPlus,
  Download,
  Eye,
  FilePlus2,
  FileText,
  FolderInput,
  Lock,
  RotateCcw,
  RotateCw,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import { Button } from '@/src/components/ui/Button';
import { getThumbnailBucket } from '@/src/services/pdf/workspaceThumbnailCache';
import type {
  PdfDocumentRecord,
  WorkspaceDocumentEntry,
  WorkspacePageReference,
  WorkspaceThumbnailSize,
  WorkspaceViewMode,
} from '@/src/types';
import { formatFileSize } from '@/src/utils/format';
import { WorkspaceThumbnailItem } from './WorkspaceThumbnailItem';

interface ContextMenuState {
  x: number;
  y: number;
  page: WorkspacePageReference;
  oneBasedIndex: number;
}

interface WorkspaceThumbnailCanvasProps {
  activeDoc: WorkspaceDocumentEntry | null;
  allDocs: WorkspaceDocumentEntry[];
  libraryDocuments: PdfDocumentRecord[];
  selectedPageIds: string[];
  viewMode: WorkspaceViewMode;
  thumbnailSize: WorkspaceThumbnailSize;
  zoomScale: number;
  refreshNonce: number;
  docLoaded: boolean;
  isDraggingPage: boolean;
  draggedPageId: string | null;
  onOpenFiles: () => void;
  onOpenFromLibrary: (doc: PdfDocumentRecord) => void;
  onUnlockDocument: (doc: WorkspaceDocumentEntry) => void;
  onSelectPage: (pageId: string, opts?: { ctrl?: boolean; shift?: boolean }) => void;
  onClearSelection: () => void;
  onPreviewPage: (oneBasedIndex: number) => void;
  onCompareSelected: () => void;
  onRotatePages: (pageIds: string[], delta: 90 | -90 | 180) => void;
  onDuplicatePages: (pageIds: string[]) => void;
  onDeletePages: (pageIds: string[]) => void;
  onCopyToDocument: (pageIds: string[], targetDocId: string) => void;
  onMoveToDocument: (pageIds: string[], targetDocId: string) => void;
  onExportSelected: (pageIds: string[]) => void;
}

const GAP_PX = 14;
const OVERSCAN_ROWS = 4;

export const WorkspaceThumbnailCanvas: React.FC<
  WorkspaceThumbnailCanvasProps
> = ({
  activeDoc,
  allDocs,
  libraryDocuments,
  selectedPageIds,
  viewMode,
  thumbnailSize,
  zoomScale,
  refreshNonce,
  docLoaded,
  draggedPageId,
  onOpenFiles,
  onOpenFromLibrary,
  onUnlockDocument,
  onSelectPage,
  onClearSelection,
  onPreviewPage,
  onCompareSelected,
  onRotatePages,
  onDuplicatePages,
  onDeletePages,
  onCopyToDocument,
  onMoveToDocument,
  onExportSelected,
}) => {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [viewportWidth, setViewportWidth] = useState(900);
  const [viewportHeight, setViewportHeight] = useState(640);
  const [scrollTop, setScrollTop] = useState(0);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [transferMenuOpen, setTransferMenuOpen] = useState<'copy' | 'move' | null>(
    null
  );

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const update = () => {
      setViewportWidth(el.clientWidth);
      setViewportHeight(el.clientHeight);
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [activeDoc?.id]);

  useEffect(() => {
    const closeMenu = () => setContextMenu(null);
    window.addEventListener('click', closeMenu);
    return () => window.removeEventListener('click', closeMenu);
  }, []);

  useEffect(() => {
    setTransferMenuOpen(null);
  }, [selectedPageIds.length, activeDoc?.id]);

  const bucket = getThumbnailBucket(thumbnailSize, zoomScale);
  const targetCardWidth = useMemo(() => {
    const base =
      thumbnailSize === 'small'
        ? 148
        : thumbnailSize === 'large'
          ? 248
          : 192;
    return Math.round(base * zoomScale);
  }, [thumbnailSize, zoomScale]);

  const otherDocs = useMemo(
    () => allDocs.filter((d) => d.id !== activeDoc?.id),
    [allDocs, activeDoc?.id]
  );

  const selectedSet = useMemo(() => new Set(selectedPageIds), [selectedPageIds]);

  const pages = activeDoc?.pages ?? [];
  const innerWidth = Math.max(240, viewportWidth - 40);
  const columnCount =
    viewMode === 'list'
      ? 1
      : Math.max(1, Math.floor((innerWidth + GAP_PX) / (targetCardWidth + GAP_PX)));

  const actualCardWidth =
    viewMode === 'list'
      ? innerWidth
      : Math.max(
          120,
          (innerWidth - GAP_PX * Math.max(0, columnCount - 1)) / columnCount
        );
  const estimatedRowHeight =
    viewMode === 'list'
      ? 78 + 10
      : Math.round(actualCardWidth * 1.33 + 68) + GAP_PX;

  const totalRows = Math.ceil(pages.length / columnCount);
  const startRow = Math.max(
    0,
    Math.floor(scrollTop / estimatedRowHeight) - OVERSCAN_ROWS
  );
  const visibleRows = Math.ceil(viewportHeight / estimatedRowHeight) + 1;
  const endRow = Math.min(
    Math.max(0, totalRows - 1),
    startRow + visibleRows + OVERSCAN_ROWS * 2
  );

  const visibleSlice = useMemo(() => {
    if (pages.length === 0) return [];
    const startIdx = startRow * columnCount;
    const endIdx = Math.min(pages.length, (endRow + 1) * columnCount);
    const items = pages.slice(startIdx, endIdx).map((page, offset) => ({
      page,
      zeroBasedIndex: startIdx + offset,
    }));

    // Keep actively dragged item mounted even during auto-scroll
    if (draggedPageId) {
      const alreadyMounted = items.some((i) => i.page.id === draggedPageId);
      if (!alreadyMounted) {
        const idx = pages.findIndex((p) => p.id === draggedPageId);
        if (idx >= 0) {
          items.unshift({ page: pages[idx], zeroBasedIndex: idx });
        }
      }
    }
    return items;
  }, [columnCount, draggedPageId, endRow, pages, startRow]);

  const topSpacerHeight = startRow * estimatedRowHeight;
  const bottomSpacerHeight = Math.max(
    0,
    (totalRows - (endRow + 1)) * estimatedRowHeight
  );

  if (!activeDoc) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center overflow-y-auto bg-[var(--bg-main)] p-6">
        <div className="w-full max-w-xl rounded-[var(--radius-lg)] border border-dashed border-[var(--border-subtle)] bg-[var(--bg-card)] p-8 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-[var(--radius-md)] bg-[var(--accent-soft)] text-[var(--accent-primary)]">
            <UploadCloud className="h-6 w-6" />
          </div>
          <h3 className="mt-4 text-base font-semibold text-[var(--text-primary)]">
            Open PDFs in Workspace
          </h3>
          <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
            Load one or multiple local PDFs to view lazy-rendered page thumbnails, reorder pages visually, copy or move pages across documents, compare pages side by side, and export clean PDFs locally.
          </p>
          <div className="mt-5 flex justify-center">
            <Button
              variant="primary"
              size="md"
              leftIcon={<FilePlus2 className="h-4 w-4" />}
              onClick={onOpenFiles}
            >
              Add PDF Documents
            </Button>
          </div>

          {libraryDocuments.length > 0 ? (
            <div className="mt-6 border-t border-[var(--border-subtle)] pt-5 text-left">
              <p className="mb-2.5 text-xs font-medium text-[var(--text-secondary)]">
                Recent Library Documents
              </p>
              <div className="grid gap-2 sm:grid-cols-2">
                {libraryDocuments.slice(0, 6).map((doc) => (
                  <button
                    key={doc.id}
                    type="button"
                    onClick={() => onOpenFromLibrary(doc)}
                    className="flex items-center gap-2.5 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-main)] px-3 py-2 text-left transition-colors hover:border-[var(--accent-primary)] hover:bg-[var(--bg-elevated)]"
                  >
                    <FileText className="h-4 w-4 shrink-0 text-[var(--accent-primary)]" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-medium text-[var(--text-primary)]">
                        {doc.name}
                      </p>
                      <p className="font-mono-tabular text-[11px] text-[var(--text-muted)]">
                        {doc.pageCount} pages · {formatFileSize(doc.sizeBytes)}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      </div>
    );
  }

  const effectiveContextTargetIds =
    contextMenu && selectedSet.has(contextMenu.page.id)
      ? selectedPageIds
      : contextMenu
        ? [contextMenu.page.id]
        : [];

  return (
    <div className="relative flex min-w-0 flex-1 flex-col overflow-hidden bg-[var(--bg-main)]">
      {/* Active Document Status Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)]/40 px-4 py-2 text-xs">
        <div className="flex min-w-0 items-center gap-2">
          <span className="truncate font-semibold text-[var(--text-primary)]">
            {activeDoc.customLabel ?? activeDoc.name}
          </span>
          <span className="text-[var(--text-muted)]">·</span>
          <span className="font-mono-tabular text-[var(--text-secondary)]">
            {activeDoc.pages.length}{' '}
            {activeDoc.pages.length === 1 ? 'page' : 'pages'}
          </span>
          {activeDoc.modified ? (
            <>
              <span className="text-[var(--text-muted)]">·</span>
              <span className="font-medium text-[var(--accent-primary)]">
                Modified in workspace
              </span>
            </>
          ) : null}
        </div>

        <div className="flex items-center gap-2">
          {!docLoaded && activeDoc.passwordProtected ? (
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<Lock className="h-3.5 w-3.5" />}
              onClick={() => onUnlockDocument(activeDoc)}
            >
              Unlock for Previews
            </Button>
          ) : null}
          <span
            title={activeDoc.filePath}
            className="hidden max-w-xs truncate font-mono-tabular text-[11px] text-[var(--text-muted)] xl:inline"
          >
            {activeDoc.filePath}
          </span>
        </div>
      </div>

      {/* Virtualized Thumbnail Scroll Area */}
      <div
        ref={scrollRef}
        onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
        onClick={(e) => {
          if (e.target === e.currentTarget) {
            onClearSelection();
          }
        }}
        className="relative flex-1 overflow-y-auto p-5"
      >
        <SortableContext
          items={visibleSlice.map((item) => item.page.id)}
          strategy={
            viewMode === 'list'
              ? verticalListSortingStrategy
              : rectSortingStrategy
          }
        >
          {topSpacerHeight > 0 ? (
            <div style={{ height: topSpacerHeight }} aria-hidden="true" />
          ) : null}

          {viewMode === 'list' ? (
            <div className="space-y-2.5">
              {visibleSlice.map(({ page, zeroBasedIndex }) => (
                <WorkspaceThumbnailItem
                  key={page.id}
                  page={page}
                  oneBasedIndex={zeroBasedIndex + 1}
                  isSelected={selectedSet.has(page.id)}
                  viewMode="list"
                  bucket={bucket}
                  refreshNonce={refreshNonce}
                  docLoaded={docLoaded}
                  onSelect={(e) =>
                    onSelectPage(page.id, {
                      ctrl: e.ctrlKey || e.metaKey,
                      shift: e.shiftKey,
                    })
                  }
                  onDoubleClick={() => onPreviewPage(zeroBasedIndex + 1)}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    setContextMenu({
                      x: e.clientX,
                      y: e.clientY,
                      page,
                      oneBasedIndex: zeroBasedIndex + 1,
                    });
                  }}
                  onRotateCw={() => onRotatePages([page.id], 90)}
                  onDuplicate={() => onDuplicatePages([page.id])}
                  onDelete={() => onDeletePages([page.id])}
                  onPreview={() => onPreviewPage(zeroBasedIndex + 1)}
                />
              ))}
            </div>
          ) : (
            <div
              className="grid gap-3.5"
              style={{
                gridTemplateColumns: `repeat(${columnCount}, minmax(0, 1fr))`,
              }}
            >
              {visibleSlice.map(({ page, zeroBasedIndex }) => (
                <WorkspaceThumbnailItem
                  key={page.id}
                  page={page}
                  oneBasedIndex={zeroBasedIndex + 1}
                  isSelected={selectedSet.has(page.id)}
                  viewMode="grid"
                  bucket={bucket}
                  refreshNonce={refreshNonce}
                  docLoaded={docLoaded}
                  onSelect={(e) =>
                    onSelectPage(page.id, {
                      ctrl: e.ctrlKey || e.metaKey,
                      shift: e.shiftKey,
                    })
                  }
                  onDoubleClick={() => onPreviewPage(zeroBasedIndex + 1)}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    setContextMenu({
                      x: e.clientX,
                      y: e.clientY,
                      page,
                      oneBasedIndex: zeroBasedIndex + 1,
                    });
                  }}
                  onRotateCw={() => onRotatePages([page.id], 90)}
                  onDuplicate={() => onDuplicatePages([page.id])}
                  onDelete={() => onDeletePages([page.id])}
                  onPreview={() => onPreviewPage(zeroBasedIndex + 1)}
                />
              ))}
            </div>
          )}

          {bottomSpacerHeight > 0 ? (
            <div style={{ height: bottomSpacerHeight }} aria-hidden="true" />
          ) : null}
        </SortableContext>
      </div>

      {/* Floating Contextual Bulk Action Bar */}
      {selectedPageIds.length > 0 ? (
        <div className="pointer-events-none sticky bottom-4 z-20 flex justify-center px-4 pb-3">
          <div className="pointer-events-auto relative flex flex-wrap items-center gap-1 rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-1.5 shadow-[var(--shadow-elevated)]">
            <span className="font-mono-tabular pr-2 text-xs font-semibold text-[var(--text-primary)]">
              {selectedPageIds.length} selected
            </span>

            <div className="h-4 w-px bg-[var(--border-subtle)]" />

            <button
              type="button"
              onClick={() => onRotatePages(selectedPageIds, -90)}
              title="Rotate counter-clockwise 90°"
              className="inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded px-2 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">90° CCW</span>
            </button>

            <button
              type="button"
              onClick={() => onRotatePages(selectedPageIds, 90)}
              title="Rotate clockwise 90° (R)"
              className="inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded px-2 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
            >
              <RotateCw className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">90° CW</span>
            </button>

            <button
              type="button"
              onClick={() => onDuplicatePages(selectedPageIds)}
              title="Duplicate selected pages (Ctrl+D)"
              className="inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded px-2 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
            >
              <CopyPlus className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Duplicate</span>
            </button>

            {otherDocs.length > 0 ? (
              <>
                <div className="relative">
                  <button
                    type="button"
                    onClick={() =>
                      setTransferMenuOpen((prev) =>
                        prev === 'copy' ? null : 'copy'
                      )
                    }
                    className="inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded px-2 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Copy to</span>
                  </button>

                  {transferMenuOpen === 'copy' ? (
                    <div className="absolute bottom-10 left-0 z-30 w-56 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-card)] p-1.5 shadow-[var(--shadow-elevated)]">
                      <p className="px-2 py-1 text-[11px] font-medium text-[var(--text-muted)]">
                        Copy pages to document
                      </p>
                      {otherDocs.map((doc) => (
                        <button
                          key={doc.id}
                          type="button"
                          onClick={() => {
                            onCopyToDocument(selectedPageIds, doc.id);
                            setTransferMenuOpen(null);
                          }}
                          className="flex w-full items-center justify-between rounded px-2 py-1.5 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
                        >
                          <span className="truncate">
                            {doc.customLabel ?? doc.name}
                          </span>
                          <span className="font-mono-tabular ml-2 shrink-0 text-[11px] text-[var(--text-muted)]">
                            {doc.pages.length}p
                          </span>
                        </button>
                      ))}
                    </div>
                  ) : null}
                </div>

                <div className="relative">
                  <button
                    type="button"
                    onClick={() =>
                      setTransferMenuOpen((prev) =>
                        prev === 'move' ? null : 'move'
                      )
                    }
                    className="inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded px-2 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
                  >
                    <FolderInput className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Move to</span>
                  </button>

                  {transferMenuOpen === 'move' ? (
                    <div className="absolute bottom-10 left-0 z-30 w-56 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-card)] p-1.5 shadow-[var(--shadow-elevated)]">
                      <p className="px-2 py-1 text-[11px] font-medium text-[var(--text-muted)]">
                        Move pages to document
                      </p>
                      {otherDocs.map((doc) => (
                        <button
                          key={doc.id}
                          type="button"
                          onClick={() => {
                            onMoveToDocument(selectedPageIds, doc.id);
                            setTransferMenuOpen(null);
                          }}
                          className="flex w-full items-center justify-between rounded px-2 py-1.5 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
                        >
                          <span className="truncate">
                            {doc.customLabel ?? doc.name}
                          </span>
                          <span className="font-mono-tabular ml-2 shrink-0 text-[11px] text-[var(--text-muted)]">
                            {doc.pages.length}p
                          </span>
                        </button>
                      ))}
                    </div>
                  ) : null}
                </div>
              </>
            ) : null}

            {selectedPageIds.length === 2 ? (
              <button
                type="button"
                onClick={onCompareSelected}
                className="inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded px-2 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
              >
                <Columns2 className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Compare 2</span>
              </button>
            ) : null}

            <button
              type="button"
              onClick={() => onExportSelected(selectedPageIds)}
              title="Export selected pages (Ctrl+E)"
              className="inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded px-2 text-xs font-medium text-[var(--accent-primary)] hover:bg-[var(--accent-soft)]"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export</span>
            </button>

            <button
              type="button"
              onClick={() => onDeletePages(selectedPageIds)}
              title="Delete selected pages (Delete)"
              className="inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded px-2 text-xs font-medium text-[var(--danger-fg)] hover:bg-red-500/10"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Delete</span>
            </button>

            <button
              type="button"
              onClick={onClearSelection}
              aria-label="Clear selection"
              className="flex h-7 w-7 items-center justify-center rounded text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      ) : null}

      {/* Right-Click Context Menu */}
      {contextMenu ? (
        <div
          style={{
            top: Math.min(contextMenu.y, window.innerHeight - 280),
            left: Math.min(contextMenu.x, window.innerWidth - 220),
          }}
          onClick={(e) => e.stopPropagation()}
          className="fixed z-50 w-52 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-card)] p-1.5 shadow-[var(--shadow-elevated)]"
        >
          <p className="px-2.5 py-1 text-[11px] font-medium text-[var(--text-muted)] tabular-nums">
            Page {contextMenu.oneBasedIndex}
            {effectiveContextTargetIds.length > 1
              ? ` (${effectiveContextTargetIds.length} selected)`
              : ''}
          </p>

          <button
            type="button"
            onClick={() => {
              onPreviewPage(contextMenu.oneBasedIndex);
              setContextMenu(null);
            }}
            className="flex w-full items-center gap-2 rounded px-2.5 py-1.5 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
          >
            <Eye className="h-3.5 w-3.5 text-[var(--text-muted)]" />
            <span>Preview Page</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onRotatePages(effectiveContextTargetIds, 90);
              setContextMenu(null);
            }}
            className="flex w-full items-center gap-2 rounded px-2.5 py-1.5 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
          >
            <RotateCw className="h-3.5 w-3.5 text-[var(--text-muted)]" />
            <span>Rotate 90° Clockwise</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onRotatePages(effectiveContextTargetIds, -90);
              setContextMenu(null);
            }}
            className="flex w-full items-center gap-2 rounded px-2.5 py-1.5 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
          >
            <RotateCcw className="h-3.5 w-3.5 text-[var(--text-muted)]" />
            <span>Rotate 90° Counter-CW</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onDuplicatePages(effectiveContextTargetIds);
              setContextMenu(null);
            }}
            className="flex w-full items-center gap-2 rounded px-2.5 py-1.5 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
          >
            <CopyPlus className="h-3.5 w-3.5 text-[var(--text-muted)]" />
            <span>Duplicate Page</span>
          </button>

          {otherDocs.length > 0 ? (
            <button
              type="button"
              onClick={() => {
                onCopyToDocument(effectiveContextTargetIds, otherDocs[0].id);
                setContextMenu(null);
              }}
              className="flex w-full items-center gap-2 rounded px-2.5 py-1.5 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
            >
              <ArrowRightLeft className="h-3.5 w-3.5 text-[var(--text-muted)]" />
              <span className="truncate">
                Copy to {otherDocs[0].customLabel ?? otherDocs[0].name}
              </span>
            </button>
          ) : null}

          <button
            type="button"
            onClick={() => {
              onExportSelected(effectiveContextTargetIds);
              setContextMenu(null);
            }}
            className="flex w-full items-center gap-2 rounded px-2.5 py-1.5 text-left text-xs text-[var(--accent-primary)] hover:bg-[var(--accent-soft)]"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export Selected</span>
          </button>

          <div className="my-1 border-t border-[var(--border-subtle)]" />

          <button
            type="button"
            onClick={() => {
              onDeletePages(effectiveContextTargetIds);
              setContextMenu(null);
            }}
            className="flex w-full items-center gap-2 rounded px-2.5 py-1.5 text-left text-xs text-[var(--danger-fg)] hover:bg-red-500/10"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Delete Page</span>
          </button>
        </div>
      ) : null}
    </div>
  );
};
