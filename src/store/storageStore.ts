import { create } from 'zustand';
import { invoke } from '@tauri-apps/api/core';
import {
  clearAllWorkspaceThumbnails,
  getWorkspaceThumbnailCacheStats,
} from '@/src/services/pdf/workspaceThumbnailCache';
import { isTauriRuntime } from '@/src/services/tauriBridge';
import type {
  StorageInformation,
  StructuredAppError,
  TemporaryFileEntry,
} from '@/src/types';
import { parseStructuredAppError } from '@/src/utils/errorMessages';

export interface CleanupOutcomeSummary {
  action: 'thumbnails' | 'temp-files' | 'history';
  removedCount: number;
  freedBytes: number;
  message: string;
  completedAt: string;
}

interface StorageStoreState {
  storageInfo: StorageInformation | null;
  tempFiles: TemporaryFileEntry[];
  loading: boolean;
  cleanupInProgress: boolean;
  lastCleanupResult: CleanupOutcomeSummary | null;
  error: StructuredAppError | null;

  refreshStorageInfo: (exportDirectory?: string) => Promise<void>;
  clearThumbnailCacheAction: () => Promise<CleanupOutcomeSummary>;
  cleanTemporaryFilesAction: (maxAgeHours?: number) => Promise<CleanupOutcomeSummary>;
}

export const useStorageStore = create<StorageStoreState>((set, get) => ({
  storageInfo: null,
  tempFiles: [],
  loading: false,
  cleanupInProgress: false,
  lastCleanupResult: null,
  error: null,

  refreshStorageInfo: async (exportDirectory = '~/Documents/PDFusion Exports') => {
    set({ loading: true, error: null });
    const thumbStats = getWorkspaceThumbnailCacheStats();

    if (!isTauriRuntime()) {
      set({
        loading: false,
        tempFiles: [],
        storageInfo: {
          tempDirPath: 'Browser session memory',
          tempFileCount: 0,
          tempStorageBytes: 0,
          historyDbPath: 'localStorage (pdfusion-documents-v2)',
          historyDbBytes: 0,
          completedExportsTracked: 0,
          thumbnailCacheCount: thumbStats.entryCount,
          thumbnailCacheEstimatedBytes: thumbStats.estimatedBytes,
          availableDiskBytes: null,
          exportDirectory,
        },
      });
      return;
    }

    try {
      const [info, tempFiles] = await Promise.all([
        invoke<StorageInformation>('get_storage_information', {
          thumbnailCacheCount: thumbStats.entryCount,
          thumbnailCacheEstimatedBytes: thumbStats.estimatedBytes,
          exportDirectory,
        }),
        invoke<TemporaryFileEntry[]>('get_temporary_file_information'),
      ]);
      set({
        storageInfo: info,
        tempFiles,
        loading: false,
      });
    } catch (err) {
      set({
        loading: false,
        error: parseStructuredAppError(
          err,
          'Unable to inspect local storage metrics.'
        ),
      });
    }
  },

  clearThumbnailCacheAction: async () => {
    set({ cleanupInProgress: true, error: null });
    const before = getWorkspaceThumbnailCacheStats();
    clearAllWorkspaceThumbnails();

    if (isTauriRuntime()) {
      try {
        await invoke('clear_thumbnail_cache');
      } catch {
        // Non-fatal if browser thumbnail memory already released
      }
    }

    const summary: CleanupOutcomeSummary = {
      action: 'thumbnails',
      removedCount: before.entryCount,
      freedBytes: before.estimatedBytes,
      message: `Cleared ${before.entryCount} cached PDF page thumbnails.`,
      completedAt: new Date().toISOString(),
    };

    set({ cleanupInProgress: false, lastCleanupResult: summary });
    await get().refreshStorageInfo(get().storageInfo?.exportDirectory);
    return summary;
  },

  cleanTemporaryFilesAction: async (maxAgeHours = 0) => {
    set({ cleanupInProgress: true, error: null });
    if (!isTauriRuntime()) {
      const summary: CleanupOutcomeSummary = {
        action: 'temp-files',
        removedCount: 0,
        freedBytes: 0,
        message:
          'Application temp directory cleanup runs in the Tauri desktop runtime.',
        completedAt: new Date().toISOString(),
      };
      set({ cleanupInProgress: false, lastCleanupResult: summary });
      return summary;
    }

    try {
      const result = await invoke<{
        removedCount: number;
        freedBytes: number;
      }>('cleanup_temporary_files', { maxAgeHours });
      const summary: CleanupOutcomeSummary = {
        action: 'temp-files',
        removedCount: result.removedCount,
        freedBytes: result.freedBytes,
        message: `Removed ${result.removedCount} application temporary files.`,
        completedAt: new Date().toISOString(),
      };
      set({ cleanupInProgress: false, lastCleanupResult: summary });
      await get().refreshStorageInfo(get().storageInfo?.exportDirectory);
      return summary;
    } catch (err) {
      set({
        cleanupInProgress: false,
        error: parseStructuredAppError(
          err,
          'Failed to clean application temporary directory.'
        ),
      });
      throw err;
    }
  },
}));
