import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type {
  PdfDocumentRecord,
  RotationAngle,
  WorkspaceBackendPageInfo,
  WorkspaceDocumentEntry,
  WorkspaceExportSummary,
  WorkspaceOperationRecord,
  WorkspacePageReference,
  WorkspaceProgressEvent,
  WorkspaceSelectionPreset,
  WorkspaceThumbnailSize,
  WorkspaceUndoEntry,
  WorkspaceViewMode,
} from '@/src/types';
import {
  normalizeWorkspaceRotation,
  parseWorkspacePageRanges,
  toZeroBasedIndex,
} from '@/src/utils/workspaceIndexing';

const MAX_UNDO_HISTORY = 60;
const MAX_RECENT_OPS = 40;

const DEFAULT_PROGRESS: WorkspaceProgressEvent = {
  stage: 'idle',
  percent: 0,
  message: 'Ready',
};

function createUid(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function clonePageRef(page: WorkspacePageReference): WorkspacePageReference {
  return { ...page };
}

function cloneDocumentEntry(doc: WorkspaceDocumentEntry): WorkspaceDocumentEntry {
  return {
    ...doc,
    pages: doc.pages.map(clonePageRef),
    originalSnapshot: doc.originalSnapshot.map(clonePageRef),
  };
}

function cloneDocumentsList(
  docs: WorkspaceDocumentEntry[]
): WorkspaceDocumentEntry[] {
  return docs.map(cloneDocumentEntry);
}

function computeIsModified(
  pages: WorkspacePageReference[],
  snapshot: WorkspacePageReference[]
): boolean {
  if (pages.length !== snapshot.length) return true;
  for (let i = 0; i < pages.length; i += 1) {
    const a = pages[i];
    const b = snapshot[i];
    if (
      a.sourceDocumentId !== b.sourceDocumentId ||
      a.sourcePageNumber !== b.sourcePageNumber ||
      a.rotationDelta !== b.rotationDelta ||
      a.isDuplicate !== b.isDuplicate ||
      a.isCrossDocument !== b.isCrossDocument
    ) {
      return true;
    }
  }
  return false;
}

export function buildInitialPageReferences(
  docId: string,
  filePath: string,
  fileName: string,
  pageCount: number,
  backendPages?: WorkspaceBackendPageInfo[]
): WorkspacePageReference[] {
  const safeCount = Math.max(0, pageCount);
  const infoByPage = new Map<number, WorkspaceBackendPageInfo>();
  if (backendPages) {
    for (const item of backendPages) {
      infoByPage.set(item.pageNumber, item);
    }
  }

  const refs: WorkspacePageReference[] = [];
  for (let p = 1; p <= safeCount; p += 1) {
    const info = infoByPage.get(p);
    refs.push({
      id: createUid(`pg-${docId}-${p}`),
      sourceDocumentId: docId,
      sourceFilePath: filePath,
      sourceFileName: fileName,
      sourcePageNumber: p,
      baseRotation: normalizeWorkspaceRotation(info?.rotation ?? 0),
      rotationDelta: 0,
      widthPt: info?.widthPt && info.widthPt > 0 ? info.widthPt : 612,
      heightPt: info?.heightPt && info.heightPt > 0 ? info.heightPt : 792,
      isDuplicate: false,
      isCrossDocument: false,
    });
  }
  return refs;
}

export interface WorkspaceMutationResult {
  ok: boolean;
  error?: string;
}

interface WorkspaceState {
  documents: WorkspaceDocumentEntry[];
  activeDocumentId: string | null;
  selectedPageIds: string[];
  lastSelectedPageId: string | null;

  viewMode: WorkspaceViewMode;
  thumbnailSize: WorkspaceThumbnailSize;
  zoomScale: number;
  inspectorOpen: boolean;
  libraryOpen: boolean;

  undoStack: WorkspaceUndoEntry[];
  redoStack: WorkspaceUndoEntry[];
  recentOperations: WorkspaceOperationRecord[];

  processingStatus: 'idle' | 'processing' | 'completed' | 'cancelled' | 'error';
  processingProgress: WorkspaceProgressEvent;
  processingError: string | null;
  lastExportResult: WorkspaceExportSummary | null;
  missingStartupPaths: string[];

  openDocumentInWorkspace: (
    record: PdfDocumentRecord,
    options?: {
      sessionPassword?: string;
      backendPages?: WorkspaceBackendPageInfo[];
      activate?: boolean;
    }
  ) => WorkspaceDocumentEntry;
  openDocumentsInWorkspace: (
    records: PdfDocumentRecord[],
    options?: { sessionPasswords?: Record<string, string> }
  ) => WorkspaceDocumentEntry[];
  closeDocument: (docId: string) => void;
  setActiveDocument: (docId: string) => void;
  reorderDocuments: (oldIndex: number, newIndex: number) => void;
  renameDocumentLabel: (docId: string, label: string) => void;
  markDocumentMissing: (docId: string, missing: boolean) => void;
  setDocumentPassword: (docId: string, password: string) => void;
  updateDocumentPageMetadata: (
    docId: string,
    backendPages: WorkspaceBackendPageInfo[]
  ) => void;
  clearMissingStartupPaths: () => void;

  selectPage: (
    pageId: string,
    opts?: { ctrl?: boolean; shift?: boolean }
  ) => void;
  selectPagesByIds: (pageIds: string[], anchorId?: string | null) => void;
  applySelectionPreset: (preset: WorkspaceSelectionPreset) => void;
  selectPageRange: (rangeInput: string) => WorkspaceMutationResult;

  reorderActivePages: (oldIndex: number, newIndex: number) => void;
  movePagesToIndex: (
    pageIds: string[],
    targetZeroBasedIndex: number
  ) => WorkspaceMutationResult;
  rotatePages: (
    pageIds: string[],
    deltaDegrees: 90 | -90 | 180
  ) => WorkspaceMutationResult;
  deletePages: (pageIds: string[]) => WorkspaceMutationResult;
  duplicatePages: (pageIds: string[]) => WorkspaceMutationResult;
  copyPagesToDocument: (
    pageIds: string[],
    targetDocId: string,
    insertZeroBasedIndex?: number
  ) => WorkspaceMutationResult;
  movePagesToDocument: (
    pageIds: string[],
    targetDocId: string,
    insertZeroBasedIndex?: number
  ) => WorkspaceMutationResult;

  undo: () => boolean;
  redo: () => boolean;
  discardDocumentChanges: (docId: string) => void;
  revertAllChanges: () => void;

  setViewMode: (mode: WorkspaceViewMode) => void;
  setThumbnailSize: (size: WorkspaceThumbnailSize) => void;
  setZoomScale: (scale: number) => void;
  zoomInGrid: () => void;
  zoomOutGrid: () => void;
  resetGridFit: () => void;
  setInspectorOpen: (open: boolean) => void;
  setLibraryOpen: (open: boolean) => void;

  startWorkspaceExport: () => void;
  updateWorkspaceProgress: (event: WorkspaceProgressEvent) => void;
  completeWorkspaceExport: (summary: WorkspaceExportSummary) => void;
  failWorkspaceExport: (
    status: 'cancelled' | 'error',
    message: string
  ) => void;
  resetWorkspaceExportStatus: () => void;
  restoreRecoverySnapshot: (
    snapshot: import('@/src/types').WorkspaceRecoverySnapshot
  ) => void;
  clearWorkspace: () => void;
}

function pushUndoSnapshot(
  state: WorkspaceState,
  operation: Omit<WorkspaceOperationRecord, 'id' | 'timestamp'>
): Pick<WorkspaceState, 'undoStack' | 'redoStack' | 'recentOperations'> {
  const fullOp: WorkspaceOperationRecord = {
    ...operation,
    id: createUid('op'),
    timestamp: new Date().toISOString(),
  };

  const entry: WorkspaceUndoEntry = {
    operation: fullOp,
    documentsSnapshot: cloneDocumentsList(state.documents),
    activeDocumentId: state.activeDocumentId,
    selectedPageIds: [...state.selectedPageIds],
  };

  return {
    undoStack: [entry, ...state.undoStack].slice(0, MAX_UNDO_HISTORY),
    redoStack: [],
    recentOperations: [fullOp, ...state.recentOperations].slice(
      0,
      MAX_RECENT_OPS
    ),
  };
}

export const useWorkspaceStore = create<WorkspaceState>()(
  persist(
    (set, get) => ({
      documents: [],
      activeDocumentId: null,
      selectedPageIds: [],
      lastSelectedPageId: null,

      viewMode: 'grid',
      thumbnailSize: 'medium',
      zoomScale: 1,
      inspectorOpen: true,
      libraryOpen: true,

      undoStack: [],
      redoStack: [],
      recentOperations: [],

      processingStatus: 'idle',
      processingProgress: DEFAULT_PROGRESS,
      processingError: null,
      lastExportResult: null,
      missingStartupPaths: [],

      openDocumentInWorkspace: (record, options) => {
        const existing = get().documents.find(
          (doc) =>
            doc.id === record.id ||
            (doc.sourceKind === 'tauri-path' &&
              record.sourceKind === 'tauri-path' &&
              doc.filePath === record.filePath)
        );

        if (existing) {
          const updatedPages =
            options?.backendPages && options.backendPages.length > 0
              ? existing.pages.map((p) => {
                  const info = options.backendPages?.find(
                    (bp) => bp.pageNumber === p.sourcePageNumber
                  );
                  return info && p.sourceDocumentId === existing.id
                    ? {
                        ...p,
                        baseRotation: normalizeWorkspaceRotation(info.rotation),
                        widthPt: info.widthPt > 0 ? info.widthPt : p.widthPt,
                        heightPt:
                          info.heightPt > 0 ? info.heightPt : p.heightPt,
                      }
                    : p;
                })
              : existing.pages;

          const updatedEntry: WorkspaceDocumentEntry = {
            ...existing,
            fileMissing: false,
            sizeBytes: record.sizeBytes || existing.sizeBytes,
            coverThumbnailUrl:
              record.thumbnailDataUrl ?? existing.coverThumbnailUrl,
            sessionPassword:
              options?.sessionPassword ?? existing.sessionPassword,
            passwordProtected:
              Boolean(options?.sessionPassword) || existing.passwordProtected,
            pages: updatedPages,
          };

          set((state) => ({
            documents: state.documents.map((d) =>
              d.id === existing.id ? updatedEntry : d
            ),
            activeDocumentId:
              options?.activate === false ? state.activeDocumentId : existing.id,
          }));
          return updatedEntry;
        }

        const initialPages = buildInitialPageReferences(
          record.id,
          record.filePath,
          record.name,
          record.pageCount,
          options?.backendPages
        );

        const newEntry: WorkspaceDocumentEntry = {
          id: record.id,
          name: record.name,
          customLabel: null,
          filePath: record.filePath,
          sizeBytes: record.sizeBytes,
          originalPageCount: record.pageCount,
          sourceKind: record.sourceKind,
          pages: initialPages,
          originalSnapshot: initialPages.map(clonePageRef),
          modified: false,
          fileMissing: record.validationStatus === 'missing',
          passwordProtected:
            record.validationStatus === 'password-required' ||
            Boolean(options?.sessionPassword),
          sessionPassword: options?.sessionPassword,
          coverThumbnailUrl: record.thumbnailDataUrl,
          lastUpdatedAt: new Date().toISOString(),
        };

        set((state) => ({
          documents: [...state.documents, newEntry],
          activeDocumentId:
            options?.activate === false && state.activeDocumentId
              ? state.activeDocumentId
              : newEntry.id,
          selectedPageIds:
            options?.activate === false && state.activeDocumentId
              ? state.selectedPageIds
              : [],
          lastSelectedPageId:
            options?.activate === false && state.activeDocumentId
              ? state.lastSelectedPageId
              : null,
        }));

        return newEntry;
      },

      openDocumentsInWorkspace: (records, options) => {
        const opened: WorkspaceDocumentEntry[] = [];
        for (let i = 0; i < records.length; i += 1) {
          const rec = records[i];
          const entry = get().openDocumentInWorkspace(rec, {
            sessionPassword: options?.sessionPasswords?.[rec.id],
            activate: i === records.length - 1,
          });
          opened.push(entry);
        }
        return opened;
      },

      closeDocument: (docId) => {
        set((state) => {
          const remaining = state.documents.filter((d) => d.id !== docId);
          const nextActive =
            state.activeDocumentId === docId
              ? (remaining[0]?.id ?? null)
              : state.activeDocumentId;
          const activeDoc = remaining.find((d) => d.id === nextActive);
          const validPageIds = new Set(activeDoc?.pages.map((p) => p.id) ?? []);
          return {
            documents: remaining,
            activeDocumentId: nextActive,
            selectedPageIds:
              state.activeDocumentId === docId
                ? []
                : state.selectedPageIds.filter((id) => validPageIds.has(id)),
            lastSelectedPageId:
              state.activeDocumentId === docId
                ? null
                : state.lastSelectedPageId,
          };
        });
      },

      setActiveDocument: (docId) => {
        set((state) => {
          if (state.activeDocumentId === docId) return state;
          const exists = state.documents.some((d) => d.id === docId);
          if (!exists) return state;
          return {
            activeDocumentId: docId,
            selectedPageIds: [],
            lastSelectedPageId: null,
          };
        });
      },

      reorderDocuments: (oldIndex, newIndex) => {
        if (oldIndex === newIndex) return;
        set((state) => {
          if (
            oldIndex < 0 ||
            newIndex < 0 ||
            oldIndex >= state.documents.length ||
            newIndex >= state.documents.length
          ) {
            return state;
          }
          const undoPatch = pushUndoSnapshot(state, {
            type: 'REORDER_DOCUMENTS',
            summary: `Reordered workspace document #${oldIndex + 1} to #${newIndex + 1}`,
            targetDocumentId: state.documents[oldIndex].id,
            affectedCount: 1,
          });
          const nextDocs = [...state.documents];
          const [moved] = nextDocs.splice(oldIndex, 1);
          nextDocs.splice(newIndex, 0, moved);
          return {
            ...undoPatch,
            documents: nextDocs,
          };
        });
      },

      renameDocumentLabel: (docId, label) => {
        const trimmed = label.trim();
        set((state) => {
          const target = state.documents.find((d) => d.id === docId);
          if (!target) return state;
          const nextLabel = trimmed.length > 0 && trimmed !== target.name ? trimmed : null;
          if (target.customLabel === nextLabel) return state;

          const undoPatch = pushUndoSnapshot(state, {
            type: 'RENAME_DOCUMENT',
            summary: `Renamed workspace label to "${nextLabel ?? target.name}"`,
            targetDocumentId: docId,
            affectedCount: 1,
          });

          return {
            ...undoPatch,
            documents: state.documents.map((d) =>
              d.id === docId
                ? {
                    ...d,
                    customLabel: nextLabel,
                    lastUpdatedAt: new Date().toISOString(),
                  }
                : d
            ),
          };
        });
      },

      markDocumentMissing: (docId, missing) => {
        set((state) => ({
          documents: state.documents.map((d) =>
            d.id === docId ? { ...d, fileMissing: missing } : d
          ),
        }));
      },

      setDocumentPassword: (docId, password) => {
        set((state) => ({
          documents: state.documents.map((d) =>
            d.id === docId
              ? {
                  ...d,
                  passwordProtected: true,
                  sessionPassword: password,
                }
              : d
          ),
        }));
      },

      updateDocumentPageMetadata: (docId, backendPages) => {
        if (backendPages.length === 0) return;
        const infoByPage = new Map<number, WorkspaceBackendPageInfo>();
        for (const bp of backendPages) {
          infoByPage.set(bp.pageNumber, bp);
        }

        set((state) => ({
          documents: state.documents.map((doc) => {
            const updateRef = (p: WorkspacePageReference) => {
              if (p.sourceDocumentId !== docId) return p;
              const info = infoByPage.get(p.sourcePageNumber);
              if (!info) return p;
              return {
                ...p,
                baseRotation: normalizeWorkspaceRotation(info.rotation),
                widthPt: info.widthPt > 0 ? info.widthPt : p.widthPt,
                heightPt: info.heightPt > 0 ? info.heightPt : p.heightPt,
              };
            };

            // Also backfill originalPageCount if document was restored without it
            const nextPages =
              doc.id === docId && doc.pages.length === 0
                ? buildInitialPageReferences(
                    doc.id,
                    doc.filePath,
                    doc.name,
                    backendPages.length,
                    backendPages
                  )
                : doc.pages.map(updateRef);

            const nextSnap =
              doc.id === docId && doc.originalSnapshot.length === 0
                ? nextPages.map(clonePageRef)
                : doc.originalSnapshot.map(updateRef);

            return {
              ...doc,
              originalPageCount:
                doc.id === docId && backendPages.length > 0
                  ? backendPages.length
                  : doc.originalPageCount,
              pages: nextPages,
              originalSnapshot: nextSnap,
              modified: computeIsModified(nextPages, nextSnap),
            };
          }),
        }));
      },

      clearMissingStartupPaths: () => set({ missingStartupPaths: [] }),

      selectPage: (pageId, opts) => {
        set((state) => {
          const activeDoc = state.documents.find(
            (d) => d.id === state.activeDocumentId
          );
          if (!activeDoc) return state;
          const orderedIds = activeDoc.pages.map((p) => p.id);
          if (!orderedIds.includes(pageId)) return state;

          if (opts?.shift && state.lastSelectedPageId) {
            const anchorIdx = orderedIds.indexOf(state.lastSelectedPageId);
            const targetIdx = orderedIds.indexOf(pageId);
            if (anchorIdx >= 0 && targetIdx >= 0) {
              const start = Math.min(anchorIdx, targetIdx);
              const end = Math.max(anchorIdx, targetIdx);
              const rangeIds = orderedIds.slice(start, end + 1);
              if (opts.ctrl) {
                const merged = new Set([...state.selectedPageIds, ...rangeIds]);
                return {
                  selectedPageIds: orderedIds.filter((id) => merged.has(id)),
                  lastSelectedPageId: pageId,
                };
              }
              return {
                selectedPageIds: rangeIds,
                lastSelectedPageId: state.lastSelectedPageId,
              };
            }
          }

          if (opts?.ctrl) {
            const exists = state.selectedPageIds.includes(pageId);
            const nextSet = new Set(state.selectedPageIds);
            if (exists) nextSet.delete(pageId);
            else nextSet.add(pageId);
            return {
              selectedPageIds: orderedIds.filter((id) => nextSet.has(id)),
              lastSelectedPageId: pageId,
            };
          }

          return {
            selectedPageIds: [pageId],
            lastSelectedPageId: pageId,
          };
        });
      },

      selectPagesByIds: (pageIds, anchorId) => {
        set((state) => {
          const activeDoc = state.documents.find(
            (d) => d.id === state.activeDocumentId
          );
          if (!activeDoc) return state;
          const allowed = new Set(pageIds);
          const ordered = activeDoc.pages
            .map((p) => p.id)
            .filter((id) => allowed.has(id));
          return {
            selectedPageIds: ordered,
            lastSelectedPageId:
              anchorId !== undefined ? anchorId : (ordered[0] ?? null),
          };
        });
      },

      applySelectionPreset: (preset) => {
        set((state) => {
          const activeDoc = state.documents.find(
            (d) => d.id === state.activeDocumentId
          );
          if (!activeDoc) return state;
          const currentSet = new Set(state.selectedPageIds);
          let nextIds: string[] = [];

          switch (preset) {
            case 'all':
              nextIds = activeDoc.pages.map((p) => p.id);
              break;
            case 'none':
              nextIds = [];
              break;
            case 'invert':
              nextIds = activeDoc.pages
                .filter((p) => !currentSet.has(p.id))
                .map((p) => p.id);
              break;
            case 'odd':
              nextIds = activeDoc.pages
                .filter((_, idx) => (idx + 1) % 2 === 1)
                .map((p) => p.id);
              break;
            case 'even':
              nextIds = activeDoc.pages
                .filter((_, idx) => (idx + 1) % 2 === 0)
                .map((p) => p.id);
              break;
          }

          return {
            selectedPageIds: nextIds,
            lastSelectedPageId: nextIds[0] ?? null,
          };
        });
      },

      selectPageRange: (rangeInput) => {
        const state = get();
        const activeDoc = state.documents.find(
          (d) => d.id === state.activeDocumentId
        );
        if (!activeDoc) {
          return { ok: false, error: 'Open a document first.' };
        }
        const parsed = parseWorkspacePageRanges(
          rangeInput,
          activeDoc.pages.length
        );
        if (parsed.error) {
          return { ok: false, error: parsed.error };
        }
        const targetIds = parsed.pageNumbers
          .map((oneBased) => activeDoc.pages[toZeroBasedIndex(oneBased)]?.id)
          .filter((id): id is string => Boolean(id));
        set({
          selectedPageIds: targetIds,
          lastSelectedPageId: targetIds[0] ?? null,
        });
        return { ok: true };
      },

      reorderActivePages: (oldIndex, newIndex) => {
        if (oldIndex === newIndex) return;
        set((state) => {
          const activeDoc = state.documents.find(
            (d) => d.id === state.activeDocumentId
          );
          if (!activeDoc) return state;
          if (
            oldIndex < 0 ||
            newIndex < 0 ||
            oldIndex >= activeDoc.pages.length ||
            newIndex >= activeDoc.pages.length
          ) {
            return state;
          }

          const undoPatch = pushUndoSnapshot(state, {
            type: 'REORDER_PAGES',
            summary: `Moved page #${oldIndex + 1} to #${newIndex + 1} in ${activeDoc.customLabel ?? activeDoc.name}`,
            targetDocumentId: activeDoc.id,
            affectedCount: 1,
          });

          const nextPages = [...activeDoc.pages];
          const [moved] = nextPages.splice(oldIndex, 1);
          nextPages.splice(newIndex, 0, moved);

          return {
            ...undoPatch,
            documents: state.documents.map((d) =>
              d.id === activeDoc.id
                ? {
                    ...d,
                    pages: nextPages,
                    modified: computeIsModified(nextPages, d.originalSnapshot),
                    lastUpdatedAt: new Date().toISOString(),
                  }
                : d
            ),
          };
        });
      },

      movePagesToIndex: (pageIds, targetZeroBasedIndex) => {
        const state = get();
        const activeDoc = state.documents.find(
          (d) => d.id === state.activeDocumentId
        );
        if (!activeDoc) return { ok: false, error: 'No active document.' };
        const idSet = new Set(pageIds);
        const moving = activeDoc.pages.filter((p) => idSet.has(p.id));
        if (moving.length === 0) {
          return { ok: false, error: 'Select at least one page to move.' };
        }

        const remaining = activeDoc.pages.filter((p) => !idSet.has(p.id));
        const clampedTarget = Math.max(
          0,
          Math.min(remaining.length, targetZeroBasedIndex)
        );
        const nextPages = [
          ...remaining.slice(0, clampedTarget),
          ...moving,
          ...remaining.slice(clampedTarget),
        ];

        const undoPatch = pushUndoSnapshot(state, {
          type: 'REORDER_PAGES',
          summary: `Moved ${moving.length} ${moving.length === 1 ? 'page' : 'pages'} to position #${clampedTarget + 1}`,
          targetDocumentId: activeDoc.id,
          affectedCount: moving.length,
        });

        set({
          ...undoPatch,
          documents: state.documents.map((d) =>
            d.id === activeDoc.id
              ? {
                  ...d,
                  pages: nextPages,
                  modified: computeIsModified(nextPages, d.originalSnapshot),
                  lastUpdatedAt: new Date().toISOString(),
                }
              : d
          ),
        });
        return { ok: true };
      },

      rotatePages: (pageIds, deltaDegrees) => {
        const state = get();
        const activeDoc = state.documents.find(
          (d) => d.id === state.activeDocumentId
        );
        if (!activeDoc) return { ok: false, error: 'No active document.' };
        const idSet = new Set(pageIds);
        const count = activeDoc.pages.filter((p) => idSet.has(p.id)).length;
        if (count === 0) {
          return { ok: false, error: 'Select at least one page to rotate.' };
        }

        const dirLabel =
          deltaDegrees === 90
            ? '90° clockwise'
            : deltaDegrees === -90
              ? '90° counter-clockwise'
              : '180°';

        const undoPatch = pushUndoSnapshot(state, {
          type: 'ROTATE_PAGES',
          summary: `Rotated ${count} ${count === 1 ? 'page' : 'pages'} ${dirLabel}`,
          targetDocumentId: activeDoc.id,
          affectedCount: count,
        });

        const nextPages = activeDoc.pages.map((p) =>
          idSet.has(p.id)
            ? {
                ...p,
                rotationDelta: normalizeWorkspaceRotation(
                  p.rotationDelta + deltaDegrees
                ) as RotationAngle,
              }
            : p
        );

        set({
          ...undoPatch,
          documents: state.documents.map((d) =>
            d.id === activeDoc.id
              ? {
                  ...d,
                  pages: nextPages,
                  modified: computeIsModified(nextPages, d.originalSnapshot),
                  lastUpdatedAt: new Date().toISOString(),
                }
              : d
          ),
        });
        return { ok: true };
      },

      deletePages: (pageIds) => {
        const state = get();
        const activeDoc = state.documents.find(
          (d) => d.id === state.activeDocumentId
        );
        if (!activeDoc) return { ok: false, error: 'No active document.' };
        const idSet = new Set(pageIds);
        const remaining = activeDoc.pages.filter((p) => !idSet.has(p.id));
        const deletedCount = activeDoc.pages.length - remaining.length;

        if (deletedCount === 0) {
          return { ok: false, error: 'Select at least one page to delete.' };
        }
        if (remaining.length === 0) {
          return {
            ok: false,
            error:
              'A document must keep at least one page. Close the document instead if you want to remove it.',
          };
        }

        const undoPatch = pushUndoSnapshot(state, {
          type: 'DELETE_PAGES',
          summary: `Deleted ${deletedCount} ${deletedCount === 1 ? 'page' : 'pages'} from ${activeDoc.customLabel ?? activeDoc.name}`,
          targetDocumentId: activeDoc.id,
          affectedCount: deletedCount,
        });

        set({
          ...undoPatch,
          selectedPageIds: state.selectedPageIds.filter((id) => !idSet.has(id)),
          lastSelectedPageId:
            state.lastSelectedPageId && idSet.has(state.lastSelectedPageId)
              ? null
              : state.lastSelectedPageId,
          documents: state.documents.map((d) =>
            d.id === activeDoc.id
              ? {
                  ...d,
                  pages: remaining,
                  modified: computeIsModified(remaining, d.originalSnapshot),
                  lastUpdatedAt: new Date().toISOString(),
                }
              : d
          ),
        });
        return { ok: true };
      },

      duplicatePages: (pageIds) => {
        const state = get();
        const activeDoc = state.documents.find(
          (d) => d.id === state.activeDocumentId
        );
        if (!activeDoc) return { ok: false, error: 'No active document.' };
        const idSet = new Set(pageIds);
        const targetCount = activeDoc.pages.filter((p) => idSet.has(p.id)).length;
        if (targetCount === 0) {
          return { ok: false, error: 'Select at least one page to duplicate.' };
        }

        const undoPatch = pushUndoSnapshot(state, {
          type: 'DUPLICATE_PAGES',
          summary: `Duplicated ${targetCount} ${targetCount === 1 ? 'page' : 'pages'} in ${activeDoc.customLabel ?? activeDoc.name}`,
          targetDocumentId: activeDoc.id,
          affectedCount: targetCount,
        });

        const nextPages: WorkspacePageReference[] = [];
        const newIds: string[] = [];
        for (const page of activeDoc.pages) {
          nextPages.push(page);
          if (idSet.has(page.id)) {
            const copyId = createUid(`dup-${page.sourcePageNumber}`);
            newIds.push(copyId);
            nextPages.push({
              ...page,
              id: copyId,
              isDuplicate: true,
            });
          }
        }

        set({
          ...undoPatch,
          selectedPageIds: newIds,
          lastSelectedPageId: newIds[0] ?? null,
          documents: state.documents.map((d) =>
            d.id === activeDoc.id
              ? {
                  ...d,
                  pages: nextPages,
                  modified: computeIsModified(nextPages, d.originalSnapshot),
                  lastUpdatedAt: new Date().toISOString(),
                }
              : d
          ),
        });
        return { ok: true };
      },

      copyPagesToDocument: (pageIds, targetDocId, insertZeroBasedIndex) => {
        const state = get();
        const sourceDoc = state.documents.find(
          (d) => d.id === state.activeDocumentId
        );
        const targetDoc = state.documents.find((d) => d.id === targetDocId);
        if (!sourceDoc || !targetDoc) {
          return { ok: false, error: 'Select a valid target document.' };
        }
        const idSet = new Set(pageIds);
        const pagesToCopy = sourceDoc.pages.filter((p) => idSet.has(p.id));
        if (pagesToCopy.length === 0) {
          return { ok: false, error: 'Select at least one page to copy.' };
        }

        const undoPatch = pushUndoSnapshot(state, {
          type: 'COPY_PAGES',
          summary: `Copied ${pagesToCopy.length} ${pagesToCopy.length === 1 ? 'page' : 'pages'} from ${sourceDoc.customLabel ?? sourceDoc.name} to ${targetDoc.customLabel ?? targetDoc.name}`,
          targetDocumentId: targetDoc.id,
          sourceDocumentId: sourceDoc.id,
          affectedCount: pagesToCopy.length,
        });

        const copiedRefs: WorkspacePageReference[] = pagesToCopy.map((p) => ({
          ...p,
          id: createUid(`copy-${p.sourcePageNumber}`),
          isCrossDocument:
            p.sourceDocumentId !== targetDoc.id || p.isCrossDocument,
          isDuplicate: p.sourceDocumentId === targetDoc.id ? true : p.isDuplicate,
        }));

        const idx =
          insertZeroBasedIndex !== undefined
            ? Math.max(0, Math.min(targetDoc.pages.length, insertZeroBasedIndex))
            : targetDoc.pages.length;

        const nextTargetPages = [
          ...targetDoc.pages.slice(0, idx),
          ...copiedRefs,
          ...targetDoc.pages.slice(idx),
        ];

        set({
          ...undoPatch,
          documents: state.documents.map((d) =>
            d.id === targetDoc.id
              ? {
                  ...d,
                  pages: nextTargetPages,
                  modified: computeIsModified(
                    nextTargetPages,
                    d.originalSnapshot
                  ),
                  lastUpdatedAt: new Date().toISOString(),
                }
              : d
          ),
        });
        return { ok: true };
      },

      movePagesToDocument: (pageIds, targetDocId, insertZeroBasedIndex) => {
        const state = get();
        const sourceDoc = state.documents.find(
          (d) => d.id === state.activeDocumentId
        );
        const targetDoc = state.documents.find((d) => d.id === targetDocId);
        if (!sourceDoc || !targetDoc) {
          return { ok: false, error: 'Select a valid target document.' };
        }
        if (sourceDoc.id === targetDoc.id) {
          return {
            ok: false,
            error: 'Choose a different destination document to move pages.',
          };
        }

        const idSet = new Set(pageIds);
        const pagesToMove = sourceDoc.pages.filter((p) => idSet.has(p.id));
        if (pagesToMove.length === 0) {
          return { ok: false, error: 'Select at least one page to move.' };
        }

        const remainingSourcePages = sourceDoc.pages.filter(
          (p) => !idSet.has(p.id)
        );
        if (remainingSourcePages.length === 0) {
          return {
            ok: false,
            error:
              'Source document must retain at least one page. Use Copy Pages instead if you want all pages in the target document.',
          };
        }

        const undoPatch = pushUndoSnapshot(state, {
          type: 'MOVE_PAGES',
          summary: `Moved ${pagesToMove.length} ${pagesToMove.length === 1 ? 'page' : 'pages'} from ${sourceDoc.customLabel ?? sourceDoc.name} to ${targetDoc.customLabel ?? targetDoc.name}`,
          targetDocumentId: targetDoc.id,
          sourceDocumentId: sourceDoc.id,
          affectedCount: pagesToMove.length,
        });

        const movedRefs: WorkspacePageReference[] = pagesToMove.map((p) => ({
          ...p,
          id: createUid(`move-${p.sourcePageNumber}`),
          isCrossDocument:
            p.sourceDocumentId !== targetDoc.id || p.isCrossDocument,
        }));

        const idx =
          insertZeroBasedIndex !== undefined
            ? Math.max(0, Math.min(targetDoc.pages.length, insertZeroBasedIndex))
            : targetDoc.pages.length;

        const nextTargetPages = [
          ...targetDoc.pages.slice(0, idx),
          ...movedRefs,
          ...targetDoc.pages.slice(idx),
        ];

        set({
          ...undoPatch,
          selectedPageIds: state.selectedPageIds.filter((id) => !idSet.has(id)),
          lastSelectedPageId:
            state.lastSelectedPageId && idSet.has(state.lastSelectedPageId)
              ? null
              : state.lastSelectedPageId,
          documents: state.documents.map((d) => {
            if (d.id === sourceDoc.id) {
              return {
                ...d,
                pages: remainingSourcePages,
                modified: computeIsModified(
                  remainingSourcePages,
                  d.originalSnapshot
                ),
                lastUpdatedAt: new Date().toISOString(),
              };
            }
            if (d.id === targetDoc.id) {
              return {
                ...d,
                pages: nextTargetPages,
                modified: computeIsModified(
                  nextTargetPages,
                  d.originalSnapshot
                ),
                lastUpdatedAt: new Date().toISOString(),
              };
            }
            return d;
          }),
        });
        return { ok: true };
      },

      undo: () => {
        const state = get();
        if (state.undoStack.length === 0) return false;
        const [latest, ...restUndo] = state.undoStack;

        const redoEntry: WorkspaceUndoEntry = {
          operation: latest.operation,
          documentsSnapshot: cloneDocumentsList(state.documents),
          activeDocumentId: state.activeDocumentId,
          selectedPageIds: [...state.selectedPageIds],
        };

        set({
          documents: cloneDocumentsList(latest.documentsSnapshot),
          activeDocumentId: latest.activeDocumentId,
          selectedPageIds: [...latest.selectedPageIds],
          lastSelectedPageId: latest.selectedPageIds[0] ?? null,
          undoStack: restUndo,
          redoStack: [redoEntry, ...state.redoStack].slice(0, MAX_UNDO_HISTORY),
        });
        return true;
      },

      redo: () => {
        const state = get();
        if (state.redoStack.length === 0) return false;
        const [latest, ...restRedo] = state.redoStack;

        const undoEntry: WorkspaceUndoEntry = {
          operation: latest.operation,
          documentsSnapshot: cloneDocumentsList(state.documents),
          activeDocumentId: state.activeDocumentId,
          selectedPageIds: [...state.selectedPageIds],
        };

        set({
          documents: cloneDocumentsList(latest.documentsSnapshot),
          activeDocumentId: latest.activeDocumentId,
          selectedPageIds: [...latest.selectedPageIds],
          lastSelectedPageId: latest.selectedPageIds[0] ?? null,
          undoStack: [undoEntry, ...state.undoStack].slice(0, MAX_UNDO_HISTORY),
          redoStack: restRedo,
        });
        return true;
      },

      discardDocumentChanges: (docId) => {
        set((state) => {
          const target = state.documents.find((d) => d.id === docId);
          if (!target) return state;
          const restoredPages = target.originalSnapshot.map(clonePageRef);
          return {
            documents: state.documents.map((d) =>
              d.id === docId
                ? {
                    ...d,
                    pages: restoredPages,
                    modified: false,
                    lastUpdatedAt: new Date().toISOString(),
                  }
                : d
            ),
            selectedPageIds:
              state.activeDocumentId === docId ? [] : state.selectedPageIds,
            lastSelectedPageId:
              state.activeDocumentId === docId
                ? null
                : state.lastSelectedPageId,
          };
        });
      },

      revertAllChanges: () => {
        set((state) => ({
          documents: state.documents.map((d) => ({
            ...d,
            pages: d.originalSnapshot.map(clonePageRef),
            modified: false,
            lastUpdatedAt: new Date().toISOString(),
          })),
          selectedPageIds: [],
          lastSelectedPageId: null,
          undoStack: [],
          redoStack: [],
        }));
      },

      setViewMode: (viewMode) => set({ viewMode }),
      setThumbnailSize: (thumbnailSize) => set({ thumbnailSize }),
      setZoomScale: (zoomScale) =>
        set({
          zoomScale: Math.min(1.6, Math.max(0.7, Number(zoomScale.toFixed(2)))),
        }),
      zoomInGrid: () =>
        set((state) => ({
          zoomScale: Math.min(
            1.6,
            Number((state.zoomScale + 0.15).toFixed(2))
          ),
        })),
      zoomOutGrid: () =>
        set((state) => ({
          zoomScale: Math.max(
            0.7,
            Number((state.zoomScale - 0.15).toFixed(2))
          ),
        })),
      resetGridFit: () => set({ zoomScale: 1, thumbnailSize: 'medium' }),
      setInspectorOpen: (inspectorOpen) => set({ inspectorOpen }),
      setLibraryOpen: (libraryOpen) => set({ libraryOpen }),

      startWorkspaceExport: () =>
        set({
          processingStatus: 'processing',
          processingError: null,
          lastExportResult: null,
          processingProgress: {
            stage: 'preparing',
            percent: 5,
            message: 'Preparing workspace export...',
          },
        }),

      updateWorkspaceProgress: (event) =>
        set({
          processingProgress: event,
        }),

      completeWorkspaceExport: (summary) =>
        set({
          processingStatus: 'completed',
          processingError: null,
          lastExportResult: summary,
          processingProgress: {
            stage: 'completed',
            percent: 100,
            message: 'Completed',
            currentPage: summary.totalPages,
            totalPages: summary.totalPages,
          },
        }),

      failWorkspaceExport: (status, message) =>
        set({
          processingStatus: status,
          processingError: message,
        }),

      resetWorkspaceExportStatus: () =>
        set({
          processingStatus: 'idle',
          processingError: null,
          processingProgress: DEFAULT_PROGRESS,
        }),

      restoreRecoverySnapshot: (snapshot) => {
        const restoredDocs: WorkspaceDocumentEntry[] = snapshot.documents.map(
          (doc) => {
            const pages: WorkspacePageReference[] = doc.pages.map((p) => ({
              id: p.id,
              sourceDocumentId: p.sourceDocumentId,
              sourceFilePath: p.sourceFilePath,
              sourceFileName: p.sourceFileName,
              sourcePageNumber: p.sourcePageNumber,
              baseRotation: normalizeWorkspaceRotation(p.baseRotation),
              rotationDelta: normalizeWorkspaceRotation(
                p.rotationDelta
              ) as RotationAngle,
              widthPt: p.widthPt > 0 ? p.widthPt : 612,
              heightPt: p.heightPt > 0 ? p.heightPt : 792,
              isDuplicate: Boolean(p.isDuplicate),
              isCrossDocument: Boolean(p.isCrossDocument),
            }));
            const initialSnap = buildInitialPageReferences(
              doc.id,
              doc.filePath,
              doc.name,
              doc.originalPageCount
            );
            return {
              id: doc.id,
              name: doc.name,
              customLabel: doc.customLabel ?? null,
              filePath: doc.filePath,
              sizeBytes: doc.sizeBytes,
              originalPageCount: doc.originalPageCount,
              sourceKind: 'tauri-path',
              pages,
              originalSnapshot: initialSnap,
              modified: doc.modified,
              fileMissing: !doc.existsOnDisk,
              passwordProtected: false,
              coverThumbnailUrl: null,
              lastUpdatedAt: snapshot.savedAt,
            };
          }
        );

        const missingStartupPaths = restoredDocs
          .filter((d) => d.fileMissing)
          .map((d) => d.filePath);

        set({
          documents: restoredDocs,
          activeDocumentId:
            restoredDocs.find((d) => d.id === snapshot.activeDocumentId)?.id ??
            restoredDocs[0]?.id ??
            null,
          viewMode: snapshot.viewMode === 'list' ? 'list' : 'grid',
          thumbnailSize:
            snapshot.thumbnailSize === 'small' ||
            snapshot.thumbnailSize === 'large'
              ? snapshot.thumbnailSize
              : 'medium',
          selectedPageIds: snapshot.selectedPageIds ?? [],
          lastSelectedPageId: snapshot.selectedPageIds?.[0] ?? null,
          missingStartupPaths,
        });
      },

      clearWorkspace: () =>
        set({
          documents: [],
          activeDocumentId: null,
          selectedPageIds: [],
          lastSelectedPageId: null,
          undoStack: [],
          redoStack: [],
          recentOperations: [],
          processingStatus: 'idle',
          processingProgress: DEFAULT_PROGRESS,
          processingError: null,
          lastExportResult: null,
          missingStartupPaths: [],
        }),
    }),
    {
      name: 'pdfusion-workspace-v1',
      // Persist ONLY lightweight UI settings and non-sensitive local file references.
      // Never persist passwords, PDF binary contents, or base64 thumbnail caches.
      partialize: (state) => ({
        viewMode: state.viewMode,
        thumbnailSize: state.thumbnailSize,
        zoomScale: state.zoomScale,
        inspectorOpen: state.inspectorOpen,
        libraryOpen: state.libraryOpen,
        activeDocumentId: state.activeDocumentId,
        persistedDocs: state.documents
          .filter((doc) => doc.sourceKind === 'tauri-path')
          .map((doc) => ({
            id: doc.id,
            name: doc.name,
            customLabel: doc.customLabel,
            filePath: doc.filePath,
            sizeBytes: doc.sizeBytes,
            originalPageCount: doc.originalPageCount,
            sourceKind: doc.sourceKind,
          })),
      }),
      merge: (persistedState, currentState) => {
        const persisted = (persistedState ?? {}) as Partial<WorkspaceState> & {
          persistedDocs?: Array<{
            id: string;
            name: string;
            customLabel: string | null;
            filePath: string;
            sizeBytes: number;
            originalPageCount: number;
            sourceKind: 'tauri-path';
          }>;
        };

        const restoredDocs: WorkspaceDocumentEntry[] = (
          persisted.persistedDocs ?? []
        ).map((meta) => {
          const pages = buildInitialPageReferences(
            meta.id,
            meta.filePath,
            meta.name,
            meta.originalPageCount
          );
          return {
            id: meta.id,
            name: meta.name,
            customLabel: meta.customLabel ?? null,
            filePath: meta.filePath,
            sizeBytes: meta.sizeBytes,
            originalPageCount: meta.originalPageCount,
            sourceKind: 'tauri-path',
            pages,
            originalSnapshot: pages.map(clonePageRef),
            modified: false,
            fileMissing: false,
            passwordProtected: false,
            coverThumbnailUrl: null,
            lastUpdatedAt: new Date().toISOString(),
          };
        });

        return {
          ...currentState,
          viewMode: persisted.viewMode ?? currentState.viewMode,
          thumbnailSize: persisted.thumbnailSize ?? currentState.thumbnailSize,
          zoomScale: persisted.zoomScale ?? currentState.zoomScale,
          inspectorOpen: persisted.inspectorOpen ?? currentState.inspectorOpen,
          libraryOpen: persisted.libraryOpen ?? currentState.libraryOpen,
          documents: restoredDocs,
          activeDocumentId:
            restoredDocs.find((d) => d.id === persisted.activeDocumentId)?.id ??
            restoredDocs[0]?.id ??
            null,
        };
      },
    }
  )
);
