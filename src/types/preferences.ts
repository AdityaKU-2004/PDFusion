export type ThemeMode = 'dark' | 'light';

export type CompressionPreset = 'balanced' | 'maximum' | 'print-ready';

export type StartupPage = 'dashboard' | 'last-opened';

export interface AppPreferences {
  startupPage: StartupPage;
  defaultExportDirectory: string;
  rememberLastOpenedPage: boolean;
  confirmBeforeDeleting: boolean;
  backgroundProcessing: boolean;
  autoCleanTempFiles: boolean;
  tempRetentionHours: number;
  defaultCompressionPreset: CompressionPreset;
}
