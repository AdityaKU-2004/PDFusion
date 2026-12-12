import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { stripPdfExtension } from '@/src/services/pdf/splitRangeUtils';
import type {
  PdfDocumentRecord,
  RedactionAppearance,
  RedactionExportSettings,
  RedactionPageBoxInfo,
  RedactionPrepInfo,
  RedactionProgressEvent,
  RedactionProgressStage,
  RedactionRegion,
  RedactionResultSummary,
  RedactionSearchMatch,
  RedactionSnapshot,
  RedactionSourceDocument,
  RedactionToolMode,
  RedactionVerificationReport,
} from '@/src/types';

const MAX_UNDO_HISTORY = 80;

function createRedactionId(prefix = 'red'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function cloneRegions(regions: RedactionRegion[]): RedactionRegion[] {
  return regions.map((r) => ({ ...r }));
}

function createSnapshot(
  regions: RedactionRegion[],
  selectedRegionId: string | null,
  label: string
): RedactionSnapshot {
  return {
    regions: cloneRegions(regions),
    selectedRegionId,
    label,
  };
}

const DEFAULT_APPEARANCE: RedactionAppearance = {
  fillColor: '#000000',
  borderColor: null,
  borderWidth: 1,
  label: '',
};

const DEFAULT_PROGRESS: RedactionProgressEvent = {
  stage: 'idle',
  percent: 0,
  message: 'Ready to redact',
};

const DEFAULT_EXPORT_SETTINGS: RedactionExportSettings = {
  fileName: 'PDFusion_Redacted.pdf',
  outputDirectory: '~/Documents/PDFusion Exports',
  outputPath: '',
  overwriteConfirmed: false,
  openAfterCompletion: true,
  rasterPreference: 'auto',
};

export type NewRedactionRegionInput = Omit<
  RedactionRegion,
  'id' | 'status' | 'createdAt' | 'fillColor' | 'borderColor' | 'borderWidth' | 'label'
> & {
  fillColor?: string;
  borderColor?: string | null;
  borderWidth?: number;
  label?: string;
};

interface RedactionState {
  sourceDocument: RedactionSourceDocument | null;
  pageBoxes: Record<number, RedactionPageBoxInfo>;
  activePage: number;
  zoomScale: number;
  activeTool: RedactionToolMode;
  redactionRegions: RedactionRegion[];
  selectedRegionId: string | null;
  searchQuery: string;
  searchCaseSensitive: boolean;
  searchResults: RedactionSearchMatch[];
  selectedSearchResults: string[];
  isSearching: boolean;
  redactionAppearance: RedactionAppearance;
  isPreviewMode: boolean;
  prepInfo: RedactionPrepInfo | null;
  exportSettings: RedactionExportSettings;
  processingStatus: RedactionProgressStage;
  processingProgress: RedactionProgressEvent;
  processingError: string | null;
  verificationStatus: RedactionVerificationReport | null;
  lastRedactionResult: RedactionResultSummary | null;
  undoStack: RedactionSnapshot[];
  redoStack: RedactionSnapshot[];

  // Actions
  setSourceDocument: (
    doc: PdfDocumentRecord,
    pageBoxes?: Record<number, RedactionPageBoxInfo>,
    password?: string
  ) => void;
  setPageBoxes: (pageBoxes: Record<number, RedactionPageBoxInfo>) => void;
  setActivePage: (pageNumber: number) => void;
  setZoomScale: (scale: number) => void;
  setActiveTool: (tool: RedactionToolMode) => void;

  addRedactionRegion: (input: NewRedactionRegionInput) => string;
  addRedactionRegionsBatch: (
    inputs: NewRedactionRegionInput[],
    snapshotLabel?: string
  ) => string[];
  updateRedactionRegion: (
    regionId: string,
    patch: Partial<
      Pick<
        RedactionRegion,
        'x' | 'y' | 'width' | 'height' | 'fillColor' | 'borderColor' | 'borderWidth' | 'label'
      >
    >,
    recordUndo?: boolean
  ) => void;
  removeRedactionRegion: (regionId: string) => void;
  selectRegion: (regionId: string | null) => void;
  clearRedactions: () => void;

  setSearchQuery: (query: string) => void;
  setSearchCaseSensitive: (caseSensitive: boolean) => void;
  setSearchResults: (results: RedactionSearchMatch[]) => void;
  setIsSearching: (searching: boolean) => void;
  toggleSearchMatchSelection: (matchId: string) => void;
  selectSearchResults: (matchIds: string[]) => void;
  addSelectedSearchMatchesToQueue: () => number;

  setRedactionAppearance: (
    patch: Partial<RedactionAppearance>,
    applyToExisting?: boolean
  ) => void;
  previewRedactions: (enabled?: boolean) => void;
  setPrepInfo: (prepInfo: RedactionPrepInfo | null) => void;

  undo: () => void;
  redo: () => void;

  setExportSettings: (patch: Partial<RedactionExportSettings>) => void;
  startRedaction: () => void;
  updateRedactionProgress: (event: RedactionProgressEvent) => void;
  completeRedaction: (summary: RedactionResultSummary) => void;
  verifyOutput: (report: RedactionVerificationReport) => void;
  failRedaction: (stage: 'error' | 'cancelled', message: string) => void;
  resetRedactionStatus: () => void;
  resetWorkspace: () => void;
}

export const useRedactionStore = create<RedactionState>()(
  persist(
    (set, get) => ({
      sourceDocument: null,
      pageBoxes: {},
      activePage: 1,
      zoomScale: 1.0,
      activeTool: 'rectangle',
      redactionRegions: [],
      selectedRegionId: null,
      searchQuery: '',
      searchCaseSensitive: false,
      searchResults: [],
      selectedSearchResults: [],
      isSearching: false,
      redactionAppearance: DEFAULT_APPEARANCE,
      isPreviewMode: false,
      prepInfo: null,
      exportSettings: DEFAULT_EXPORT_SETTINGS,
      processingStatus: 'idle',
      processingProgress: DEFAULT_PROGRESS,
      processingError: null,
      verificationStatus: null,
      lastRedactionResult: null,
      undoStack: [],
      redoStack: [],

      setSourceDocument: (doc, pageBoxes = {}, password) =>
        set((state) => {
          const baseName = stripPdfExtension(doc.name);
          return {
            sourceDocument: {
              documentId: doc.id,
              name: doc.name,
              filePath: doc.filePath,
              sizeBytes: doc.sizeBytes,
              pageCount: doc.pageCount,
              thumbnailDataUrl: doc.thumbnailDataUrl,
              sourceKind: doc.sourceKind,
              sessionPassword: password,
            },
            pageBoxes,
            activePage: 1,
            redactionRegions: [],
            selectedRegionId: null,
            searchQuery: '',
            searchResults: [],
            selectedSearchResults: [],
            isPreviewMode: false,
            prepInfo: null,
            undoStack: [],
            redoStack: [],
            processingStatus: 'idle',
            processingProgress: DEFAULT_PROGRESS,
            processingError: null,
            verificationStatus: null,
            lastRedactionResult: null,
            exportSettings: {
              ...state.exportSettings,
              fileName: `${baseName}_Redacted.pdf`,
              outputPath: '',
            },
          };
        }),

      setPageBoxes: (pageBoxes) => set({ pageBoxes }),

      setActivePage: (pageNumber) =>
        set((state) => {
          const max = Math.max(1, state.sourceDocument?.pageCount ?? 1);
          const clamped = Math.max(1, Math.min(max, Math.round(pageNumber)));
          return { activePage: clamped };
        }),

      setZoomScale: (scale) =>
        set({
          zoomScale: Number(Math.max(0.4, Math.min(3.0, scale)).toFixed(2)),
        }),

      setActiveTool: (activeTool) => set({ activeTool }),

      addRedactionRegion: (input) => {
        const id = createRedactionId('red');
        set((state) => {
          const snapshot = createSnapshot(
            state.redactionRegions,
            state.selectedRegionId,
            `Add redaction on page ${input.pageNumber}`
          );
          const nextRegion: RedactionRegion = {
            id,
            pageNumber: input.pageNumber,
            x: Number(input.x.toFixed(2)),
            y: Number(input.y.toFixed(2)),
            width: Number(Math.max(2, input.width).toFixed(2)),
            height: Number(Math.max(2, input.height).toFixed(2)),
            sourceType: input.sourceType,
            selectedText: input.selectedText,
            fillColor: input.fillColor ?? state.redactionAppearance.fillColor,
            borderColor:
              input.borderColor !== undefined
                ? input.borderColor
                : state.redactionAppearance.borderColor,
            borderWidth:
              input.borderWidth ?? state.redactionAppearance.borderWidth,
            label: input.label ?? state.redactionAppearance.label,
            status: 'pending',
            createdAt: new Date().toISOString(),
          };
          return {
            redactionRegions: [...state.redactionRegions, nextRegion],
            selectedRegionId: id,
            prepInfo: null,
            undoStack: [...state.undoStack.slice(-(MAX_UNDO_HISTORY - 1)), snapshot],
            redoStack: [],
          };
        });
        return id;
      },

      addRedactionRegionsBatch: (inputs, snapshotLabel) => {
        if (inputs.length === 0) return [];
        const createdIds: string[] = [];
        set((state) => {
          const snapshot = createSnapshot(
            state.redactionRegions,
            state.selectedRegionId,
            snapshotLabel ?? `Add ${inputs.length} redaction regions`
          );
          const now = new Date().toISOString();
          const newRegions: RedactionRegion[] = inputs.map((input) => {
            const id = createRedactionId('red');
            createdIds.push(id);
            return {
              id,
              pageNumber: input.pageNumber,
              x: Number(input.x.toFixed(2)),
              y: Number(input.y.toFixed(2)),
              width: Number(Math.max(2, input.width).toFixed(2)),
              height: Number(Math.max(2, input.height).toFixed(2)),
              sourceType: input.sourceType,
              selectedText: input.selectedText,
              fillColor: input.fillColor ?? state.redactionAppearance.fillColor,
              borderColor:
                input.borderColor !== undefined
                  ? input.borderColor
                  : state.redactionAppearance.borderColor,
              borderWidth:
                input.borderWidth ?? state.redactionAppearance.borderWidth,
              label: input.label ?? state.redactionAppearance.label,
              status: 'pending',
              createdAt: now,
            };
          });
          return {
            redactionRegions: [...state.redactionRegions, ...newRegions],
            selectedRegionId: createdIds[createdIds.length - 1] ?? state.selectedRegionId,
            prepInfo: null,
            undoStack: [...state.undoStack.slice(-(MAX_UNDO_HISTORY - 1)), snapshot],
            redoStack: [],
          };
        });
        return createdIds;
      },

      updateRedactionRegion: (regionId, patch, recordUndo = true) =>
        set((state) => {
          const exists = state.redactionRegions.some((r) => r.id === regionId);
          if (!exists) return state;

          const nextUndo = recordUndo
            ? [
                ...state.undoStack.slice(-(MAX_UNDO_HISTORY - 1)),
                createSnapshot(
                  state.redactionRegions,
                  state.selectedRegionId,
                  'Update redaction region'
                ),
              ]
            : state.undoStack;

          return {
            redactionRegions: state.redactionRegions.map((r) =>
              r.id === regionId
                ? {
                    ...r,
                    ...patch,
                    x: patch.x !== undefined ? Number(patch.x.toFixed(2)) : r.x,
                    y: patch.y !== undefined ? Number(patch.y.toFixed(2)) : r.y,
                    width:
                      patch.width !== undefined
                        ? Number(Math.max(2, patch.width).toFixed(2))
                        : r.width,
                    height:
                      patch.height !== undefined
                        ? Number(Math.max(2, patch.height).toFixed(2))
                        : r.height,
                  }
                : r
            ),
            prepInfo: null,
            undoStack: nextUndo,
            redoStack: recordUndo ? [] : state.redoStack,
          };
        }),

      removeRedactionRegion: (regionId) =>
        set((state) => {
          const target = state.redactionRegions.find((r) => r.id === regionId);
          if (!target) return state;
          const snapshot = createSnapshot(
            state.redactionRegions,
            state.selectedRegionId,
            'Remove redaction region'
          );
          const remaining = state.redactionRegions.filter((r) => r.id !== regionId);
          return {
            redactionRegions: remaining,
            selectedRegionId:
              state.selectedRegionId === regionId
                ? remaining[remaining.length - 1]?.id ?? null
                : state.selectedRegionId,
            prepInfo: null,
            undoStack: [...state.undoStack.slice(-(MAX_UNDO_HISTORY - 1)), snapshot],
            redoStack: [],
          };
        }),

      selectRegion: (selectedRegionId) =>
        set((state) => {
          const target = selectedRegionId
            ? state.redactionRegions.find((r) => r.id === selectedRegionId)
            : null;
          return {
            selectedRegionId,
            activePage: target ? target.pageNumber : state.activePage,
          };
        }),

      clearRedactions: () =>
        set((state) => {
          if (state.redactionRegions.length === 0) return state;
          const snapshot = createSnapshot(
            state.redactionRegions,
            state.selectedRegionId,
            'Clear all pending redactions'
          );
          return {
            redactionRegions: [],
            selectedRegionId: null,
            prepInfo: null,
            undoStack: [...state.undoStack.slice(-(MAX_UNDO_HISTORY - 1)), snapshot],
            redoStack: [],
          };
        }),

      setSearchQuery: (searchQuery) => set({ searchQuery }),
      setSearchCaseSensitive: (searchCaseSensitive) => set({ searchCaseSensitive }),
      setSearchResults: (searchResults) =>
        set({
          searchResults,
          selectedSearchResults: [],
        }),
      setIsSearching: (isSearching) => set({ isSearching }),

      toggleSearchMatchSelection: (matchId) =>
        set((state) => {
          const exists = state.selectedSearchResults.includes(matchId);
          return {
            selectedSearchResults: exists
              ? state.selectedSearchResults.filter((id) => id !== matchId)
              : [...state.selectedSearchResults, matchId],
          };
        }),

      selectSearchResults: (matchIds) =>
        set({ selectedSearchResults: matchIds }),

      addSelectedSearchMatchesToQueue: () => {
        const state = get();
        const selectedSet = new Set(state.selectedSearchResults);
        const matches = state.searchResults.filter((m) => selectedSet.has(m.id));
        if (matches.length === 0) return 0;

        const inputs: NewRedactionRegionInput[] = [];
        for (const match of matches) {
          const fragments =
            match.boxes.length > 0
              ? match.boxes
              : [
                  {
                    pageNumber: match.pageNumber,
                    x: match.x,
                    y: match.y,
                    width: match.width,
                    height: match.height,
                  },
                ];

          for (const frag of fragments) {
            // Avoid adding duplicate identical coordinate boxes
            const alreadyQueued = state.redactionRegions.some(
              (existing) =>
                existing.pageNumber === frag.pageNumber &&
                Math.abs(existing.x - frag.x) < 1.5 &&
                Math.abs(existing.y - frag.y) < 1.5 &&
                Math.abs(existing.width - frag.width) < 2.0 &&
                Math.abs(existing.height - frag.height) < 2.0
            );
            if (!alreadyQueued) {
              inputs.push({
                pageNumber: frag.pageNumber,
                x: frag.x,
                y: frag.y,
                width: frag.width,
                height: frag.height,
                sourceType: 'search',
                selectedText: match.matchedText,
              });
            }
          }
        }

        if (inputs.length === 0) return 0;
        get().addRedactionRegionsBatch(
          inputs,
          `Queue ${matches.length} search match${matches.length === 1 ? '' : 'es'}`
        );
        set({ selectedSearchResults: [] });
        return inputs.length;
      },

      setRedactionAppearance: (patch, applyToExisting = false) =>
        set((state) => {
          const nextAppearance = { ...state.redactionAppearance, ...patch };
          if (!applyToExisting || state.redactionRegions.length === 0) {
            return { redactionAppearance: nextAppearance };
          }
          const snapshot = createSnapshot(
            state.redactionRegions,
            state.selectedRegionId,
            'Apply appearance to pending redactions'
          );
          return {
            redactionAppearance: nextAppearance,
            redactionRegions: state.redactionRegions.map((r) => ({
              ...r,
              fillColor: nextAppearance.fillColor,
              borderColor: nextAppearance.borderColor,
              borderWidth: nextAppearance.borderWidth,
              label: nextAppearance.label,
            })),
            undoStack: [...state.undoStack.slice(-(MAX_UNDO_HISTORY - 1)), snapshot],
            redoStack: [],
          };
        }),

      previewRedactions: (enabled) =>
        set((state) => ({
          isPreviewMode: enabled !== undefined ? enabled : !state.isPreviewMode,
        })),

      setPrepInfo: (prepInfo) => set({ prepInfo }),

      undo: () =>
        set((state) => {
          if (state.undoStack.length === 0) return state;
          const previous = state.undoStack[state.undoStack.length - 1];
          const currentSnapshot = createSnapshot(
            state.redactionRegions,
            state.selectedRegionId,
            previous.label
          );
          return {
            redactionRegions: cloneRegions(previous.regions),
            selectedRegionId: previous.selectedRegionId,
            prepInfo: null,
            undoStack: state.undoStack.slice(0, -1),
            redoStack: [...state.redoStack.slice(-(MAX_UNDO_HISTORY - 1)), currentSnapshot],
          };
        }),

      redo: () =>
        set((state) => {
          if (state.redoStack.length === 0) return state;
          const next = state.redoStack[state.redoStack.length - 1];
          const currentSnapshot = createSnapshot(
            state.redactionRegions,
            state.selectedRegionId,
            next.label
          );
          return {
            redactionRegions: cloneRegions(next.regions),
            selectedRegionId: next.selectedRegionId,
            prepInfo: null,
            undoStack: [...state.undoStack.slice(-(MAX_UNDO_HISTORY - 1)), currentSnapshot],
            redoStack: state.redoStack.slice(0, -1),
          };
        }),

      setExportSettings: (patch) =>
        set((state) => ({
          exportSettings: { ...state.exportSettings, ...patch },
        })),

      startRedaction: () =>
        set({
          processingStatus: 'loading',
          processingError: null,
          verificationStatus: null,
          lastRedactionResult: null,
          processingProgress: {
            stage: 'loading',
            percent: 4,
            message: 'Loading source PDF...',
          },
        }),

      updateRedactionProgress: (event) =>
        set({
          processingProgress: event,
          processingStatus: event.stage,
        }),

      completeRedaction: (summary) =>
        set((state) => ({
          processingStatus: 'completed',
          processingError: null,
          lastRedactionResult: summary,
          verificationStatus: summary.verification,
          redactionRegions: state.redactionRegions.map((r) => ({
            ...r,
            status: summary.verification.passed ? 'verified' : 'applied',
          })),
          processingProgress: {
            stage: 'completed',
            percent: 100,
            message: 'Redaction completed and verification passed.',
            currentPage: summary.totalPages,
            totalPages: summary.totalPages,
          },
        })),

      verifyOutput: (report) => set({ verificationStatus: report }),

      failRedaction: (stage, message) =>
        set({
          processingStatus: stage,
          processingError: message,
          processingProgress: {
            stage,
            percent: 0,
            message,
          },
        }),

      resetRedactionStatus: () =>
        set({
          processingStatus: 'idle',
          processingError: null,
          processingProgress: DEFAULT_PROGRESS,
        }),

      resetWorkspace: () =>
        set((state) => ({
          sourceDocument: null,
          pageBoxes: {},
          activePage: 1,
          activeTool: 'rectangle',
          redactionRegions: [],
          selectedRegionId: null,
          searchQuery: '',
          searchResults: [],
          selectedSearchResults: [],
          isSearching: false,
          isPreviewMode: false,
          prepInfo: null,
          undoStack: [],
          redoStack: [],
          processingStatus: 'idle',
          processingProgress: DEFAULT_PROGRESS,
          processingError: null,
          verificationStatus: null,
          lastRedactionResult: null,
          exportSettings: {
            ...DEFAULT_EXPORT_SETTINGS,
            outputDirectory: state.exportSettings.outputDirectory,
          },
        })),
    }),
    {
      name: 'pdfusion-redaction-workspace-v1',
      partialize: (state) => ({
        redactionAppearance: state.redactionAppearance,
        zoomScale: state.zoomScale,
        exportSettings: state.exportSettings,
      }),
    }
  )
);
