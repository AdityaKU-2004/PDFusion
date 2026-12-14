import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Database,
  FileDown,
  FolderOpen,
  FolderSearch,
  HardDrive,
  Moon,
  RefreshCw,
  RotateCcw,
  Sun,
  Trash2,
} from 'lucide-react';
import { PdfusionLogo } from '@/src/components/common/PdfusionLogo';
import { Button } from '@/src/components/ui/Button';
import { Switch } from '@/src/components/ui/Switch';
import {
  generateDiagnosticReportBackend,
  pickDiagnosticSavePath,
  pickDirectoryNative,
} from '@/src/services/pdf/exportManagerService';
import { revealFileInFolder } from '@/src/services/pdf/mergeService';
import { isTauriRuntime } from '@/src/services/tauriBridge';
import {
  useDocumentsStore,
  useExportStore,
  useHistoryStore,
  useNotificationStore,
  usePreferencesStore,
  useStorageStore,
  useThemeStore,
  useUIStore,
} from '@/src/stores';
import type { CompressionPreset, StartupPage, ThemeMode } from '@/src/types';
import { formatFileSize } from '@/src/utils/format';

export const SettingsPage: React.FC = () => {
  const theme = useThemeStore((s) => s.theme);
  const setTheme = useThemeStore((s) => s.setTheme);

  const startupPage = usePreferencesStore((s) => s.startupPage);
  const defaultExportDirectory = usePreferencesStore(
    (s) => s.defaultExportDirectory
  );
  const rememberLastOpenedPage = usePreferencesStore(
    (s) => s.rememberLastOpenedPage
  );
  const confirmBeforeDeleting = usePreferencesStore(
    (s) => s.confirmBeforeDeleting
  );
  const backgroundProcessing = usePreferencesStore(
    (s) => s.backgroundProcessing
  );
  const autoCleanTempFiles = usePreferencesStore((s) => s.autoCleanTempFiles);
  const tempRetentionHours = usePreferencesStore((s) => s.tempRetentionHours);
  const defaultCompressionPreset = usePreferencesStore(
    (s) => s.defaultCompressionPreset
  );

  const setStartupPage = usePreferencesStore((s) => s.setStartupPage);
  const setDefaultExportDirectory = usePreferencesStore(
    (s) => s.setDefaultExportDirectory
  );
  const setRememberLastOpenedPage = usePreferencesStore(
    (s) => s.setRememberLastOpenedPage
  );
  const setConfirmBeforeDeleting = usePreferencesStore(
    (s) => s.setConfirmBeforeDeleting
  );
  const setBackgroundProcessing = usePreferencesStore(
    (s) => s.setBackgroundProcessing
  );
  const setAutoCleanTempFiles = usePreferencesStore(
    (s) => s.setAutoCleanTempFiles
  );
  const setTempRetentionHours = usePreferencesStore(
    (s) => s.setTempRetentionHours
  );
  const setDefaultCompressionPreset = usePreferencesStore(
    (s) => s.setDefaultCompressionPreset
  );
  const resetPreferences = usePreferencesStore((s) => s.resetPreferences);

  const setLastExportDirectory = useExportStore(
    (s) => s.setLastExportDirectory
  );
  const storageInfo = useStorageStore((s) => s.storageInfo);
  const tempFiles = useStorageStore((s) => s.tempFiles);
  const storageLoading = useStorageStore((s) => s.loading);
  const cleanupInProgress = useStorageStore((s) => s.cleanupInProgress);
  const lastCleanupResult = useStorageStore((s) => s.lastCleanupResult);
  const refreshStorageInfo = useStorageStore((s) => s.refreshStorageInfo);
  const clearThumbnailCacheAction = useStorageStore(
    (s) => s.clearThumbnailCacheAction
  );
  const cleanTemporaryFilesAction = useStorageStore(
    (s) => s.cleanTemporaryFilesAction
  );

  const clearAllHistory = useHistoryStore((s) => s.clearAllHistory);
  const clearLegacyHistory = useDocumentsStore((s) => s.clearHistory);
  const notifications = useNotificationStore((s) => s.notifications);
  const showToast = useUIStore((s) => s.showToast);

  const [confirmClearHistory, setConfirmClearHistory] = useState(false);
  const [diagExporting, setDiagExporting] = useState(false);

  useEffect(() => {
    void refreshStorageInfo(defaultExportDirectory);
  }, [defaultExportDirectory, refreshStorageInfo]);

  const handleSelectTheme = (mode: ThemeMode) => {
    setTheme(mode);
    showToast(
      `Switched to ${mode === 'dark' ? 'Dark Mode' : 'Light Mode'}.`,
      'success'
    );
  };

  const handleBrowseExportDirectory = async () => {
    const picked = await pickDirectoryNative(
      'Select Default PDFusion Export Directory',
      defaultExportDirectory
    );
    if (picked) {
      setDefaultExportDirectory(picked);
      setLastExportDirectory(picked);
      showToast('Updated default export directory.', 'success');
      void refreshStorageInfo(picked);
      return;
    }
    if (!isTauriRuntime()) {
      showToast(
        'Native directory picker runs inside the Tauri desktop app.',
        'info'
      );
    }
  };

  const handleCleanTemp = async (hours: number) => {
    try {
      const outcome = await cleanTemporaryFilesAction(hours);
      showToast(outcome.message, 'success');
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Temporary file cleanup failed.',
        'info'
      );
    }
  };

  const handleClearThumbnails = async () => {
    const outcome = await clearThumbnailCacheAction();
    showToast(outcome.message, 'success');
  };

  const handleConfirmClearHistory = async () => {
    await clearAllHistory();
    clearLegacyHistory();
    setConfirmClearHistory(false);
    await refreshStorageInfo(defaultExportDirectory);
    showToast('Operation history cleared cleanly.', 'success');
  };

  const handleOpenExportDirectory = async () => {
    try {
      await revealFileInFolder(defaultExportDirectory);
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Export directory unavailable.',
        'info'
      );
    }
  };

  const handleExportDiagnostics = async () => {
    if (!isTauriRuntime()) {
      showToast(
        'Diagnostic report export writes to disk inside the Tauri desktop app.',
        'info'
      );
      return;
    }
    const target = await pickDiagnosticSavePath(defaultExportDirectory);
    if (!target) return;

    setDiagExporting(true);
    try {
      const recentErrors = notifications
        .filter((n) => n.tone === 'error' || n.tone === 'warning')
        .slice(0, 25)
        .map((n) => `[${n.createdAt}] ${n.title}: ${n.message}`);
      const res = await generateDiagnosticReportBackend(target, recentErrors);
      showToast(
        `Saved sanitized diagnostic report (${formatFileSize(res.sizeBytes)}).`,
        'success'
      );
    } catch (err) {
      showToast(
        err instanceof Error
          ? err.message
          : 'Failed to export diagnostic report.',
        'info'
      );
    } finally {
      setDiagExporting(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-8 pb-8">
      {/* Top summary bar */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-[var(--text-primary)]">
            Application Settings
          </h2>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Preferences, export directories, storage management, and diagnostics are stored locally.
          </p>
        </div>

        <Button
          variant="secondary"
          size="sm"
          leftIcon={<RotateCcw className="h-3.5 w-3.5" />}
          onClick={() => {
            resetPreferences();
            showToast('Preferences restored to default values.', 'info');
          }}
        >
          Reset Defaults
        </Button>
      </div>

      {/* 1. Appearance */}
      <section className="surface-card p-6 space-y-5">
        <div className="border-b border-[var(--border-subtle)] pb-4">
          <h3 className="text-base font-semibold text-[var(--text-primary)]">
            Appearance
          </h3>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Choose between PDFusion Dark Mode and Light Mode. Your selection persists automatically.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => handleSelectTheme('dark')}
            aria-pressed={theme === 'dark'}
            className={`group flex flex-col rounded-[var(--radius-lg)] border p-4 text-left transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] ${
              theme === 'dark'
                ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)]/40 hover:border-[var(--border-strong)]'
            }`}
          >
            <div className="w-full overflow-hidden rounded-[var(--radius-md)] border border-white/10 bg-[#090B10] p-3">
              <div className="flex gap-2.5">
                <div className="w-10 space-y-1.5 rounded bg-[#0C1018] p-1.5">
                  <div className="h-1.5 w-5 rounded-full bg-[#2677FF]" />
                  <div className="h-1 w-full rounded-full bg-white/15" />
                  <div className="h-1 w-4/5 rounded-full bg-white/10" />
                </div>
                <div className="flex-1 space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="h-2 w-14 rounded-full bg-white/80" />
                    <div className="h-2.5 w-6 rounded bg-[#2677FF]" />
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <div className="h-8 rounded border border-white/10 bg-[#151B27]" />
                    <div className="h-8 rounded border border-white/10 bg-[#1B2332]" />
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-3.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Moon className="h-4 w-4 text-[var(--accent-primary)]" />
                <span className="text-sm font-semibold text-[var(--text-primary)]">
                  Dark Mode
                </span>
              </div>
              {theme === 'dark' ? (
                <span className="inline-flex items-center gap-1 text-xs font-medium text-[var(--accent-primary)]">
                  <Check className="h-3.5 w-3.5" />
                  <span>Active</span>
                </span>
              ) : null}
            </div>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              Deep black canvas with crisp white type and electric blue accents.
            </p>
          </button>

          <button
            type="button"
            onClick={() => handleSelectTheme('light')}
            aria-pressed={theme === 'light'}
            className={`group flex flex-col rounded-[var(--radius-lg)] border p-4 text-left transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] ${
              theme === 'light'
                ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)]/40 hover:border-[var(--border-strong)]'
            }`}
          >
            <div className="w-full overflow-hidden rounded-[var(--radius-md)] border border-[#E2E8F0] bg-[#F5F8FC] p-3">
              <div className="flex gap-2.5">
                <div className="w-10 space-y-1.5 rounded border border-[#E2E8F0] bg-white p-1.5">
                  <div className="h-1.5 w-5 rounded-full bg-[#2563EB]" />
                  <div className="h-1 w-full rounded-full bg-[#CBD5E1]" />
                  <div className="h-1 w-4/5 rounded-full bg-[#E2E8F0]" />
                </div>
                <div className="flex-1 space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="h-2 w-14 rounded-full bg-[#172033]" />
                    <div className="h-2.5 w-6 rounded bg-[#16A36A]" />
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <div className="h-8 rounded border border-[#E2E8F0] bg-white" />
                    <div className="h-8 rounded border border-[#E2E8F0] bg-[#DDF7E9]" />
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-3.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sun className="h-4 w-4 text-[var(--accent-primary)]" />
                <span className="text-sm font-semibold text-[var(--text-primary)]">
                  Light Mode
                </span>
              </div>
              {theme === 'light' ? (
                <span className="inline-flex items-center gap-1 text-xs font-medium text-[var(--accent-primary)]">
                  <Check className="h-3.5 w-3.5" />
                  <span>Active</span>
                </span>
              ) : null}
            </div>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              Clean white surfaces with blue primary controls and green status accents.
            </p>
          </button>
        </div>
      </section>

      {/* 2. General */}
      <section className="surface-card p-6 space-y-5">
        <div className="border-b border-[var(--border-subtle)] pb-4">
          <h3 className="text-base font-semibold text-[var(--text-primary)]">
            General
          </h3>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Startup behavior, export directory defaults, and confirmation prompts.
          </p>
        </div>

        <div className="divide-y divide-[var(--border-subtle)]">
          <div className="flex flex-col justify-between gap-3 py-3.5 sm:flex-row sm:items-center">
            <div>
              <label
                htmlFor="startup-page-select"
                className="text-sm font-medium text-[var(--text-primary)]"
              >
                On application startup
              </label>
              <p className="text-xs text-[var(--text-secondary)]">
                Select the initial screen opened when PDFusion launches.
              </p>
            </div>
            <select
              id="startup-page-select"
              value={startupPage}
              onChange={(e) => setStartupPage(e.target.value as StartupPage)}
              className="h-9 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 text-xs font-medium text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
            >
              <option value="dashboard">Open Dashboard</option>
              <option value="last-opened">Resume Last Opened Page</option>
            </select>
          </div>

          <div className="flex flex-col justify-between gap-3 py-4 sm:flex-row sm:items-center">
            <div className="min-w-0">
              <label
                htmlFor="export-directory-input"
                className="text-sm font-medium text-[var(--text-primary)]"
              >
                Default export directory
              </label>
              <p className="text-xs text-[var(--text-secondary)]">
                Used as the default save folder across Merge, Split, Redact, Compress, Metadata, and Workspace tools.
              </p>
            </div>
            <div className="flex w-full items-center gap-2 sm:w-auto">
              <input
                id="export-directory-input"
                type="text"
                value={defaultExportDirectory}
                onChange={(e) => {
                  setDefaultExportDirectory(e.target.value);
                  setLastExportDirectory(e.target.value);
                }}
                className="h-9 w-full min-w-0 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 font-mono-tabular text-xs text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none sm:w-64"
              />
              <Button
                variant="secondary"
                size="sm"
                leftIcon={<FolderOpen className="h-3.5 w-3.5" />}
                onClick={() => void handleBrowseExportDirectory()}
                className="whitespace-nowrap shrink-0"
              >
                Browse
              </Button>
            </div>
          </div>

          <div className="flex items-center justify-between gap-4 py-4">
            <div>
              <label
                htmlFor="remember-page-switch"
                className="text-sm font-medium text-[var(--text-primary)]"
              >
                Remember last opened page
              </label>
              <p className="text-xs text-[var(--text-secondary)]">
                Record your most recent workspace route across sessions.
              </p>
            </div>
            <Switch
              id="remember-page-switch"
              label="Remember last opened page"
              checked={rememberLastOpenedPage}
              onChange={setRememberLastOpenedPage}
            />
          </div>

          <div className="flex items-center justify-between gap-4 pt-4">
            <div>
              <label
                htmlFor="confirm-delete-switch"
                className="text-sm font-medium text-[var(--text-primary)]"
              >
                Confirm before deleting documents
              </label>
              <p className="text-xs text-[var(--text-secondary)]">
                Ask for confirmation before removing items from recent documents, history, or queues.
              </p>
            </div>
            <Switch
              id="confirm-delete-switch"
              label="Confirm before deleting documents"
              checked={confirmBeforeDeleting}
              onChange={setConfirmBeforeDeleting}
            />
          </div>
        </div>
      </section>

      {/* 3. Processing */}
      <section className="surface-card p-6 space-y-5">
        <div className="border-b border-[var(--border-subtle)] pb-4">
          <h3 className="text-base font-semibold text-[var(--text-primary)]">
            Processing
          </h3>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Local Rust worker defaults and automatic temporary file retention policies.
          </p>
        </div>

        <div className="divide-y divide-[var(--border-subtle)]">
          <div className="flex items-center justify-between gap-4 py-3.5">
            <div>
              <label
                htmlFor="background-proc-switch"
                className="text-sm font-medium text-[var(--text-primary)]"
              >
                Background processing
              </label>
              <p className="text-xs text-[var(--text-secondary)]">
                Execute local Rust PDF jobs on background worker threads to keep the UI responsive.
              </p>
            </div>
            <Switch
              id="background-proc-switch"
              label="Background processing"
              checked={backgroundProcessing}
              onChange={setBackgroundProcessing}
            />
          </div>

          <div className="flex flex-col justify-between gap-3 py-4 sm:flex-row sm:items-center">
            <div>
              <label
                htmlFor="compression-preset-select"
                className="text-sm font-medium text-[var(--text-primary)]"
              >
                Default compression preset
              </label>
              <p className="text-xs text-[var(--text-secondary)]">
                Applied when initializing new Ghostscript compression tasks.
              </p>
            </div>
            <select
              id="compression-preset-select"
              value={defaultCompressionPreset}
              onChange={(e) =>
                setDefaultCompressionPreset(e.target.value as CompressionPreset)
              }
              className="h-9 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 text-xs font-medium text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
            >
              <option value="balanced">Balanced (Recommended)</option>
              <option value="maximum">Maximum Size Reduction</option>
              <option value="print-ready">Print-Ready (High DPI)</option>
            </select>
          </div>

          <div className="flex flex-col justify-between gap-4 pt-4 sm:flex-row sm:items-center">
            <div>
              <span className="text-sm font-medium text-[var(--text-primary)]">
                Automatic stale temporary file cleanup
              </span>
              <p className="text-xs text-[var(--text-secondary)]">
                Purge leftover PDFusion intermediate scratch files older than{' '}
                <span className="font-mono-tabular font-medium">
                  {tempRetentionHours}h
                </span>{' '}
                on startup.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <Switch
                id="auto-clean-temp-switch"
                label="Auto-clean temporary files"
                checked={autoCleanTempFiles}
                onChange={setAutoCleanTempFiles}
              />
              <select
                aria-label="Temporary file retention duration"
                disabled={!autoCleanTempFiles}
                value={tempRetentionHours}
                onChange={(e) => setTempRetentionHours(Number(e.target.value))}
                className="h-9 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 font-mono-tabular text-xs text-[var(--text-primary)] disabled:opacity-50"
              >
                <option value={6}>6 hours</option>
                <option value={24}>24 hours</option>
                <option value={72}>72 hours</option>
              </select>
            </div>
          </div>
        </div>
      </section>

      {/* 4. Storage Management & Diagnostics */}
      <section className="surface-card p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border-subtle)] pb-4">
          <div>
            <h3 className="text-base font-semibold text-[var(--text-primary)]">
              Storage Management & Diagnostics
            </h3>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              Inspect application scratch storage, cached PDF thumbnails, and operation history without affecting your source or exported PDF files.
            </p>
          </div>
          <Button
            variant="secondary"
            size="sm"
            leftIcon={<RefreshCw className={`h-3.5 w-3.5 ${storageLoading ? 'animate-spin' : ''}`} />}
            onClick={() => void refreshStorageInfo(defaultExportDirectory)}
            className="whitespace-nowrap shrink-0"
          >
            Refresh Storage Info
          </Button>
        </div>

        {/* Storage Metrics Grid */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/40 p-3.5">
            <p className="text-[11px] font-medium uppercase tracking-wide text-[var(--text-muted)]">
              App Temp Files
            </p>
            <p className="mt-1.5 font-mono-tabular text-base font-semibold text-[var(--text-primary)] tabular-nums">
              {storageInfo ? formatFileSize(storageInfo.tempStorageBytes) : '—'}
            </p>
            <p className="mt-0.5 text-[11px] text-[var(--text-secondary)] tabular-nums">
              {storageInfo?.tempFileCount ?? 0} tracked file(s)
            </p>
          </div>

          <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/40 p-3.5">
            <p className="text-[11px] font-medium uppercase tracking-wide text-[var(--text-muted)]">
              Thumbnail Cache
            </p>
            <p className="mt-1.5 font-mono-tabular text-base font-semibold text-[var(--text-primary)] tabular-nums">
              {storageInfo
                ? formatFileSize(storageInfo.thumbnailCacheEstimatedBytes)
                : '—'}
            </p>
            <p className="mt-0.5 text-[11px] text-[var(--text-secondary)] tabular-nums">
              {storageInfo?.thumbnailCacheCount ?? 0} rendered page(s)
            </p>
          </div>

          <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/40 p-3.5">
            <p className="text-[11px] font-medium uppercase tracking-wide text-[var(--text-muted)]">
              History Database
            </p>
            <p className="mt-1.5 font-mono-tabular text-base font-semibold text-[var(--text-primary)] tabular-nums">
              {storageInfo ? formatFileSize(storageInfo.historyDbBytes) : '—'}
            </p>
            <p className="mt-0.5 text-[11px] text-[var(--text-secondary)] tabular-nums">
              {storageInfo?.completedExportsTracked ?? 0} completed record(s)
            </p>
          </div>

          <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/40 p-3.5">
            <p className="text-[11px] font-medium uppercase tracking-wide text-[var(--text-muted)]">
              Available Disk Space
            </p>
            <p className="mt-1.5 font-mono-tabular text-base font-semibold text-[var(--text-primary)] tabular-nums">
              {storageInfo?.availableDiskBytes !== null &&
              storageInfo?.availableDiskBytes !== undefined
                ? formatFileSize(storageInfo.availableDiskBytes)
                : 'Desktop only'}
            </p>
            <p className="mt-0.5 truncate text-[11px] font-mono-tabular text-[var(--text-secondary)]">
              {storageInfo?.tempDirPath ?? '—'}
            </p>
          </div>
        </div>

        {lastCleanupResult ? (
          <div className="rounded-[var(--radius-md)] border border-[var(--success-fg)]/30 bg-[var(--success-bg)]/40 px-3.5 py-2.5 text-xs text-[var(--text-primary)]">
            {lastCleanupResult.message}
            {lastCleanupResult.freedBytes > 0
              ? ` · Freed ${formatFileSize(lastCleanupResult.freedBytes)}.`
              : ''}
          </div>
        ) : null}

        {tempFiles.length > 0 ? (
          <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/30 p-3 space-y-1.5 text-xs">
            <p className="font-medium text-[var(--text-secondary)]">
              Tracked PDFusion Temporary Files ({tempFiles.length})
            </p>
            <div className="max-h-28 overflow-y-auto space-y-1">
              {tempFiles.slice(0, 8).map((f) => (
                <div
                  key={f.filePath}
                  className="flex items-center justify-between gap-2 font-mono-tabular text-[11px] text-[var(--text-muted)]"
                >
                  <span className="truncate">{f.fileName}</span>
                  <span className="shrink-0">{formatFileSize(f.sizeBytes)}</span>
                </div>
              ))}
            </div>
          </div>
        ) : null}

        {/* Safe Cleanup Controls with Explicit Explanation */}
        <div className="space-y-3 border-t border-[var(--border-subtle)] pt-4">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div>
              <p className="text-xs font-semibold text-[var(--text-primary)]">
                Clear Cached Page Thumbnails
              </p>
              <p className="text-xs text-[var(--text-secondary)]">
                Frees in-memory rendered page thumbnails. Thumbnails re-render automatically when needed; zero PDF files are altered.
              </p>
            </div>
            <Button
              variant="secondary"
              size="sm"
              disabled={cleanupInProgress}
              leftIcon={<HardDrive className="h-3.5 w-3.5" />}
              onClick={() => void handleClearThumbnails()}
              className="whitespace-nowrap shrink-0"
            >
              Clear Thumbnail Cache
            </Button>
          </div>

          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div>
              <p className="text-xs font-semibold text-[var(--text-primary)]">
                Clean PDFusion Temporary Files
              </p>
              <p className="text-xs text-[var(--text-secondary)]">
                Deletes only intermediate scratch files inside{' '}
                <span className="font-mono-tabular">pdfusion_app_tmp</span>. User-selected outputs and system folders are never touched.
              </p>
            </div>
            <Button
              variant="secondary"
              size="sm"
              disabled={cleanupInProgress}
              leftIcon={<Trash2 className="h-3.5 w-3.5" />}
              onClick={() => void handleCleanTemp(0)}
              className="whitespace-nowrap shrink-0"
            >
              Clean Temp Files
            </Button>
          </div>

          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div>
              <p className="text-xs font-semibold text-[var(--text-primary)]">
                Clear Persistent Operation History
              </p>
              <p className="text-xs text-[var(--text-secondary)]">
                Removes operation logs stored in the local history database. Exported PDF files remain untouched on disk.
              </p>
            </div>
            {confirmClearHistory ? (
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1 text-xs font-medium text-[var(--danger-fg)]">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  Confirm clear?
                </span>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setConfirmClearHistory(false)}
                >
                  Cancel
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => void handleConfirmClearHistory()}
                  className="bg-[#DC2626] hover:bg-[#B91C1C]"
                >
                  Delete Logs
                </Button>
              </div>
            ) : (
              <Button
                variant="secondary"
                size="sm"
                leftIcon={<Database className="h-3.5 w-3.5" />}
                onClick={() => setConfirmClearHistory(true)}
                className="whitespace-nowrap shrink-0"
              >
                Clear History
              </Button>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] pt-3">
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<FolderSearch className="h-3.5 w-3.5" />}
              onClick={() => void handleOpenExportDirectory()}
              className="whitespace-nowrap shrink-0"
            >
              Open Export Directory
            </Button>

            <Button
              variant="secondary"
              size="sm"
              disabled={diagExporting}
              leftIcon={<FileDown className="h-3.5 w-3.5" />}
              onClick={() => void handleExportDiagnostics()}
              className="whitespace-nowrap shrink-0"
            >
              {diagExporting ? 'Exporting Report...' : 'Export Sanitized Diagnostic Report'}
            </Button>
          </div>
        </div>
      </section>

      {/* 5. About */}
      <section className="surface-card p-6">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-start gap-4">
            <PdfusionLogo size={48} className="shrink-0" />
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-baseline gap-x-2.5">
                <h3 className="text-base font-semibold text-[var(--text-primary)]">
                  PDFusion
                </h3>
                <span className="font-mono-tabular text-xs text-[var(--text-muted)]">
                  Version 0.1.0
                </span>
              </div>
              <p className="max-w-xl text-sm leading-relaxed text-[var(--text-secondary)]">
                PDFusion is an all-in-one desktop PDF toolkit designed to merge, split, organize, compress, redact, sanitize metadata, and manage PDF documents locally.
              </p>
              <p className="pt-1 text-xs text-[var(--text-muted)]">
                Built with React, TypeScript, Vite, Tailwind CSS, Zustand, Tauri 2, and Rust · © 2026 PDFusion
              </p>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
