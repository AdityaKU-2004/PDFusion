import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type {
  CompressedOutputValidation,
  CompressionJobResult,
  CompressionPresetId,
  CompressionProgressEvent,
  CompressionQueueItem,
  CompressionQueueItemStatus,
  CompressionSettings,
  CompressionSourceInfo,
  CustomCompressionPreset,
  GhostscriptStatus,
  PdfDocumentRecord,
} from '@/src/types';
import {
  buildDefaultCompressedFileName,
  getDefaultSettingsForPreset,
} from '@/src/utils/compressionPresets';

export interface CompressionState {
  importedFiles: CompressionQueueItem[];
  selectedFileId: string | null;
  selectedPreset: CompressionPresetId;
  customSettings: CompressionSettings;
  customPresets: CustomCompressionPreset[];
  compressionQueue: string[];
  activeJob: string | null;
  completedJobs: string[];
  failedJobs: string[];
  cancelledJobs: string[];
  compressionResults: CompressionJobResult[];
  ghostscriptStatus: GhostscriptStatus | null;
  isCompressing: boolean;
  progress: CompressionProgressEvent | null;
  error: string | null;

  addFiles: (
    docs: PdfDocumentRecord[],
    passwordsByDocId?: Record<string, string>
  ) => void;
  removeFile: (itemId: string) => void;
  clearFiles: () => void;
  setSelectedFileId: (itemId: string | null) => void;
  setFileStatus: (
    itemId: string,
    status: CompressionQueueItemStatus,
    errorMessage?: string | null
  ) => void;
  setFileInfo: (itemId: string, info: CompressionSourceInfo) => void;
  setFilePassword: (itemId: string, password: string) => void;
  clearSensitivePasswords: () => void;
  setFileOutputName: (itemId: string, outputName: string) => void;
  setFilePreset: (itemId: string, presetId: CompressionPresetId) => void;

  setPreset: (presetId: CompressionPresetId) => void;
  updateCustomSettings: (patch: Partial<CompressionSettings>) => void;
  restoreDefaultSettings: () => void;
  resetSettings: () => void;
  saveCustomPreset: (name: string) => CustomCompressionPreset | null;
  applyCustomPreset: (customPresetId: string) => void;
  deleteCustomPreset: (customPresetId: string) => void;

  setGhostscriptStatus: (status: GhostscriptStatus | null) => void;
  startCompression: (jobId: string, itemIds: string[]) => void;
  updateProgress: (progress: CompressionProgressEvent) => void;
  completeCompression: (
    results: CompressionJobResult[],
    cancelled?: boolean
  ) => void;
  failCompression: (errorMessage: string, itemIds?: string[]) => void;
  cancelCompression: (itemIds?: string[]) => void;

  updateResultValidation: (
    jobId: string,
    documentId: string,
    validation: CompressedOutputValidation
  ) => void;
  markResultDiscarded: (jobId: string, documentId: string) => void;
  markResultKept: (jobId: string, documentId: string) => void;
  setResultOutputPath: (
    jobId: string,
    documentId: string,
    newOutputPath: string,
    newOutputName: string
  ) => void;

  clearResults: () => void;
  resetCompression: () => void;
}

const DEFAULT_SETTINGS = getDefaultSettingsForPreset('balanced');

export const useCompressionStore = create<CompressionState>()(
  persist(
    (set, get) => ({
      importedFiles: [],
      selectedFileId: null,
      selectedPreset: 'balanced',
      customSettings: { ...DEFAULT_SETTINGS },
      customPresets: [],
      compressionQueue: [],
      activeJob: null,
      completedJobs: [],
      failedJobs: [],
      cancelledJobs: [],
      compressionResults: [],
      ghostscriptStatus: null,
      isCompressing: false,
      progress: null,
      error: null,

      addFiles: (docs, passwordsByDocId) =>
        set((state) => {
          const existingByDocId = new Map(
            state.importedFiles.map((item) => [item.documentId, item])
          );
          const nextItems = [...state.importedFiles];
          let firstNewId: string | null = state.selectedFileId;

          for (const doc of docs) {
            const password = passwordsByDocId?.[doc.id];
            const existing = existingByDocId.get(doc.id);
            if (existing) {
              // Refresh path/metadata & session password in memory if re-imported
              const idx = nextItems.findIndex((i) => i.id === existing.id);
              if (idx >= 0) {
                nextItems[idx] = {
                  ...existing,
                  fileName: doc.name,
                  filePath: doc.filePath,
                  sizeBytes: doc.sizeBytes,
                  pageCount: doc.pageCount,
                  thumbnailDataUrl: doc.thumbnailDataUrl ?? existing.thumbnailDataUrl,
                  sessionPassword: password ?? existing.sessionPassword,
                };
              }
              if (!firstNewId) firstNewId = existing.id;
              continue;
            }

            const newItem: CompressionQueueItem = {
              id: `cmp-item-${doc.id}`,
              documentId: doc.id,
              fileName: doc.name,
              filePath: doc.filePath,
              sizeBytes: doc.sizeBytes,
              pageCount: doc.pageCount,
              thumbnailDataUrl: doc.thumbnailDataUrl,
              presetId: state.selectedPreset,
              customOutputName: buildDefaultCompressedFileName(doc.name),
              status:
                doc.validationStatus === 'password-required' && !password
                  ? 'password-required'
                  : 'ready',
              encrypted: doc.validationStatus === 'password-required',
              sessionPassword: password,
              info: null,
              sourceKind: doc.sourceKind,
            };

            nextItems.push(newItem);
            if (!firstNewId) firstNewId = newItem.id;
          }

          return {
            importedFiles: nextItems,
            selectedFileId: firstNewId ?? nextItems[0]?.id ?? null,
            error: null,
          };
        }),

      removeFile: (itemId) =>
        set((state) => {
          const filtered = state.importedFiles.filter((item) => item.id !== itemId);
          const nextSelected =
            state.selectedFileId === itemId
              ? filtered[0]?.id ?? null
              : state.selectedFileId;
          return {
            importedFiles: filtered,
            selectedFileId: nextSelected,
          };
        }),

      clearFiles: () =>
        set({
          importedFiles: [],
          selectedFileId: null,
          compressionQueue: [],
          error: null,
        }),

      setSelectedFileId: (selectedFileId) => set({ selectedFileId }),

      setFileStatus: (itemId, status, errorMessage = null) =>
        set((state) => ({
          importedFiles: state.importedFiles.map((item) =>
            item.id === itemId
              ? { ...item, status, errorMessage }
              : item
          ),
        })),

      setFileInfo: (itemId, info) =>
        set((state) => ({
          importedFiles: state.importedFiles.map((item) =>
            item.id === itemId
              ? {
                  ...item,
                  info,
                  pageCount: info.pageCount || item.pageCount,
                  sizeBytes: info.sizeBytes || item.sizeBytes,
                  encrypted: info.encrypted,
                  status:
                    info.encrypted && !item.sessionPassword
                      ? 'password-required'
                      : item.status === 'password-required'
                        ? 'ready'
                        : item.status,
                }
              : item
          ),
        })),

      setFilePassword: (itemId, password) =>
        set((state) => ({
          importedFiles: state.importedFiles.map((item) =>
            item.id === itemId
              ? {
                  ...item,
                  sessionPassword: password,
                  status:
                    item.status === 'password-required' ? 'ready' : item.status,
                  errorMessage: null,
                }
              : item
          ),
        })),

      clearSensitivePasswords: () =>
        set((state) => ({
          importedFiles: state.importedFiles.map((item) => {
            if (!item.sessionPassword) return item;
            const { sessionPassword: _dropped, ...rest } = item;
            return rest;
          }),
        })),

      setFileOutputName: (itemId, outputName) =>
        set((state) => ({
          importedFiles: state.importedFiles.map((item) =>
            item.id === itemId ? { ...item, customOutputName: outputName } : item
          ),
        })),

      setFilePreset: (itemId, presetId) =>
        set((state) => ({
          importedFiles: state.importedFiles.map((item) =>
            item.id === itemId ? { ...item, presetId } : item
          ),
        })),

      setPreset: (presetId) =>
        set((state) => {
          const nextSettings =
            presetId === 'custom'
              ? { ...state.customSettings, presetId: 'custom' as const }
              : getDefaultSettingsForPreset(presetId);

          return {
            selectedPreset: presetId,
            customSettings: nextSettings,
            importedFiles: state.importedFiles.map((item) => ({
              ...item,
              presetId,
            })),
          };
        }),

      updateCustomSettings: (patch) =>
        set((state) => {
          const updated: CompressionSettings = {
            ...state.customSettings,
            ...patch,
            presetId: 'custom',
          };
          return {
            selectedPreset: 'custom',
            customSettings: updated,
            importedFiles: state.importedFiles.map((item) => ({
              ...item,
              presetId: 'custom',
            })),
          };
        }),

      restoreDefaultSettings: () =>
        set((state) => {
          const targetPreset =
            state.selectedPreset === 'custom' ? 'balanced' : state.selectedPreset;
          const defaults = getDefaultSettingsForPreset(targetPreset);
          return {
            selectedPreset: targetPreset,
            customSettings: defaults,
            importedFiles: state.importedFiles.map((item) => ({
              ...item,
              presetId: targetPreset,
            })),
          };
        }),

      resetSettings: () =>
        set((state) => ({
          selectedPreset: 'balanced',
          customSettings: getDefaultSettingsForPreset('balanced'),
          importedFiles: state.importedFiles.map((item) => ({
            ...item,
            presetId: 'balanced',
          })),
        })),

      saveCustomPreset: (rawName) => {
        const name = rawName.trim();
        if (!name) return null;
        const created: CustomCompressionPreset = {
          id: `custom-${Date.now()}`,
          name,
          createdAt: new Date().toISOString(),
          settings: {
            ...get().customSettings,
            presetId: 'custom',
          },
        };
        set((state) => ({
          customPresets: [created, ...state.customPresets.slice(0, 14)],
          selectedPreset: 'custom',
        }));
        return created;
      },

      applyCustomPreset: (customPresetId) =>
        set((state) => {
          const found = state.customPresets.find((p) => p.id === customPresetId);
          if (!found) return state;
          return {
            selectedPreset: 'custom',
            customSettings: { ...found.settings, presetId: 'custom' },
            importedFiles: state.importedFiles.map((item) => ({
              ...item,
              presetId: 'custom',
            })),
          };
        }),

      deleteCustomPreset: (customPresetId) =>
        set((state) => ({
          customPresets: state.customPresets.filter((p) => p.id !== customPresetId),
        })),

      setGhostscriptStatus: (ghostscriptStatus) => set({ ghostscriptStatus }),

      startCompression: (jobId, itemIds) =>
        set((state) => ({
          isCompressing: true,
          activeJob: jobId,
          compressionQueue: itemIds,
          error: null,
          progress: null,
          importedFiles: state.importedFiles.map((item) =>
            itemIds.includes(item.id)
              ? { ...item, status: 'compressing', errorMessage: null }
              : item
          ),
        })),

      updateProgress: (progress) =>
        set((state) => ({
          progress,
          importedFiles: state.importedFiles.map((item) =>
            item.documentId === progress.documentId
              ? { ...item, status: 'compressing' }
              : item
          ),
        })),

      completeCompression: (results, cancelled = false) =>
        set((state) => {
          const byDocId = new Map(results.map((r) => [r.documentId, r]));
          const nextCompleted = [...state.completedJobs];
          const nextFailed = [...state.failedJobs];
          const nextCancelled = [...state.cancelledJobs];

          for (const res of results) {
            if (res.status === 'completed') {
              nextCompleted.push(res.jobId);
            } else if (res.status === 'failed') {
              nextFailed.push(res.jobId);
            } else if (res.status === 'cancelled') {
              nextCancelled.push(res.jobId);
            }
          }

          return {
            isCompressing: false,
            activeJob: null,
            compressionQueue: [],
            progress: null,
            error: cancelled ? 'Compression cancelled by user.' : null,
            completedJobs: nextCompleted,
            failedJobs: nextFailed,
            cancelledJobs: nextCancelled,
            compressionResults: [
              ...results,
              ...state.compressionResults.filter(
                (prev) =>
                  !results.some(
                    (next) =>
                      next.documentId === prev.documentId &&
                      next.outputPath === prev.outputPath
                  )
              ),
            ],
            importedFiles: state.importedFiles.map((item) => {
              const res = byDocId.get(item.documentId);
              if (!res) {
                return item.status === 'compressing'
                  ? { ...item, status: cancelled ? 'cancelled' : 'ready' }
                  : item;
              }
              return {
                ...item,
                status:
                  res.status === 'completed'
                    ? 'completed'
                    : res.status === 'cancelled'
                      ? 'cancelled'
                      : 'failed',
                errorMessage: res.errorMessage ?? null,
              };
            }),
          };
        }),

      failCompression: (errorMessage, itemIds) =>
        set((state) => ({
          isCompressing: false,
          activeJob: null,
          compressionQueue: [],
          progress: null,
          error: errorMessage,
          failedJobs: state.activeJob
            ? [...state.failedJobs, state.activeJob]
            : state.failedJobs,
          importedFiles: state.importedFiles.map((item) =>
            !itemIds || itemIds.includes(item.id)
              ? { ...item, status: 'failed', errorMessage }
              : item
          ),
        })),

      cancelCompression: (itemIds) =>
        set((state) => ({
          isCompressing: false,
          activeJob: null,
          compressionQueue: [],
          progress: null,
          error: 'Compression cancelled by user.',
          cancelledJobs: state.activeJob
            ? [...state.cancelledJobs, state.activeJob]
            : state.cancelledJobs,
          importedFiles: state.importedFiles.map((item) =>
            !itemIds || itemIds.includes(item.id) || item.status === 'compressing'
              ? { ...item, status: 'cancelled' }
              : item
          ),
        })),

      updateResultValidation: (jobId, documentId, validation) =>
        set((state) => ({
          compressionResults: state.compressionResults.map((res) =>
            res.jobId === jobId && res.documentId === documentId
              ? { ...res, validation }
              : res
          ),
        })),

      markResultDiscarded: (jobId, documentId) =>
        set((state) => ({
          compressionResults: state.compressionResults.map((res) =>
            res.jobId === jobId && res.documentId === documentId
              ? { ...res, status: 'discarded' }
              : res
          ),
        })),

      markResultKept: (jobId, documentId) =>
        set((state) => ({
          compressionResults: state.compressionResults.map((res) =>
            res.jobId === jobId && res.documentId === documentId
              ? { ...res, keptLargerOutput: true }
              : res
          ),
        })),

      setResultOutputPath: (jobId, documentId, newOutputPath, newOutputName) =>
        set((state) => ({
          compressionResults: state.compressionResults.map((res) =>
            res.jobId === jobId && res.documentId === documentId
              ? { ...res, outputPath: newOutputPath, outputName: newOutputName }
              : res
          ),
        })),

      clearResults: () =>
        set({
          compressionResults: [],
          error: null,
        }),

      resetCompression: () =>
        set({
          importedFiles: [],
          selectedFileId: null,
          compressionQueue: [],
          activeJob: null,
          completedJobs: [],
          failedJobs: [],
          cancelledJobs: [],
          compressionResults: [],
          isCompressing: false,
          progress: null,
          error: null,
        }),
    }),
    {
      name: 'pdfusion-compression-prefs-v1',
      // Security: Persist ONLY user presets and custom settings — never passwords, paths, or temporary payloads.
      partialize: (state) => ({
        selectedPreset: state.selectedPreset,
        customSettings: state.customSettings,
        customPresets: state.customPresets,
      }),
    }
  )
);
