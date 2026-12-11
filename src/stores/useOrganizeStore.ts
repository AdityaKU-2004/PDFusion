import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { stripPdfExtension } from '@/src/services/pdf/splitRangeUtils';
import type {
  DeletedPageEntry,
  OrganizeExportSettings,
  OrganizeHistorySnapshot,
  OrganizeProgressEvent,
  OrganizeResultSummary,
  OrganizeSourceDocument,
  OrganizeStage,
  OrganizeViewMode,
  OrganizedPageItem,
  PdfDocumentRecord,
  RotationAngle,
} from '@/src/types';

const MAX_UNDO_HISTORY = 80;

function createOrganizedPageId(pageNum: number): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `org-p${pageNum}-${crypto.randomUUID().slice(0, 8)}`;
  }
  return `org-p${pageNum}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export function normalizeRotation(deg: number): RotationAngle {
  const norm = ((deg % 360) + 360) % 360;
  if (norm === 90) return 90;
  if (norm === 180) return 180;
  if (norm === 270) return 270;
  return 0;
}

function arrayMove<T>(items: T[], fromIndex: number, toIndex: number): T[] {
  const next = [...items];
  const [moved] = next.splice(fromIndex, 1);
  if (moved === undefined) return items;
  next.splice(toIndex, 0, moved);
  return next;
}

function createSnapshot(
  orderedPages: OrganizedPageItem[],
  deletedPages: DeletedPageEntry[],
  selectedPageIds: string[],
  label: string
): OrganizeHistorySnapshot {
  return {
    orderedPages: orderedPages.map((p) => ({ ...p })),
    deletedPages: deletedPages.map((d) => ({
      previousIndex: d.previousIndex,
      page: { ...d.page },
    })),
    selectedPageIds: [...selectedPageIds],
    label,
  };
}

interface OrganizeState {
  sourceDocument: OrganizeSourceDocument | null;
  orderedPages: OrganizedPageItem[];
  selectedPageIds: string[];
  lastClickedPageId: string | null;
  deletedPages: DeletedPageEntry[];
  undoStack: OrganizeHistorySnapshot[];
  redoStack: OrganizeHistorySnapshot[];
  activeView: OrganizeViewMode;
  thumbnailSize: number;
  searchPageQuery: string;
  exportSettings: OrganizeExportSettings;
  processingProgress: OrganizeProgressEvent;
  processingStatus: OrganizeStage;
  processingError: string | null;
  lastOrganizeResult: OrganizeResultSummary | null;

  // Actions
  setSourceDocument: (
    doc: PdfDocumentRecord,
    baseRotations?: Record<number, RotationAngle>,
    password?: string
  ) => void;
  updateBaseRotations: (baseRotations: Record<number, RotationAngle>) => void;
  selectPage: (
    pageId: string,
    options?: { additive?: boolean; range?: boolean; visiblePageIds?: string[] }
  ) => void;
  selectAllPages: () => void;
  deselectAllPages: () => void;
  invertSelection: () => void;
  setActiveView: (view: OrganizeViewMode) => void;
  setThumbnailSize: (size: number) => void;
  setSearchPageQuery: (query: string) => void;

  reorderPages: (activePageId: string, overPageId: string) => void;
  movePageToIndex: (pageId: string, targetIndex: number) => void;
  rotatePages: (pageIds: string[], deltaDegrees: RotationAngle) => void;
  rotateAllPages: (deltaDegrees: RotationAngle) => void;
  deletePages: (pageIds: string[]) => void;
  duplicatePages: (pageIds: string[], position?: 'after' | 'end') => void;
  restoreDeletedPage: (pageId: string) => void;
  restoreAllDeletedPages: () => void;

  undo: () => void;
  redo: () => void;
  clearChanges: () => void;

  setExportSettings: (patch: Partial<OrganizeExportSettings>) => void;
  startOrganize: () => void;
  updateOrganizeProgress: (event: OrganizeProgressEvent) => void;
  completeOrganize: (summary: OrganizeResultSummary) => void;
  failOrganize: (stage: 'error' | 'cancelled', message: string) => void;
  resetOrganizeStatus: () => void;
  clearWorkspace: () => void;
}

const DEFAULT_PROGRESS: OrganizeProgressEvent = {
  stage: 'idle',
  percent: 0,
  message: 'Ready to organize',
};

const DEFAULT_EXPORT_SETTINGS: OrganizeExportSettings = {
  fileName: 'PDFusion_Organized.pdf',
  outputDirectory: '~/Documents/PDFusion Exports',
  outputPath: '',
  overwriteConfirmed: false,
  openAfterCompletion: true,
};

function buildInitialPages(
  pageCount: number,
  baseRotations?: Record<number, RotationAngle>
): OrganizedPageItem[] {
  const items: OrganizedPageItem[] = [];
  for (let p = 1; p <= pageCount; p++) {
    items.push({
      id: createOrganizedPageId(p),
      originalPageNumber: p,
      rotationDelta: 0,
      baseRotation: baseRotations?.[p] ?? 0,
      selected: false,
      isDuplicate: false,
    });
  }
  return items;
}

export const useOrganizeStore = create<OrganizeState>()(
  persist(
    (set, get) => ({
      sourceDocument: null,
      orderedPages: [],
      selectedPageIds: [],
      lastClickedPageId: null,
      deletedPages: [],
      undoStack: [],
      redoStack: [],
      activeView: 'grid',
      thumbnailSize: 168,
      searchPageQuery: '',
      exportSettings: DEFAULT_EXPORT_SETTINGS,
      processingProgress: DEFAULT_PROGRESS,
      processingStatus: 'idle',
      processingError: null,
      lastOrganizeResult: null,

      setSourceDocument: (doc, baseRotations, password) =>
        set((state) => {
          const sourceDoc: OrganizeSourceDocument = {
            documentId: doc.id,
            name: doc.name,
            filePath: doc.filePath,
            sizeBytes: doc.sizeBytes,
            pageCount: doc.pageCount,
            thumbnailDataUrl: doc.thumbnailDataUrl,
            sourceKind: doc.sourceKind,
            sessionPassword: password,
          };

          const baseName = stripPdfExtension(doc.name);
          return {
            sourceDocument: sourceDoc,
            orderedPages: buildInitialPages(doc.pageCount, baseRotations),
            selectedPageIds: [],
            lastClickedPageId: null,
            deletedPages: [],
            undoStack: [],
            redoStack: [],
            searchPageQuery: '',
            exportSettings: {
              ...state.exportSettings,
              fileName: `${baseName}_Organized.pdf`,
              outputPath: '',
            },
            processingStatus: 'idle',
            processingError: null,
            lastOrganizeResult: null,
            processingProgress: DEFAULT_PROGRESS,
          };
        }),

      updateBaseRotations: (baseRotations) =>
        set((state) => ({
          orderedPages: state.orderedPages.map((p) => ({
            ...p,
            baseRotation: baseRotations[p.originalPageNumber] ?? p.baseRotation,
          })),
        })),

      selectPage: (pageId, options) =>
        set((state) => {
          const orderList =
            options?.visiblePageIds ?? state.orderedPages.map((p) => p.id);

          if (options?.range && state.lastClickedPageId) {
            const anchorIdx = orderList.indexOf(state.lastClickedPageId);
            const targetIdx = orderList.indexOf(pageId);
            if (anchorIdx !== -1 && targetIdx !== -1) {
              const start = Math.min(anchorIdx, targetIdx);
              const end = Math.max(anchorIdx, targetIdx);
              const rangeIds = new Set(orderList.slice(start, end + 1));
              const nextSet = new Set(
                options.additive ? state.selectedPageIds : []
              );
              for (const id of rangeIds) nextSet.add(id);

              return {
                selectedPageIds: Array.from(nextSet),
                orderedPages: state.orderedPages.map((p) => ({
                  ...p,
                  selected: nextSet.has(p.id),
                })),
              };
            }
          }

          if (options?.additive) {
            const exists = state.selectedPageIds.includes(pageId);
            const nextSelected = exists
              ? state.selectedPageIds.filter((id) => id !== pageId)
              : [...state.selectedPageIds, pageId];
            const nextSet = new Set(nextSelected);
            return {
              selectedPageIds: nextSelected,
              lastClickedPageId: pageId,
              orderedPages: state.orderedPages.map((p) => ({
                ...p,
                selected: nextSet.has(p.id),
              })),
            };
          }

          const target = state.orderedPages.find((p) => p.id === pageId);
          const nextVal = target ? !target.selected : true;
          const nextSet = new Set(state.selectedPageIds);
          if (nextVal) {
            nextSet.add(pageId);
          } else {
            nextSet.delete(pageId);
          }

          return {
            selectedPageIds: Array.from(nextSet),
            lastClickedPageId: pageId,
            orderedPages: state.orderedPages.map((p) =>
              p.id === pageId ? { ...p, selected: nextVal } : p
            ),
          };
        }),

      selectAllPages: () =>
        set((state) => ({
          orderedPages: state.orderedPages.map((p) => ({ ...p, selected: true })),
          selectedPageIds: state.orderedPages.map((p) => p.id),
        })),

      deselectAllPages: () =>
        set((state) => ({
          orderedPages: state.orderedPages.map((p) => ({ ...p, selected: false })),
          selectedPageIds: [],
        })),

      invertSelection: () =>
        set((state) => {
          const nextPages = state.orderedPages.map((p) => ({
            ...p,
            selected: !p.selected,
          }));
          return {
            orderedPages: nextPages,
            selectedPageIds: nextPages.filter((p) => p.selected).map((p) => p.id),
          };
        }),

      setActiveView: (activeView) => set({ activeView }),
      setThumbnailSize: (size) =>
        set({ thumbnailSize: Math.max(116, Math.min(280, Math.round(size))) }),
      setSearchPageQuery: (searchPageQuery) => set({ searchPageQuery }),

      reorderPages: (activePageId, overPageId) =>
        set((state) => {
          if (activePageId === overPageId) return state;
          const activeIndex = state.orderedPages.findIndex(
            (p) => p.id === activePageId
          );
          const overIndex = state.orderedPages.findIndex(
            (p) => p.id === overPageId
          );
          if (activeIndex === -1 || overIndex === -1) return state;

          const snapshot = createSnapshot(
            state.orderedPages,
            state.deletedPages,
            state.selectedPageIds,
            'Reorder pages'
          );

          const selectedSet = new Set(state.selectedPageIds);
          let nextPages: OrganizedPageItem[];
          if (selectedSet.has(activePageId) && selectedSet.size > 1) {
            const moving = state.orderedPages.filter((p) =>
              selectedSet.has(p.id)
            );
            const remaining = state.orderedPages.filter(
              (p) => !selectedSet.has(p.id)
            );
            const overPage = state.orderedPages[overIndex];
            let targetIndex = remaining.findIndex((p) => p.id === overPage.id);
            if (targetIndex === -1) {
              targetIndex = activeIndex < overIndex ? remaining.length : 0;
            } else if (activeIndex < overIndex) {
              targetIndex += 1;
            }
            nextPages = [
              ...remaining.slice(0, targetIndex),
              ...moving,
              ...remaining.slice(targetIndex),
            ];
          } else {
            nextPages = arrayMove(state.orderedPages, activeIndex, overIndex);
          }

          return {
            orderedPages: nextPages,
            undoStack: [...state.undoStack.slice(-(MAX_UNDO_HISTORY - 1)), snapshot],
            redoStack: [],
          };
        }),

      movePageToIndex: (pageId, targetIndex) =>
        set((state) => {
          const fromIndex = state.orderedPages.findIndex((p) => p.id === pageId);
          if (fromIndex === -1) return state;
          const clamped = Math.max(
            0,
            Math.min(state.orderedPages.length - 1, targetIndex)
          );
          if (fromIndex === clamped) return state;

          const snapshot = createSnapshot(
            state.orderedPages,
            state.deletedPages,
            state.selectedPageIds,
            'Move page'
          );

          return {
            orderedPages: arrayMove(state.orderedPages, fromIndex, clamped),
            undoStack: [...state.undoStack.slice(-(MAX_UNDO_HISTORY - 1)), snapshot],
            redoStack: [],
          };
        }),

      rotatePages: (pageIds, deltaDegrees) =>
        set((state) => {
          const targetSet = new Set(pageIds);
          if (targetSet.size === 0 || deltaDegrees === 0) return state;

          const snapshot = createSnapshot(
            state.orderedPages,
            state.deletedPages,
            state.selectedPageIds,
            `Rotate ${targetSet.size === 1 ? 'page' : 'pages'}`
          );

          return {
            orderedPages: state.orderedPages.map((p) =>
              targetSet.has(p.id)
                ? {
                    ...p,
                    rotationDelta: normalizeRotation(p.rotationDelta + deltaDegrees),
                  }
                : p
            ),
            undoStack: [...state.undoStack.slice(-(MAX_UNDO_HISTORY - 1)), snapshot],
            redoStack: [],
          };
        }),

      rotateAllPages: (deltaDegrees) =>
        set((state) => {
          if (state.orderedPages.length === 0 || deltaDegrees === 0) return state;
          const snapshot = createSnapshot(
            state.orderedPages,
            state.deletedPages,
            state.selectedPageIds,
            'Rotate all pages'
          );

          return {
            orderedPages: state.orderedPages.map((p) => ({
              ...p,
              rotationDelta: normalizeRotation(p.rotationDelta + deltaDegrees),
            })),
            undoStack: [...state.undoStack.slice(-(MAX_UNDO_HISTORY - 1)), snapshot],
            redoStack: [],
          };
        }),

      deletePages: (pageIds) =>
        set((state) => {
          const deleteSet = new Set(pageIds);
          if (deleteSet.size === 0) return state;

          const snapshot = createSnapshot(
            state.orderedPages,
            state.deletedPages,
            state.selectedPageIds,
            `Delete ${deleteSet.size === 1 ? 'page' : 'pages'}`
          );

          const newlyDeleted: DeletedPageEntry[] = [];
          state.orderedPages.forEach((p, idx) => {
            if (deleteSet.has(p.id)) {
              newlyDeleted.push({
                page: { ...p, selected: false },
                previousIndex: idx,
              });
            }
          });

          const remaining = state.orderedPages.filter(
            (p) => !deleteSet.has(p.id)
          );

          return {
            orderedPages: remaining,
            deletedPages: [...state.deletedPages, ...newlyDeleted],
            selectedPageIds: state.selectedPageIds.filter(
              (id) => !deleteSet.has(id)
            ),
            undoStack: [...state.undoStack.slice(-(MAX_UNDO_HISTORY - 1)), snapshot],
            redoStack: [],
          };
        }),

      duplicatePages: (pageIds, position = 'after') =>
        set((state) => {
          const targetSet = new Set(pageIds);
          if (targetSet.size === 0) return state;

          const snapshot = createSnapshot(
            state.orderedPages,
            state.deletedPages,
            state.selectedPageIds,
            `Duplicate ${targetSet.size === 1 ? 'page' : 'pages'}`
          );

          const nextPages: OrganizedPageItem[] = [];
          const newDupIds: string[] = [];

          if (position === 'end') {
            for (const p of state.orderedPages) {
              nextPages.push(p);
            }
            for (const p of state.orderedPages) {
              if (targetSet.has(p.id)) {
                const dupId = createOrganizedPageId(p.originalPageNumber);
                newDupIds.push(dupId);
                nextPages.push({
                  ...p,
                  id: dupId,
                  selected: false,
                  isDuplicate: true,
                });
              }
            }
          } else {
            for (const p of state.orderedPages) {
              nextPages.push(p);
              if (targetSet.has(p.id)) {
                const dupId = createOrganizedPageId(p.originalPageNumber);
                newDupIds.push(dupId);
                nextPages.push({
                  ...p,
                  id: dupId,
                  selected: false,
                  isDuplicate: true,
                });
              }
            }
          }

          return {
            orderedPages: nextPages,
            undoStack: [...state.undoStack.slice(-(MAX_UNDO_HISTORY - 1)), snapshot],
            redoStack: [],
          };
        }),

      restoreDeletedPage: (pageId) =>
        set((state) => {
          const entry = state.deletedPages.find((d) => d.page.id === pageId);
          if (!entry) return state;

          const snapshot = createSnapshot(
            state.orderedPages,
            state.deletedPages,
            state.selectedPageIds,
            'Restore deleted page'
          );

          const next = [...state.orderedPages];
          const insertIdx = Math.max(0, Math.min(next.length, entry.previousIndex));
          next.splice(insertIdx, 0, { ...entry.page, selected: false });

          return {
            orderedPages: next,
            deletedPages: state.deletedPages.filter((d) => d.page.id !== pageId),
            undoStack: [...state.undoStack.slice(-(MAX_UNDO_HISTORY - 1)), snapshot],
            redoStack: [],
          };
        }),

      restoreAllDeletedPages: () =>
        set((state) => {
          if (state.deletedPages.length === 0) return state;

          const snapshot = createSnapshot(
            state.orderedPages,
            state.deletedPages,
            state.selectedPageIds,
            'Restore all deleted pages'
          );

          const next = [...state.orderedPages];
          const sorted = [...state.deletedPages].sort(
            (a, b) => a.previousIndex - b.previousIndex
          );
          for (const entry of sorted) {
            const insertIdx = Math.max(0, Math.min(next.length, entry.previousIndex));
            next.splice(insertIdx, 0, { ...entry.page, selected: false });
          }

          return {
            orderedPages: next,
            deletedPages: [],
            undoStack: [...state.undoStack.slice(-(MAX_UNDO_HISTORY - 1)), snapshot],
            redoStack: [],
          };
        }),

      undo: () =>
        set((state) => {
          if (state.undoStack.length === 0) return state;
          const previous = state.undoStack[state.undoStack.length - 1];
          const currentSnapshot = createSnapshot(
            state.orderedPages,
            state.deletedPages,
            state.selectedPageIds,
            previous.label
          );

          return {
            orderedPages: previous.orderedPages.map((p) => ({ ...p })),
            deletedPages: previous.deletedPages.map((d) => ({
              previousIndex: d.previousIndex,
              page: { ...d.page },
            })),
            selectedPageIds: [...previous.selectedPageIds],
            undoStack: state.undoStack.slice(0, -1),
            redoStack: [...state.redoStack.slice(-(MAX_UNDO_HISTORY - 1)), currentSnapshot],
          };
        }),

      redo: () =>
        set((state) => {
          if (state.redoStack.length === 0) return state;
          const next = state.redoStack[state.redoStack.length - 1];
          const currentSnapshot = createSnapshot(
            state.orderedPages,
            state.deletedPages,
            state.selectedPageIds,
            next.label
          );

          return {
            orderedPages: next.orderedPages.map((p) => ({ ...p })),
            deletedPages: next.deletedPages.map((d) => ({
              previousIndex: d.previousIndex,
              page: { ...d.page },
            })),
            selectedPageIds: [...next.selectedPageIds],
            undoStack: [...state.undoStack.slice(-(MAX_UNDO_HISTORY - 1)), currentSnapshot],
            redoStack: state.redoStack.slice(0, -1),
          };
        }),

      clearChanges: () =>
        set((state) => {
          if (!state.sourceDocument) return state;
          const baseMap: Record<number, RotationAngle> = {};
          for (const p of state.orderedPages) {
            baseMap[p.originalPageNumber] = p.baseRotation;
          }
          for (const d of state.deletedPages) {
            baseMap[d.page.originalPageNumber] = d.page.baseRotation;
          }
          const snapshot = createSnapshot(
            state.orderedPages,
            state.deletedPages,
            state.selectedPageIds,
            'Reset workspace changes'
          );

          return {
            orderedPages: buildInitialPages(state.sourceDocument.pageCount, baseMap),
            deletedPages: [],
            selectedPageIds: [],
            lastClickedPageId: null,
            undoStack: [...state.undoStack.slice(-(MAX_UNDO_HISTORY - 1)), snapshot],
            redoStack: [],
          };
        }),

      setExportSettings: (patch) =>
        set((state) => ({
          exportSettings: { ...state.exportSettings, ...patch },
        })),

      startOrganize: () =>
        set({
          processingStatus: 'reading',
          processingError: null,
          lastOrganizeResult: null,
          processingProgress: {
            stage: 'reading',
            percent: 5,
            message: 'Reading source document...',
          },
        }),

      updateOrganizeProgress: (event) =>
        set({
          processingProgress: event,
          processingStatus: event.stage,
        }),

      completeOrganize: (summary) =>
        set({
          processingStatus: 'completed',
          lastOrganizeResult: summary,
          processingError: null,
          processingProgress: {
            stage: 'completed',
            percent: 100,
            message: 'Completed',
            currentPage: summary.totalPages,
            totalPages: summary.totalPages,
          },
        }),

      failOrganize: (stage, message) =>
        set({
          processingStatus: stage,
          processingError: message,
          processingProgress: {
            stage,
            percent: 0,
            message,
          },
        }),

      resetOrganizeStatus: () =>
        set({
          processingStatus: 'idle',
          processingError: null,
          lastOrganizeResult: null,
          processingProgress: DEFAULT_PROGRESS,
        }),

      clearWorkspace: () =>
        set((state) => ({
          sourceDocument: null,
          orderedPages: [],
          selectedPageIds: [],
          lastClickedPageId: null,
          deletedPages: [],
          undoStack: [],
          redoStack: [],
          searchPageQuery: '',
          processingStatus: 'idle',
          processingError: null,
          lastOrganizeResult: null,
          processingProgress: DEFAULT_PROGRESS,
          exportSettings: {
            ...DEFAULT_EXPORT_SETTINGS,
            outputDirectory: state.exportSettings.outputDirectory,
          },
        })),
    }),
    {
      name: 'pdfusion-organize-workspace-v1',
      partialize: (state) => ({
        sourceDocument:
          state.sourceDocument && state.sourceDocument.sourceKind === 'tauri-path'
            ? {
                ...state.sourceDocument,
                sessionPassword: undefined,
                thumbnailDataUrl:
                  state.sourceDocument.thumbnailDataUrl &&
                  state.sourceDocument.thumbnailDataUrl.length < 40_000
                    ? state.sourceDocument.thumbnailDataUrl
                    : null,
              }
            : null,
        activeView: state.activeView,
        thumbnailSize: state.thumbnailSize,
        exportSettings: state.exportSettings,
      }),
    }
  )
);
