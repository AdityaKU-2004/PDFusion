import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type {
  MergeOutputSettings,
  MergeProgressEvent,
  MergeResultSummary,
  MergeSourceDocument,
  MergeStage,
  MergePageReference,
  PdfDocumentRecord,
  RemovedMergePageSnapshot,
} from '@/src/types';

function createPageInstanceId(docId: string, pageNum: number): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${docId}-p${pageNum}-${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${docId}-p${pageNum}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function reindexPages(pages: MergePageReference[]): MergePageReference[] {
  return pages.map((page, index) => ({
    ...page,
    outputPosition: index + 1,
  }));
}

function arrayMove<T>(items: T[], fromIndex: number, toIndex: number): T[] {
  const next = [...items];
  const [moved] = next.splice(fromIndex, 1);
  if (moved === undefined) return items;
  next.splice(toIndex, 0, moved);
  return next;
}

interface MergeState {
  sourceDocuments: MergeSourceDocument[];
  orderedPages: MergePageReference[];
  removedHistory: RemovedMergePageSnapshot[];
  selectedPageIds: string[];
  lastClickedPageId: string | null;
  activeDocumentId: string | null;
  isDragging: boolean;
  isPreviewMode: boolean;
  mergeProgress: MergeProgressEvent;
  mergeStatus: MergeStage;
  mergeError: string | null;
  lastMergeResult: MergeResultSummary | null;
  outputSettings: MergeOutputSettings;

  // Actions
  addDocuments: (docs: PdfDocumentRecord[], passwords?: Record<string, string>) => void;
  removeDocument: (documentId: string) => void;
  reorderDocuments: (activeDocId: string, overDocId: string) => void;
  toggleDocumentCollapsed: (documentId: string) => void;
  setActiveDocumentId: (documentId: string | null) => void;

  selectPage: (
    pageId: string,
    options?: { additive?: boolean; range?: boolean; visiblePageOrder?: string[] }
  ) => void;
  selectMultiplePages: (pageIds: string[]) => void;
  selectDocumentPages: (documentId: string, selected: boolean) => void;
  selectAllPages: () => void;
  deselectAllPages: () => void;
  invertSelection: () => void;

  reorderPages: (activePageId: string, overPageId: string) => void;
  movePagesToDocumentPosition: (
    pageIds: string[],
    targetDocId: string,
    insertAtIndex?: number
  ) => void;
  moveSelectedPagesToStart: () => void;
  moveSelectedPagesToEnd: () => void;
  duplicatePages: (pageIds: string[]) => void;
  removePages: (pageIds: string[]) => void;
  restoreLastRemovedPages: () => void;
  restoreAllRemovedPages: () => void;

  setIsDragging: (isDragging: boolean) => void;
  setPreviewMode: (isPreviewMode: boolean) => void;
  setOutputSettings: (patch: Partial<MergeOutputSettings>) => void;
  startMerge: () => void;
  updateMergeProgress: (event: MergeProgressEvent) => void;
  completeMerge: (summary: MergeResultSummary) => void;
  failMerge: (stage: 'error' | 'cancelled', message: string) => void;
  resetMergeState: () => void;
  clearWorkspace: () => void;
}

const DEFAULT_PROGRESS: MergeProgressEvent = {
  stage: 'idle',
  percent: 0,
  message: 'Ready to merge',
};

const DEFAULT_OUTPUT_SETTINGS: MergeOutputSettings = {
  fileName: 'PDFusion_Merged.pdf',
  outputDirectory: '~/Documents/PDFusion Exports',
  outputPath: '',
  overwriteConfirmed: false,
  openAfterCompletion: true,
};

export const useMergeStore = create<MergeState>()(
  persist(
    (set, get) => ({
      sourceDocuments: [],
      orderedPages: [],
      removedHistory: [],
      selectedPageIds: [],
      lastClickedPageId: null,
      activeDocumentId: null,
      isDragging: false,
      isPreviewMode: false,
      mergeProgress: DEFAULT_PROGRESS,
      mergeStatus: 'idle',
      mergeError: null,
      lastMergeResult: null,
      outputSettings: DEFAULT_OUTPUT_SETTINGS,

      addDocuments: (docs, passwords) =>
        set((state) => {
          const nextDocs = [...state.sourceDocuments];
          const nextPages = [...state.orderedPages];
          let nextActiveId = state.activeDocumentId;

          for (const doc of docs) {
            if (doc.pageCount <= 0) continue;
            const alreadyAdded = nextDocs.some(
              (existing) => existing.documentId === doc.id
            );
            if (alreadyAdded) {
              // Update password/thumbnail if re-added, keep user's existing page selection
              const idx = nextDocs.findIndex((d) => d.documentId === doc.id);
              if (idx !== -1) {
                nextDocs[idx] = {
                  ...nextDocs[idx],
                  filePath: doc.filePath,
                  thumbnailDataUrl:
                    doc.thumbnailDataUrl ?? nextDocs[idx].thumbnailDataUrl,
                  sessionPassword:
                    passwords?.[doc.id] ?? nextDocs[idx].sessionPassword,
                };
              }
              continue;
            }

            const sourceDoc: MergeSourceDocument = {
              documentId: doc.id,
              name: doc.name,
              filePath: doc.filePath,
              sizeBytes: doc.sizeBytes,
              pageCount: doc.pageCount,
              thumbnailDataUrl: doc.thumbnailDataUrl,
              sourceKind: doc.sourceKind,
              collapsed: false,
              sessionPassword: passwords?.[doc.id],
            };
            nextDocs.push(sourceDoc);
            if (!nextActiveId) {
              nextActiveId = doc.id;
            }

            for (let p = 1; p <= doc.pageCount; p++) {
              nextPages.push({
                id: createPageInstanceId(doc.id, p),
                sourceDocumentId: doc.id,
                sourceDocumentName: doc.name,
                sourceFilePath: doc.filePath,
                originalPageNumber: p,
                outputPosition: nextPages.length + 1,
                selected: true,
              });
            }
          }

          return {
            sourceDocuments: nextDocs,
            orderedPages: reindexPages(nextPages),
            activeDocumentId: nextActiveId,
            mergeError: null,
          };
        }),

      removeDocument: (documentId) =>
        set((state) => {
          const nextDocs = state.sourceDocuments.filter(
            (d) => d.documentId !== documentId
          );
          const nextPages = reindexPages(
            state.orderedPages.filter((p) => p.sourceDocumentId !== documentId)
          );
          const remainingIds = new Set(nextPages.map((p) => p.id));
          return {
            sourceDocuments: nextDocs,
            orderedPages: nextPages,
            removedHistory: state.removedHistory.filter(
              (r) => r.page.sourceDocumentId !== documentId
            ),
            selectedPageIds: state.selectedPageIds.filter((id) =>
              remainingIds.has(id)
            ),
            activeDocumentId:
              state.activeDocumentId === documentId
                ? nextDocs[0]?.documentId ?? null
                : state.activeDocumentId,
            isPreviewMode: nextPages.length === 0 ? false : state.isPreviewMode,
          };
        }),

      reorderDocuments: (activeDocId, overDocId) =>
        set((state) => {
          if (activeDocId === overDocId) return state;
          const oldIndex = state.sourceDocuments.findIndex(
            (d) => d.documentId === activeDocId
          );
          const newIndex = state.sourceDocuments.findIndex(
            (d) => d.documentId === overDocId
          );
          if (oldIndex === -1 || newIndex === -1) return state;

          const nextDocs = arrayMove(state.sourceDocuments, oldIndex, newIndex);
          // Re-group orderedPages to match the new document order while preserving intra-document order
          const pagesByDoc = new Map<string, MergePageReference[]>();
          for (const doc of nextDocs) {
            pagesByDoc.set(doc.documentId, []);
          }
          for (const page of state.orderedPages) {
            const bucket = pagesByDoc.get(page.sourceDocumentId);
            if (bucket) {
              bucket.push(page);
            }
          }
          const nextPages: MergePageReference[] = [];
          for (const doc of nextDocs) {
            const bucket = pagesByDoc.get(doc.documentId);
            if (bucket) nextPages.push(...bucket);
          }

          return {
            sourceDocuments: nextDocs,
            orderedPages: reindexPages(nextPages),
          };
        }),

      toggleDocumentCollapsed: (documentId) =>
        set((state) => ({
          sourceDocuments: state.sourceDocuments.map((d) =>
            d.documentId === documentId ? { ...d, collapsed: !d.collapsed } : d
          ),
        })),

      setActiveDocumentId: (activeDocumentId) => set({ activeDocumentId }),

      selectPage: (pageId, options) =>
        set((state) => {
          const orderList =
            options?.visiblePageOrder ?? state.orderedPages.map((p) => p.id);

          if (options?.range && state.lastClickedPageId) {
            const anchorIdx = orderList.indexOf(state.lastClickedPageId);
            const targetIdx = orderList.indexOf(pageId);
            if (anchorIdx !== -1 && targetIdx !== -1) {
              const start = Math.min(anchorIdx, targetIdx);
              const end = Math.max(anchorIdx, targetIdx);
              const rangeIds = new Set(orderList.slice(start, end + 1));
              const nextSelectedSet = new Set(
                options.additive ? state.selectedPageIds : []
              );
              for (const id of rangeIds) {
                nextSelectedSet.add(id);
              }
              return {
                selectedPageIds: Array.from(nextSelectedSet),
                orderedPages: state.orderedPages.map((p) => ({
                  ...p,
                  selected: nextSelectedSet.has(p.id),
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

          const targetPage = state.orderedPages.find((p) => p.id === pageId);
          const nextSelectedState = targetPage ? !targetPage.selected : true;
          const nextSet = new Set(state.selectedPageIds);
          if (nextSelectedState) {
            nextSet.add(pageId);
          } else {
            nextSet.delete(pageId);
          }

          return {
            selectedPageIds: Array.from(nextSet),
            lastClickedPageId: pageId,
            orderedPages: state.orderedPages.map((p) =>
              p.id === pageId ? { ...p, selected: nextSelectedState } : p
            ),
          };
        }),

      selectMultiplePages: (pageIds) =>
        set((state) => {
          const nextSet = new Set(pageIds);
          return {
            selectedPageIds: Array.from(nextSet),
            orderedPages: state.orderedPages.map((p) => ({
              ...p,
              selected: nextSet.has(p.id),
            })),
          };
        }),

      selectDocumentPages: (documentId, selected) =>
        set((state) => {
          const nextPages = state.orderedPages.map((p) =>
            p.sourceDocumentId === documentId ? { ...p, selected } : p
          );
          return {
            orderedPages: nextPages,
            selectedPageIds: nextPages.filter((p) => p.selected).map((p) => p.id),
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

          // Multi-select drag: if active page is part of a multi-selection (>1), move all selected pages together
          const selectedSet = new Set(state.selectedPageIds);
          if (selectedSet.has(activePageId) && selectedSet.size > 1) {
            const movingPages = state.orderedPages.filter((p) =>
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
            const next = [
              ...remaining.slice(0, targetIndex),
              ...movingPages,
              ...remaining.slice(targetIndex),
            ];
            return { orderedPages: reindexPages(next) };
          }

          return {
            orderedPages: reindexPages(
              arrayMove(state.orderedPages, activeIndex, overIndex)
            ),
          };
        }),

      movePagesToDocumentPosition: (pageIds, targetDocId, insertAtIndex) =>
        set((state) => {
          const moveSet = new Set(pageIds);
          const moving = state.orderedPages.filter((p) => moveSet.has(p.id));
          if (moving.length === 0) return state;

          const remaining = state.orderedPages.filter((p) => !moveSet.has(p.id));
          let insertionPoint = insertAtIndex;
          if (insertionPoint === undefined) {
            let lastDocPageIdx = -1;
            remaining.forEach((p, idx) => {
              if (p.sourceDocumentId === targetDocId) lastDocPageIdx = idx;
            });
            insertionPoint =
              lastDocPageIdx !== -1 ? lastDocPageIdx + 1 : remaining.length;
          }

          const clamped = Math.max(0, Math.min(remaining.length, insertionPoint));
          const next = [
            ...remaining.slice(0, clamped),
            ...moving,
            ...remaining.slice(clamped),
          ];
          return { orderedPages: reindexPages(next) };
        }),

      moveSelectedPagesToStart: () =>
        set((state) => {
          const selectedSet = new Set(state.selectedPageIds);
          if (selectedSet.size === 0) return state;
          const moving = state.orderedPages.filter((p) => selectedSet.has(p.id));
          const rest = state.orderedPages.filter((p) => !selectedSet.has(p.id));
          return { orderedPages: reindexPages([...moving, ...rest]) };
        }),

      moveSelectedPagesToEnd: () =>
        set((state) => {
          const selectedSet = new Set(state.selectedPageIds);
          if (selectedSet.size === 0) return state;
          const moving = state.orderedPages.filter((p) => selectedSet.has(p.id));
          const rest = state.orderedPages.filter((p) => !selectedSet.has(p.id));
          return { orderedPages: reindexPages([...rest, ...moving]) };
        }),

      duplicatePages: (pageIds) =>
        set((state) => {
          const targetSet = new Set(pageIds);
          if (targetSet.size === 0) return state;

          const nextPages: MergePageReference[] = [];
          for (const page of state.orderedPages) {
            nextPages.push(page);
            if (targetSet.has(page.id)) {
              nextPages.push({
                ...page,
                id: createPageInstanceId(
                  page.sourceDocumentId,
                  page.originalPageNumber
                ),
                selected: true,
              });
            }
          }

          return {
            orderedPages: reindexPages(nextPages),
            selectedPageIds: nextPages.filter((p) => p.selected).map((p) => p.id),
          };
        }),

      removePages: (pageIds) =>
        set((state) => {
          const removeSet = new Set(pageIds);
          if (removeSet.size === 0) return state;

          const removedSnapshots: RemovedMergePageSnapshot[] = [];
          state.orderedPages.forEach((page, index) => {
            if (removeSet.has(page.id)) {
              removedSnapshots.push({ page, previousIndex: index });
            }
          });

          const nextPages = reindexPages(
            state.orderedPages.filter((p) => !removeSet.has(p.id))
          );

          return {
            orderedPages: nextPages,
            removedHistory: [...state.removedHistory, ...removedSnapshots],
            selectedPageIds: state.selectedPageIds.filter(
              (id) => !removeSet.has(id)
            ),
            isPreviewMode: nextPages.length === 0 ? false : state.isPreviewMode,
          };
        }),

      restoreLastRemovedPages: () =>
        set((state) => {
          if (state.removedHistory.length === 0) return state;
          const last = state.removedHistory[state.removedHistory.length - 1];
          const remainingHistory = state.removedHistory.slice(0, -1);
          const next = [...state.orderedPages];
          const insertIdx = Math.max(0, Math.min(next.length, last.previousIndex));
          next.splice(insertIdx, 0, { ...last.page, selected: true });
          return {
            orderedPages: reindexPages(next),
            removedHistory: remainingHistory,
            selectedPageIds: next.filter((p) => p.selected).map((p) => p.id),
          };
        }),

      restoreAllRemovedPages: () =>
        set((state) => {
          if (state.removedHistory.length === 0) return state;
          const next = [...state.orderedPages];
          const sorted = [...state.removedHistory].sort(
            (a, b) => a.previousIndex - b.previousIndex
          );
          for (const snap of sorted) {
            const insertIdx = Math.max(0, Math.min(next.length, snap.previousIndex));
            next.splice(insertIdx, 0, { ...snap.page, selected: true });
          }
          return {
            orderedPages: reindexPages(next),
            removedHistory: [],
            selectedPageIds: next.filter((p) => p.selected).map((p) => p.id),
          };
        }),

      setIsDragging: (isDragging) => set({ isDragging }),
      setPreviewMode: (isPreviewMode) => set({ isPreviewMode }),
      setOutputSettings: (patch) =>
        set((state) => ({
          outputSettings: { ...state.outputSettings, ...patch },
        })),

      startMerge: () =>
        set({
          mergeStatus: 'preparing',
          mergeError: null,
          lastMergeResult: null,
          mergeProgress: {
            stage: 'preparing',
            percent: 5,
            message: 'Preparing documents...',
          },
        }),

      updateMergeProgress: (event) =>
        set({
          mergeProgress: event,
          mergeStatus: event.stage,
        }),

      completeMerge: (summary) =>
        set({
          mergeStatus: 'completed',
          lastMergeResult: summary,
          mergeError: null,
          mergeProgress: {
            stage: 'completed',
            percent: 100,
            message: 'Completed',
            currentPage: summary.totalPages,
            totalPages: summary.totalPages,
          },
        }),

      failMerge: (stage, message) =>
        set({
          mergeStatus: stage,
          mergeError: message,
          mergeProgress: {
            stage,
            percent: 0,
            message,
          },
        }),

      resetMergeState: () =>
        set({
          mergeStatus: 'idle',
          mergeError: null,
          lastMergeResult: null,
          mergeProgress: DEFAULT_PROGRESS,
        }),

      clearWorkspace: () =>
        set({
          sourceDocuments: [],
          orderedPages: [],
          removedHistory: [],
          selectedPageIds: [],
          lastClickedPageId: null,
          activeDocumentId: null,
          isPreviewMode: false,
          mergeStatus: 'idle',
          mergeError: null,
          lastMergeResult: null,
          mergeProgress: DEFAULT_PROGRESS,
        }),
    }),
    {
      name: 'pdfusion-merge-workspace-v1',
      // Persist only lightweight metadata & valid Tauri paths (never binary blobs or passwords)
      partialize: (state) => ({
        sourceDocuments: state.sourceDocuments
          .filter((doc) => doc.sourceKind === 'tauri-path')
          .map((doc) => ({
            ...doc,
            sessionPassword: undefined,
            thumbnailDataUrl:
              doc.thumbnailDataUrl && doc.thumbnailDataUrl.length < 40_000
                ? doc.thumbnailDataUrl
                : null,
          })),
        orderedPages: state.orderedPages.filter((page) =>
          state.sourceDocuments.some(
            (doc) =>
              doc.documentId === page.sourceDocumentId &&
              doc.sourceKind === 'tauri-path'
          )
        ),
        outputSettings: state.outputSettings,
      }),
    }
  )
);
