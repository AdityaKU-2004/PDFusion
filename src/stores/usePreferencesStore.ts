import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { AppPreferences, CompressionPreset, StartupPage } from '@/src/types';

interface PreferencesState extends AppPreferences {
  setStartupPage: (startupPage: StartupPage) => void;
  setDefaultExportDirectory: (dir: string) => void;
  setRememberLastOpenedPage: (remember: boolean) => void;
  setConfirmBeforeDeleting: (confirm: boolean) => void;
  setBackgroundProcessing: (enabled: boolean) => void;
  setAutoCleanTempFiles: (enabled: boolean) => void;
  setTempRetentionHours: (hours: number) => void;
  setDefaultCompressionPreset: (preset: CompressionPreset) => void;
  resetPreferences: () => void;
}

const DEFAULT_PREFERENCES: AppPreferences = {
  startupPage: 'dashboard',
  defaultExportDirectory: '~/Documents/PDFusion Exports',
  rememberLastOpenedPage: true,
  confirmBeforeDeleting: true,
  backgroundProcessing: true,
  autoCleanTempFiles: true,
  tempRetentionHours: 24,
  defaultCompressionPreset: 'balanced',
};

export const usePreferencesStore = create<PreferencesState>()(
  persist(
    (set) => ({
      ...DEFAULT_PREFERENCES,
      setStartupPage: (startupPage) => set({ startupPage }),
      setDefaultExportDirectory: (defaultExportDirectory) =>
        set({ defaultExportDirectory }),
      setRememberLastOpenedPage: (rememberLastOpenedPage) =>
        set({ rememberLastOpenedPage }),
      setConfirmBeforeDeleting: (confirmBeforeDeleting) =>
        set({ confirmBeforeDeleting }),
      setBackgroundProcessing: (backgroundProcessing) =>
        set({ backgroundProcessing }),
      setAutoCleanTempFiles: (autoCleanTempFiles) => set({ autoCleanTempFiles }),
      setTempRetentionHours: (tempRetentionHours) => set({ tempRetentionHours }),
      setDefaultCompressionPreset: (defaultCompressionPreset) =>
        set({ defaultCompressionPreset }),
      resetPreferences: () => set({ ...DEFAULT_PREFERENCES }),
    }),
    {
      name: 'pdfusion-preferences',
    }
  )
);
