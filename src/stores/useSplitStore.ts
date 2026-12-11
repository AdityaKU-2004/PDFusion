import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import {
  buildSplitOutputGroups,
  normalizePdfFilename,
  stripPdfExtension,
} from '@/src/services/pdf/splitRangeUtils';
import type {
  PdfDocumentRecord,
  SplitExportSettings,
  SplitMode,
  SplitOutputGroup,
  SplitProgressEvent,
  SplitResultSummary,
  SplitSourceDocument,
  SplitStage,
} from '@/src/types';

function arrayMove<T>(items: T[], fromIndex: number, toIndex: number): T[] {
  const next = [...items];
  const [moved] = next.splice(fromIndex, 1);
  if (moved === undefined) return items;
  next.splice(toIndex, 0, moved);
  return next;
}

interface SplitState {
  sourceDocument: SplitSourceDocument | null;
  selectedPages: number[];
  lastClickedPage: number | null;
  splitMode: SplitMode;
  pageRangesInput: string;
  preserveRangeOrder: boolean;
  splitInterval: number;
  groupCount: number;
  outputGroups: SplitOutputGroup[];
  rangeValidationError: string | null;
  rangeWarning: string | null;
  isPreviewMode: boolean;
  exportSettings: SplitExportSettings;
  processingProgress: SplitProgressEvent;
  processingStatus: SplitStage;
  processingError: string | null;
  lastSplitResult: SplitResultSummary | null;

  // Actions
  setSourceDocument: (doc: PdfDocumentRecord, password?: string) => void;
  selectPage: (
    pageNumber: number,
    options?: { additive?: boolean; range?: boolean }
  ) => void;
  selectPages: (pages: number[]) => void;
  selectAllPages: () => void;
  deselectAllPages: () => void;
  invertSelection: () => void;
  updateSplitMode: (mode: SplitMode) => void;
  updatePageRanges: (value: string) => void;
  setPreserveRangeOrder: (preserve: boolean) => void;
  updateSplitInterval: (interval: number) => void;
  updateGroupCount: (count: number) => void;
  generateOutputGroups: () => void;
  reorderOutputGroups: (fromIndex: number, toIndex: number) => void;
  renameOutputGroup: (groupId: string, nextName: string) => void;
  toggleOutputGroupSelected: (groupId: string) => void;
  removeOutputGroup: (groupId: string) => void;
  setPreviewMode: (preview: boolean) => void;
  setExportSettings: (patch: Partial<SplitExportSettings>) => void;
  startSplit: () => void;
  updateSplitProgress: (event: SplitProgressEvent) => void;
  completeSplit: (summary: SplitResultSummary) => void;
  failSplit: (stage: 'error' | 'cancelled', message: string) => void;
  resetSplitStatus: () => void;
  clearWorkspace: () => void;
}

const DEFAULT_PROGRESS: SplitProgressEvent = {
  stage: 'idle',
  percent: 0,
  message: 'Ready to split',
};

const DEFAULT_EXPORT_SETTINGS: SplitExportSettings = {
  outputDirectory: '~/Documents/PDFusion Exports',
  filenamePrefix: 'PDFusion',
  customFilename: 'PDFusion_Extracted.pdf',
  exportScope: 'all',
  overwriteConfirmed: false,
  openAfterCompletion: true,
};

function recomputeGroups(state: Pick<
  SplitState,
  | 'sourceDocument'
  | 'splitMode'
  | 'selectedPages'
  | 'pageRangesInput'
  | 'preserveRangeOrder'
  | 'splitInterval'
  | 'groupCount'
  | 'exportSettings'
>) {
  const totalPages = state.sourceDocument?.pageCount ?? 0;
  return buildSplitOutputGroups({
    mode: state.splitMode,
    totalPages,
    selectedPages: state.selectedPages,
    pageRangesInput: state.pageRangesInput,
    preserveRangeOrder: state.preserveRangeOrder,
    splitInterval: state.splitInterval,
    groupCount: state.groupCount,
    filenamePrefix: state.exportSettings.filenamePrefix,
    customExtractedName: state.exportSettings.customFilename,
  });
}

export const useSplitStore = create<SplitState>()(
  persist(
    (set, get) => ({
      sourceDocument: null,
      selectedPages: [],
      lastClickedPage: null,
      splitMode: 'selected',
      pageRangesInput: '1-2',
      preserveRangeOrder: true,
      splitInterval: 5,
      groupCount: 2,
      outputGroups: [],
      rangeValidationError: null,
      rangeWarning: null,
      isPreviewMode: false,
      exportSettings: DEFAULT_EXPORT_SETTINGS,
      processingProgress: DEFAULT_PROGRESS,
      processingStatus: 'idle',
      processingError: null,
      lastSplitResult: null,

      setSourceDocument: (doc, password) =>
        set((state) => {
          const sourceDoc: SplitSourceDocument = {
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
          const defaultSelected = doc.pageCount > 0 ? [1] : [];
          const defaultRange =
            doc.pageCount >= 2 ? `1-${Math.min(2, doc.pageCount)}` : '1';
          const nextSettings: SplitExportSettings = {
            ...state.exportSettings,
            filenamePrefix: baseName,
            customFilename: `${baseName}_Extracted.pdf`,
          };

          const computed = buildSplitOutputGroups({
            mode: state.splitMode,
            totalPages: doc.pageCount,
            selectedPages: defaultSelected,
            pageRangesInput: defaultRange,
            preserveRangeOrder: state.preserveRangeOrder,
            splitInterval: Math.min(state.splitInterval, Math.max(1, doc.pageCount)),
            groupCount: Math.min(state.groupCount, Math.max(1, doc.pageCount)),
            filenamePrefix: nextSettings.filenamePrefix,
            customExtractedName: nextSettings.customFilename,
          });

          return {
            sourceDocument: sourceDoc,
            selectedPages: defaultSelected,
            lastClickedPage: defaultSelected[0] ?? null,
            pageRangesInput: defaultRange,
            exportSettings: nextSettings,
            outputGroups: computed.groups,
            rangeValidationError: computed.error,
            rangeWarning: computed.warning,
            isPreviewMode: false,
            processingStatus: 'idle',
            processingError: null,
            lastSplitResult: null,
            processingProgress: DEFAULT_PROGRESS,
          };
        }),

      selectPage: (pageNumber, options) =>
        set((state) => {
          const total = state.sourceDocument?.pageCount ?? 0;
          if (pageNumber < 1 || pageNumber > total) return state;

          let nextSelected: number[];
          let nextAnchor = state.lastClickedPage;

          if (options?.range && state.lastClickedPage) {
            const start = Math.min(state.lastClickedPage, pageNumber);
            const end = Math.max(state.lastClickedPage, pageNumber);
            const base = options.additive ? [...state.selectedPages] : [];
            const seen = new Set(base);
            for (let p = start; p <= end; p++) {
              if (!seen.has(p)) {
                base.push(p);
                seen.add(p);
              }
            }
            nextSelected = base;
          } else if (options?.additive) {
            if (state.selectedPages.includes(pageNumber)) {
              nextSelected = state.selectedPages.filter((p) => p !== pageNumber);
            } else {
              nextSelected = [...state.selectedPages, pageNumber];
            }
            nextAnchor = pageNumber;
          } else {
            // Preserve selection order unless explicitly toggled off
            if (state.selectedPages.includes(pageNumber)) {
              nextSelected = state.selectedPages.filter((p) => p !== pageNumber);
            } else {
              nextSelected = [...state.selectedPages, pageNumber];
            }
            nextAnchor = pageNumber;
          }

          const nextState = { ...state, selectedPages: nextSelected };
          const computed =
            state.splitMode === 'selected' ? recomputeGroups(nextState) : null;

          return {
            selectedPages: nextSelected,
            lastClickedPage: nextAnchor,
            ...(computed
              ? {
                  outputGroups: computed.groups,
                  rangeValidationError: computed.error,
                  rangeWarning: computed.warning,
                }
              : {}),
          };
        }),

      selectPages: (pages) =>
        set((state) => {
          const total = state.sourceDocument?.pageCount ?? 0;
          const valid = pages.filter((p) => p >= 1 && p <= total);
          const nextState = { ...state, selectedPages: valid };
          const computed =
            state.splitMode === 'selected' ? recomputeGroups(nextState) : null;

          return {
            selectedPages: valid,
            ...(computed
              ? {
                  outputGroups: computed.groups,
                  rangeValidationError: computed.error,
                  rangeWarning: computed.warning,
                }
              : {}),
          };
        }),

      selectAllPages: () =>
        set((state) => {
          const total = state.sourceDocument?.pageCount ?? 0;
          const all = Array.from({ length: total }, (_, idx) => idx + 1);
          const nextState = { ...state, selectedPages: all };
          const computed =
            state.splitMode === 'selected' ? recomputeGroups(nextState) : null;

          return {
            selectedPages: all,
            ...(computed
              ? {
                  outputGroups: computed.groups,
                  rangeValidationError: computed.error,
                  rangeWarning: computed.warning,
                }
              : {}),
          };
        }),

      deselectAllPages: () =>
        set((state) => {
          const nextState = { ...state, selectedPages: [] };
          const computed =
            state.splitMode === 'selected' ? recomputeGroups(nextState) : null;

          return {
            selectedPages: [],
            ...(computed
              ? {
                  outputGroups: computed.groups,
                  rangeValidationError: computed.error,
                  rangeWarning: computed.warning,
                }
              : {}),
          };
        }),

      invertSelection: () =>
        set((state) => {
          const total = state.sourceDocument?.pageCount ?? 0;
          const current = new Set(state.selectedPages);
          const inverted: number[] = [];
          for (let p = 1; p <= total; p++) {
            if (!current.has(p)) inverted.push(p);
          }
          const nextState = { ...state, selectedPages: inverted };
          const computed =
            state.splitMode === 'selected' ? recomputeGroups(nextState) : null;

          return {
            selectedPages: inverted,
            ...(computed
              ? {
                  outputGroups: computed.groups,
                  rangeValidationError: computed.error,
                  rangeWarning: computed.warning,
                }
              : {}),
          };
        }),

      updateSplitMode: (splitMode) =>
        set((state) => {
          const computed = recomputeGroups({ ...state, splitMode });
          return {
            splitMode,
            outputGroups: computed.groups,
            rangeValidationError: computed.error,
            rangeWarning: computed.warning,
          };
        }),

      updatePageRanges: (pageRangesInput) =>
        set((state) => {
          const computed = recomputeGroups({
            ...state,
            splitMode: 'ranges',
            pageRangesInput,
          });
          return {
            splitMode: 'ranges',
            pageRangesInput,
            outputGroups: computed.groups,
            rangeValidationError: computed.error,
            rangeWarning: computed.warning,
          };
        }),

      setPreserveRangeOrder: (preserveRangeOrder) =>
        set((state) => {
          const computed = recomputeGroups({
            ...state,
            preserveRangeOrder,
          });
          return {
            preserveRangeOrder,
            outputGroups: computed.groups,
            rangeValidationError: computed.error,
            rangeWarning: computed.warning,
          };
        }),

      updateSplitInterval: (splitInterval) =>
        set((state) => {
          const computed = recomputeGroups({
            ...state,
            splitMode: 'interval',
            splitInterval,
          });
          return {
            splitMode: 'interval',
            splitInterval,
            outputGroups: computed.groups,
            rangeValidationError: computed.error,
            rangeWarning: computed.warning,
          };
        }),

      updateGroupCount: (groupCount) =>
        set((state) => {
          const computed = recomputeGroups({
            ...state,
            splitMode: 'equal-groups',
            groupCount,
          });
          return {
            splitMode: 'equal-groups',
            groupCount,
            outputGroups: computed.groups,
            rangeValidationError: computed.error,
            rangeWarning: computed.warning,
          };
        }),

      generateOutputGroups: () =>
        set((state) => {
          const computed = recomputeGroups(state);
          return {
            outputGroups: computed.groups,
            rangeValidationError: computed.error,
            rangeWarning: computed.warning,
          };
        }),

      reorderOutputGroups: (fromIndex, toIndex) =>
        set((state) => {
          if (
            fromIndex < 0 ||
            toIndex < 0 ||
            fromIndex >= state.outputGroups.length ||
            toIndex >= state.outputGroups.length ||
            fromIndex === toIndex
          ) {
            return state;
          }
          return {
            outputGroups: arrayMove(state.outputGroups, fromIndex, toIndex),
          };
        }),

      renameOutputGroup: (groupId, nextName) =>
        set((state) => ({
          outputGroups: state.outputGroups.map((g) =>
            g.id === groupId ? { ...g, name: normalizePdfFilename(nextName) } : g
          ),
        })),

      toggleOutputGroupSelected: (groupId) =>
        set((state) => ({
          outputGroups: state.outputGroups.map((g) =>
            g.id === groupId ? { ...g, selected: !g.selected } : g
          ),
        })),

      removeOutputGroup: (groupId) =>
        set((state) => {
          const next = state.outputGroups.filter((g) => g.id !== groupId);
          return {
            outputGroups: next,
            isPreviewMode: next.length === 0 ? false : state.isPreviewMode,
          };
        }),

      setPreviewMode: (isPreviewMode) => set({ isPreviewMode }),

      setExportSettings: (patch) =>
        set((state) => {
          const nextSettings = { ...state.exportSettings, ...patch };
          const shouldRebuildNames =
            patch.filenamePrefix !== undefined ||
            patch.customFilename !== undefined;
          if (!shouldRebuildNames) {
            return { exportSettings: nextSettings };
          }
          const computed = recomputeGroups({
            ...state,
            exportSettings: nextSettings,
          });
          return {
            exportSettings: nextSettings,
            outputGroups: computed.groups,
            rangeValidationError: computed.error,
            rangeWarning: computed.warning,
          };
        }),

      startSplit: () =>
        set({
          processingStatus: 'reading',
          processingError: null,
          lastSplitResult: null,
          processingProgress: {
            stage: 'reading',
            percent: 5,
            message: 'Reading source document...',
          },
        }),

      updateSplitProgress: (event) =>
        set({
          processingProgress: event,
          processingStatus: event.stage,
        }),

      completeSplit: (summary) =>
        set({
          processingStatus: 'completed',
          lastSplitResult: summary,
          processingError: null,
          processingProgress: {
            stage: 'completed',
            percent: 100,
            message: 'Completed',
            currentDocumentIndex: summary.totalOutputFiles,
            totalDocuments: summary.totalOutputFiles,
          },
        }),

      failSplit: (stage, message) =>
        set({
          processingStatus: stage,
          processingError: message,
          processingProgress: {
            stage,
            percent: 0,
            message,
          },
        }),

      resetSplitStatus: () =>
        set({
          processingStatus: 'idle',
          processingError: null,
          lastSplitResult: null,
          processingProgress: DEFAULT_PROGRESS,
        }),

      clearWorkspace: () =>
        set((state) => ({
          sourceDocument: null,
          selectedPages: [],
          lastClickedPage: null,
          outputGroups: [],
          rangeValidationError: null,
          rangeWarning: null,
          isPreviewMode: false,
          processingStatus: 'idle',
          processingError: null,
          lastSplitResult: null,
          processingProgress: DEFAULT_PROGRESS,
          exportSettings: {
            ...DEFAULT_EXPORT_SETTINGS,
            outputDirectory: state.exportSettings.outputDirectory,
          },
        })),
    }),
    {
      name: 'pdfusion-split-workspace-v1',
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
        splitMode: state.splitMode,
        pageRangesInput: state.pageRangesInput,
        preserveRangeOrder: state.preserveRangeOrder,
        splitInterval: state.splitInterval,
        groupCount: state.groupCount,
        exportSettings: state.exportSettings,
      }),
    }
  )
);
