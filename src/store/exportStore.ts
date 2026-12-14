import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type {
  ExportJobOutputInfo,
  ExportJobRecord,
  ExportOperationKind,
  ExportOutputOptions,
  StructuredAppError,
} from '@/src/types';
import {
  DEFAULT_EXPORT_OPTIONS,
  formatExportOperationLabel,
} from '@/src/types';

export interface ExportProgressSnapshot {
  activeJobId: string | null;
  operationLabel: string;
  currentFileName: string;
  stage: string;
  percent: number | null;
  indeterminate: boolean;
  startedAt: string | null;
  queuePosition: number;
  completedCount: number;
  remainingCount: number;
}

export interface ExportSettingsState {
  lastExportDirectory: string;
  defaultOptions: ExportOutputOptions;
  maxConcurrency: 1 | 2;
  pauseBetweenJobs: boolean;
}

export type ExportJobExecutor = (
  job: ExportJobRecord,
  helpers: {
    reportProgress: (patch: {
      stage?: string;
      percent?: number | null;
      indeterminate?: boolean;
      message?: string;
    }) => void;
    signal: AbortSignal;
  }
) => Promise<ExportJobOutputInfo>;

const executorRegistry = new Map<string, ExportJobExecutor>();
const abortControllers = new Map<string, AbortController>();

export function registerExportExecutor(
  jobId: string,
  executor: ExportJobExecutor
): void {
  executorRegistry.set(jobId, executor);
}

export function unregisterExportExecutor(jobId: string): void {
  executorRegistry.delete(jobId);
  abortControllers.delete(jobId);
}

export function sanitizeOutputFileName(
  rawName: string,
  fallback = 'PDFusion_Export.pdf'
): string {
  const cleaned = rawName
    .trim()
    .replace(/[\\/:*?"<>|\0]/g, '_')
    .replace(/\.{2,}/g, '.');
  const base = cleaned || fallback;
  return base.toLowerCase().endsWith('.pdf') ? base : `${base}.pdf`;
}

export function resolveUniqueOutputFilename(
  desiredName: string,
  existingNames: string[]
): string {
  const sanitized = sanitizeOutputFileName(desiredName);
  const lowerExisting = new Set(existingNames.map((n) => n.toLowerCase()));
  if (!lowerExisting.has(sanitized.toLowerCase())) {
    return sanitized;
  }

  const stem = sanitized.replace(/\.pdf$/i, '');
  let counter = 1;
  while (counter < 1000) {
    const candidate = `${stem} (${counter}).pdf`;
    if (!lowerExisting.has(candidate.toLowerCase())) {
      return candidate;
    }
    counter += 1;
  }
  return `${stem}_${Date.now()}.pdf`;
}

interface ExportStoreState {
  exportQueue: ExportJobRecord[];
  activeExportIds: string[];
  completedExports: ExportJobRecord[];
  failedExports: ExportJobRecord[];
  exportProgress: ExportProgressSnapshot;
  exportSettings: ExportSettingsState;
  exportError: StructuredAppError | null;
  queuePaused: boolean;
  managerOpen: boolean;

  setManagerOpen: (open: boolean) => void;
  setQueuePaused: (paused: boolean) => void;
  setExportSettings: (patch: Partial<ExportSettingsState>) => void;
  setLastExportDirectory: (dir: string) => void;
  clearExportError: () => void;

  enqueueExportJob: (params: {
    id?: string;
    operation: ExportOperationKind;
    sourceNames: string[];
    sourcePaths: string[];
    outputFileName: string;
    outputDirectory: string;
    outputPath: string;
    estimatedSizeBytes?: number;
    options?: Partial<ExportOutputOptions>;
    executor?: ExportJobExecutor;
    autoStart?: boolean;
  }) => ExportJobRecord;

  updateJobState: (
    jobId: string,
    patch: Partial<ExportJobRecord>
  ) => void;
  moveJobInQueue: (jobId: string, direction: 'up' | 'down') => void;
  cancelExportJob: (jobId: string) => void;
  cancelAllPendingJobs: () => void;
  retryFailedJob: (jobId: string) => void;
  removeExportJob: (jobId: string) => void;
  clearCompletedJobs: () => void;
  processQueue: () => Promise<void>;
}

function createJobId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `exp-${crypto.randomUUID()}`;
  }
  return `exp-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function syncDerivedSlices(queue: ExportJobRecord[]) {
  const completedExports = queue.filter((j) => j.status === 'completed');
  const failedExports = queue.filter((j) => j.status === 'failed');
  const activeJobs = queue.filter(
    (j) =>
      j.status === 'validating' ||
      j.status === 'processing' ||
      j.status === 'verifying'
  );
  const pendingJobs = queue.filter((j) => j.status === 'pending');
  const primaryActive = activeJobs[0] ?? null;

  const exportProgress: ExportProgressSnapshot = {
    activeJobId: primaryActive?.id ?? null,
    operationLabel: primaryActive?.operationLabel ?? 'Idle',
    currentFileName: primaryActive?.outputFileName ?? '',
    stage: primaryActive?.stage ?? 'idle',
    percent: primaryActive
      ? primaryActive.indeterminate
        ? null
        : primaryActive.progressPercent
      : null,
    indeterminate: primaryActive?.indeterminate ?? false,
    startedAt: primaryActive?.startedAt ?? null,
    queuePosition: primaryActive
      ? queue.findIndex((j) => j.id === primaryActive.id) + 1
      : 0,
    completedCount: completedExports.length,
    remainingCount: activeJobs.length + pendingJobs.length,
  };

  return {
    activeExportIds: activeJobs.map((j) => j.id),
    completedExports,
    failedExports,
    exportProgress,
  };
}

export const useExportStore = create<ExportStoreState>()(
  persist(
    (set, get) => ({
      exportQueue: [],
      activeExportIds: [],
      completedExports: [],
      failedExports: [],
      exportProgress: {
        activeJobId: null,
        operationLabel: 'Idle',
        currentFileName: '',
        stage: 'idle',
        percent: null,
        indeterminate: false,
        startedAt: null,
        queuePosition: 0,
        completedCount: 0,
        remainingCount: 0,
      },
      exportSettings: {
        lastExportDirectory: '~/Documents/PDFusion Exports',
        defaultOptions: DEFAULT_EXPORT_OPTIONS,
        maxConcurrency: 1,
        pauseBetweenJobs: false,
      },
      exportError: null,
      queuePaused: false,
      managerOpen: false,

      setManagerOpen: (managerOpen) => set({ managerOpen }),
      setQueuePaused: (queuePaused) => {
        set({ queuePaused });
        if (!queuePaused) {
          void get().processQueue();
        }
      },
      setExportSettings: (patch) =>
        set((state) => ({
          exportSettings: {
            ...state.exportSettings,
            ...patch,
            defaultOptions: patch.defaultOptions
              ? {
                  ...state.exportSettings.defaultOptions,
                  ...patch.defaultOptions,
                }
              : state.exportSettings.defaultOptions,
          },
        })),
      setLastExportDirectory: (dir) =>
        set((state) => ({
          exportSettings: {
            ...state.exportSettings,
            lastExportDirectory: dir,
          },
        })),
      clearExportError: () => set({ exportError: null }),

      enqueueExportJob: ({
        id,
        operation,
        sourceNames,
        sourcePaths,
        outputFileName,
        outputDirectory,
        outputPath,
        estimatedSizeBytes,
        options,
        executor,
        autoStart = true,
      }) => {
        const jobId = id ?? createJobId();
        const existingPendingNames = get()
          .exportQueue.filter(
            (j) =>
              j.status === 'pending' ||
              j.status === 'processing' ||
              j.status === 'validating'
          )
          .map((j) => j.outputFileName);
        const safeName = resolveUniqueOutputFilename(
          outputFileName,
          existingPendingNames
        );

        const job: ExportJobRecord = {
          id: jobId,
          operation,
          operationLabel: formatExportOperationLabel(operation),
          sourceNames,
          sourcePaths,
          outputFileName: safeName,
          outputDirectory,
          outputPath,
          format: 'PDF',
          estimatedSizeBytes,
          options: {
            ...get().exportSettings.defaultOptions,
            ...options,
          },
          status: 'pending',
          progressPercent: 0,
          indeterminate: true,
          stage: 'queued',
          progressMessage: 'Queued for export',
          createdAt: new Date().toISOString(),
          startedAt: null,
          completedAt: null,
          error: null,
          outputInfo: null,
        };

        if (executor) {
          registerExportExecutor(jobId, executor);
        }

        set((state) => {
          const nextQueue = [...state.exportQueue, job];
          return {
            exportQueue: nextQueue,
            exportError: null,
            exportSettings: outputDirectory
              ? {
                  ...state.exportSettings,
                  lastExportDirectory: outputDirectory,
                }
              : state.exportSettings,
            ...syncDerivedSlices(nextQueue),
          };
        });

        if (autoStart && !get().queuePaused) {
          void get().processQueue();
        }
        return job;
      },

      updateJobState: (jobId, patch) => {
        set((state) => {
          const nextQueue = state.exportQueue.map((job) =>
            job.id === jobId ? { ...job, ...patch } : job
          );
          return {
            exportQueue: nextQueue,
            ...syncDerivedSlices(nextQueue),
          };
        });
      },

      moveJobInQueue: (jobId, direction) => {
        set((state) => {
          const idx = state.exportQueue.findIndex((j) => j.id === jobId);
          if (idx < 0) return state;
          const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
          if (targetIdx < 0 || targetIdx >= state.exportQueue.length) {
            return state;
          }
          const nextQueue = [...state.exportQueue];
          const [moved] = nextQueue.splice(idx, 1);
          nextQueue.splice(targetIdx, 0, moved);
          return {
            exportQueue: nextQueue,
            ...syncDerivedSlices(nextQueue),
          };
        });
      },

      cancelExportJob: (jobId) => {
        const controller = abortControllers.get(jobId);
        if (controller) {
          controller.abort();
        }
        const current = get().exportQueue.find((j) => j.id === jobId);
        if (!current) return;
        if (current.status === 'completed') return;

        get().updateJobState(jobId, {
          status: 'cancelled',
          stage: 'cancelled',
          progressMessage: 'Cancelled by user',
          completedAt: new Date().toISOString(),
        });
      },

      cancelAllPendingJobs: () => {
        for (const job of get().exportQueue) {
          if (
            job.status === 'pending' ||
            job.status === 'validating' ||
            job.status === 'processing'
          ) {
            get().cancelExportJob(job.id);
          }
        }
      },

      retryFailedJob: (jobId) => {
        const job = get().exportQueue.find((j) => j.id === jobId);
        if (!job || (job.status !== 'failed' && job.status !== 'cancelled')) {
          return;
        }
        get().updateJobState(jobId, {
          status: 'pending',
          progressPercent: 0,
          indeterminate: true,
          stage: 'queued',
          progressMessage: 'Re-queued for retry',
          startedAt: null,
          completedAt: null,
          error: null,
          outputInfo: null,
        });
        if (!get().queuePaused) {
          void get().processQueue();
        }
      },

      removeExportJob: (jobId) => {
        const controller = abortControllers.get(jobId);
        if (controller) {
          controller.abort();
        }
        unregisterExportExecutor(jobId);
        set((state) => {
          const nextQueue = state.exportQueue.filter((j) => j.id !== jobId);
          return {
            exportQueue: nextQueue,
            ...syncDerivedSlices(nextQueue),
          };
        });
      },

      clearCompletedJobs: () => {
        set((state) => {
          const nextQueue = state.exportQueue.filter((j) => {
            const done =
              j.status === 'completed' || j.status === 'cancelled';
            if (done) unregisterExportExecutor(j.id);
            return !done;
          });
          return {
            exportQueue: nextQueue,
            ...syncDerivedSlices(nextQueue),
          };
        });
      },

      processQueue: async () => {
        if (get().queuePaused) return;
        const { maxConcurrency } = get().exportSettings;
        const activeCount = get().activeExportIds.length;
        if (activeCount >= maxConcurrency) return;

        const nextPending = get().exportQueue.find(
          (j) => j.status === 'pending'
        );
        if (!nextPending) return;

        const executor = executorRegistry.get(nextPending.id);
        if (!executor) {
          get().updateJobState(nextPending.id, {
            status: 'failed',
            stage: 'failed',
            progressMessage: 'No executable job handler attached after restart.',
            completedAt: new Date().toISOString(),
            error: {
              category: 'UnsupportedFeature',
              userMessage:
                'Job configuration cannot resume automatically across restarts. Re-run from the source tool.',
              technicalDetail: `Missing executor handler for job ${nextPending.id}`,
              recoverable: true,
              timestamp: new Date().toISOString(),
            },
          });
          void get().processQueue();
          return;
        }

        const controller = new AbortController();
        abortControllers.set(nextPending.id, controller);

        get().updateJobState(nextPending.id, {
          status: 'validating',
          startedAt: new Date().toISOString(),
          stage: 'validating',
          progressPercent: 0,
          indeterminate: true,
          progressMessage: 'Validating inputs and destination...',
          error: null,
        });

        try {
          const outputInfo = await executor(nextPending, {
            signal: controller.signal,
            reportProgress: ({ stage, percent, indeterminate, message }) => {
              if (controller.signal.aborted) return;
              const mappedStatus =
                stage === 'validating'
                  ? 'validating'
                  : stage === 'verifying'
                    ? 'verifying'
                    : 'processing';
              get().updateJobState(nextPending.id, {
                status: mappedStatus,
                stage: stage ?? 'processing',
                indeterminate:
                  typeof indeterminate === 'boolean'
                    ? indeterminate
                    : percent === null || percent === undefined,
                progressPercent:
                  typeof percent === 'number'
                    ? Math.max(0, Math.min(100, percent))
                    : get().exportQueue.find((j) => j.id === nextPending.id)
                        ?.progressPercent ?? 0,
                progressMessage: message ?? 'Processing PDF...',
              });
            },
          });

          if (controller.signal.aborted) {
            return;
          }

          if (!outputInfo.verified) {
            throw new Error(
              'Mandatory output PDF validation failed. Export was not marked complete.'
            );
          }

          get().updateJobState(nextPending.id, {
            status: 'completed',
            stage: 'completed',
            indeterminate: false,
            progressPercent: 100,
            progressMessage: 'Completed and verified',
            completedAt: new Date().toISOString(),
            outputInfo,
          });
        } catch (err) {
          if (controller.signal.aborted) {
            get().updateJobState(nextPending.id, {
              status: 'cancelled',
              stage: 'cancelled',
              progressMessage: 'Cancelled by user',
              completedAt: new Date().toISOString(),
            });
          } else {
            const msg =
              err instanceof Error ? err.message : 'PDF export failed.';
            const appErr: StructuredAppError = {
              category: msg.toLowerCase().includes('validation')
                ? 'ValidationFailed'
                : 'ProcessingFailed',
              userMessage: msg,
              technicalDetail: msg,
              recoverable: true,
              timestamp: new Date().toISOString(),
            };
            set({ exportError: appErr });
            get().updateJobState(nextPending.id, {
              status: 'failed',
              stage: 'failed',
              indeterminate: false,
              progressMessage: appErr.userMessage,
              completedAt: new Date().toISOString(),
              error: appErr,
            });
          }
        } finally {
          abortControllers.delete(nextPending.id);
        }

        if (get().exportSettings.pauseBetweenJobs) {
          set({ queuePaused: true });
          return;
        }
        void get().processQueue();
      },
    }),
    {
      name: 'pdfusion-export-store-v1',
      partialize: (state) => ({
        exportSettings: state.exportSettings,
        // Persist summary history of completed/failed queue entries cleanly (no binary PDFs or passwords)
        exportQueue: state.exportQueue
          .filter(
            (j) =>
              j.status === 'completed' ||
              j.status === 'failed' ||
              j.status === 'cancelled'
          )
          .slice(-40),
      }),
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<ExportStoreState>;
        const queue = Array.isArray(p.exportQueue) ? p.exportQueue : [];
        return {
          ...current,
          exportSettings: p.exportSettings ?? current.exportSettings,
          exportQueue: queue,
          ...syncDerivedSlices(queue),
        };
      },
    }
  )
);
