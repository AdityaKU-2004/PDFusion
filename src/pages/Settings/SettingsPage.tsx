import React from 'react';
import {
  Check,
  FolderOpen,
  Moon,
  RotateCcw,
  Sun,
  Trash2,
} from 'lucide-react';
import { PdfusionLogo } from '@/src/components/common/PdfusionLogo';
import { Button } from '@/src/components/ui/Button';
import { Switch } from '@/src/components/ui/Switch';
import {
  usePreferencesStore,
  useThemeStore,
  useUIStore,
} from '@/src/stores';
import type { CompressionPreset, StartupPage, ThemeMode } from '@/src/types';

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

  const showToast = useUIStore((s) => s.showToast);

  const handleSelectTheme = (mode: ThemeMode) => {
    setTheme(mode);
    showToast(
      `Switched to ${mode === 'dark' ? 'Dark Mode' : 'Light Mode'}.`,
      'success'
    );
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
            Preferences are saved locally and structured for Tauri desktop persistence.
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
          {/* Dark Mode Preview Card */}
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
            {/* Visual Theme Preview */}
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

          {/* Light Mode Preview Card */}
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
            {/* Visual Theme Preview */}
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
          {/* Startup Page */}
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

          {/* Default Export Directory */}
          <div className="flex flex-col justify-between gap-3 py-4 sm:flex-row sm:items-center">
            <div className="min-w-0">
              <label
                htmlFor="export-directory-input"
                className="text-sm font-medium text-[var(--text-primary)]"
              >
                Default export directory
              </label>
              <p className="text-xs text-[var(--text-secondary)]">
                Placeholder path; native folder picker connects via Tauri dialog plugin in Phase 2.
              </p>
            </div>
            <div className="flex w-full items-center gap-2 sm:w-auto">
              <input
                id="export-directory-input"
                type="text"
                value={defaultExportDirectory}
                onChange={(e) => setDefaultExportDirectory(e.target.value)}
                className="h-9 w-full min-w-0 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 font-mono-tabular text-xs text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none sm:w-64"
              />
              <Button
                variant="secondary"
                size="sm"
                leftIcon={<FolderOpen className="h-3.5 w-3.5" />}
                onClick={() =>
                  showToast(
                    'Native folder selection will be enabled with Tauri filesystem integration in Phase 2.',
                    'info'
                  )
                }
              >
                Browse
              </Button>
            </div>
          </div>

          {/* Remember Last Opened Page */}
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

          {/* Confirm Before Deleting */}
          <div className="flex items-center justify-between gap-4 pt-4">
            <div>
              <label
                htmlFor="confirm-delete-switch"
                className="text-sm font-medium text-[var(--text-primary)]"
              >
                Confirm before deleting documents
              </label>
              <p className="text-xs text-[var(--text-secondary)]">
                Ask for confirmation before removing items from recent documents or queues.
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
            Local Rust worker defaults and temporary cache settings for upcoming PDF operations.
          </p>
        </div>

        <div className="divide-y divide-[var(--border-subtle)]">
          {/* Background Processing */}
          <div className="flex items-center justify-between gap-4 py-3.5">
            <div>
              <label
                htmlFor="background-proc-switch"
                className="text-sm font-medium text-[var(--text-primary)]"
              >
                Background processing
              </label>
              <p className="text-xs text-[var(--text-secondary)]">
                Run multi-document PDF tasks on background worker threads to keep the UI responsive.
              </p>
            </div>
            <Switch
              id="background-proc-switch"
              label="Background processing"
              checked={backgroundProcessing}
              onChange={setBackgroundProcessing}
            />
          </div>

          {/* Default Compression Preset */}
          <div className="flex flex-col justify-between gap-3 py-4 sm:flex-row sm:items-center">
            <div>
              <label
                htmlFor="compression-preset-select"
                className="text-sm font-medium text-[var(--text-primary)]"
              >
                Default compression preset
              </label>
              <p className="text-xs text-[var(--text-secondary)]">
                Placeholder preset applied when opening the Compress PDF tool.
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

          {/* Temporary Files Management */}
          <div className="flex flex-col justify-between gap-4 pt-4 sm:flex-row sm:items-center">
            <div>
              <div className="flex items-center gap-2">
                <span className="text-sm font-medium text-[var(--text-primary)]">
                  Temporary files management
                </span>
              </div>
              <p className="text-xs text-[var(--text-secondary)]">
                Automatically purge intermediate page thumbnails and scratch files after{' '}
                <span className="font-mono-tabular font-medium">
                  {tempRetentionHours}h
                </span>
                .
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
              <Button
                variant="secondary"
                size="sm"
                leftIcon={<Trash2 className="h-3.5 w-3.5" />}
                onClick={() =>
                  showToast(
                    'Temporary cache placeholder cleared (0 bytes in Phase 1).',
                    'info'
                  )
                }
              >
                Clear Cache
              </Button>
            </div>
          </div>
        </div>
      </section>

      {/* 4. About */}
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
                PDFusion is an all-in-one desktop PDF toolkit designed to merge, split, organize, compress, redact, and manage PDF documents locally.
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
