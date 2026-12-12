import React, { useState } from 'react';
import {
  AlertTriangle,
  BookmarkCheck,
  ChevronDown,
  ChevronUp,
  RotateCcw,
  Save,
  Sliders,
  Trash2,
} from 'lucide-react';
import { Button } from '@/src/components/ui/Button';
import { Switch } from '@/src/components/ui/Switch';
import type {
  CompressionPresetId,
  CompressionSettings,
  CustomCompressionPreset,
  ImageCompressionAlgorithm,
  MonoCompressionAlgorithm,
  PdfCompatibilityLevel,
} from '@/src/types';
import {
  COMPRESSION_PRESETS,
  validateCompressionSettings,
} from '@/src/utils/compressionPresets';

interface CompressionPresetPanelProps {
  selectedPreset: CompressionPresetId;
  settings: CompressionSettings;
  customPresets: CustomCompressionPreset[];
  disabled?: boolean;
  onSelectPreset: (presetId: CompressionPresetId) => void;
  onUpdateSettings: (patch: Partial<CompressionSettings>) => void;
  onRestoreDefaults: () => void;
  onResetSettings: () => void;
  onSaveCustomPreset: (name: string) => void;
  onApplyCustomPreset: (id: string) => void;
  onDeleteCustomPreset: (id: string) => void;
}

export const CompressionPresetPanel: React.FC<CompressionPresetPanelProps> = ({
  selectedPreset,
  settings,
  customPresets,
  disabled = false,
  onSelectPreset,
  onUpdateSettings,
  onRestoreDefaults,
  onResetSettings,
  onSaveCustomPreset,
  onApplyCustomPreset,
  onDeleteCustomPreset,
}) => {
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [savingPreset, setSavingPreset] = useState(false);
  const [customName, setCustomName] = useState('');

  const validation = validateCompressionSettings(settings);
  const activePresetMeta = COMPRESSION_PRESETS.find(
    (p) => p.id === selectedPreset
  );

  const handleSaveSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customName.trim() || !validation.valid) return;
    onSaveCustomPreset(customName.trim());
    setCustomName('');
    setSavingPreset(false);
  };

  return (
    <section className="surface-card surface-glass space-y-4 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">
            Compression Presets
          </h3>
          <p className="text-xs text-[var(--text-secondary)]">
            Choose a calibrated Ghostscript profile or tune image and PDF stream settings below.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setAdvancedOpen((prev) => !prev)}
          className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--accent-primary)] whitespace-nowrap shrink-0"
        >
          <Sliders className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
          <span>Advanced Settings</span>
          {advancedOpen ? (
            <ChevronUp className="h-3.5 w-3.5 text-[var(--text-muted)]" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5 text-[var(--text-muted)]" />
          )}
        </button>
      </div>

      {/* 5 Calibrated Presets */}
      <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-5">
        {COMPRESSION_PRESETS.map((preset) => {
          const isSelected = selectedPreset === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              disabled={disabled}
              onClick={() => onSelectPreset(preset.id)}
              className={`flex flex-col justify-between rounded-[var(--radius-md)] border p-3.5 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${
                isSelected
                  ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-card)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-elevated)]/60'
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[var(--text-primary)]">
                    {preset.name}
                  </span>
                </div>
                <p className="mt-1 text-[11px] font-medium text-[var(--accent-primary)]">
                  {preset.tagline}
                </p>
                <p className="mt-1.5 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                  {preset.description}
                </p>
              </div>
              <div className="mt-2.5 flex items-center gap-1.5 border-t border-[var(--border-subtle)] pt-2 font-mono-tabular text-[10px] text-[var(--text-muted)]">
                {preset.id === 'lossless' ? (
                  <span>No downsampling · Flate streams</span>
                ) : (
                  <>
                    <span>{preset.settings.colorDpi} DPI</span>
                    <span aria-hidden="true">·</span>
                    <span>JPEG {preset.settings.jpegQuality}</span>
                  </>
                )}
              </div>
            </button>
          );
        })}
      </div>

      {activePresetMeta?.warning || selectedPreset === 'maximum' ? (
        <div className="flex items-start gap-2.5 rounded-[var(--radius-md)] border border-[var(--warning-fg)]/35 bg-[var(--warning-fg)]/8 px-3.5 py-2.5 text-xs text-[var(--text-primary)]">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--warning-fg)]" />
          <p className="leading-relaxed text-[var(--text-secondary)]">
            <strong className="font-semibold text-[var(--text-primary)]">
              Visual Quality Notice:
            </strong>{' '}
            Maximum Compression downsamples color/grayscale images to 96 DPI and applies stronger JPEG compression, which can noticeably reduce sharpness on photos and fine graphics.
          </p>
        </div>
      ) : null}

      {/* Saved Custom Presets */}
      {customPresets.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2 border-t border-[var(--border-subtle)] pt-3 text-xs">
          <span className="font-medium text-[var(--text-secondary)]">
            Saved Presets:
          </span>
          {customPresets.map((cp) => (
            <div
              key={cp.id}
              className="inline-flex items-center overflow-hidden rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)]"
            >
              <button
                type="button"
                disabled={disabled}
                onClick={() => onApplyCustomPreset(cp.id)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--accent-soft)] whitespace-nowrap"
              >
                <BookmarkCheck className="h-3 w-3 text-[var(--accent-primary)]" />
                <span>{cp.name}</span>
              </button>
              <button
                type="button"
                disabled={disabled}
                onClick={() => onDeleteCustomPreset(cp.id)}
                title={`Delete custom preset ${cp.name}`}
                aria-label={`Delete custom preset ${cp.name}`}
                className="border-l border-[var(--border-subtle)] px-1.5 py-1 text-[var(--text-muted)] transition-colors hover:text-[var(--danger-fg)]"
              >
                <Trash2 className="h-3 w-3" />
              </button>
            </div>
          ))}
        </div>
      ) : null}

      {/* Advanced Settings Panel */}
      {advancedOpen ? (
        <div className="space-y-4 border-t border-[var(--border-subtle)] pt-4">
          <div className="grid gap-6 lg:grid-cols-2">
            {/* Image Settings */}
            <div className="space-y-3">
              <h4 className="text-xs font-semibold text-[var(--text-primary)]">
                Image Downsampling & Encoding
              </h4>

              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-[var(--text-secondary)]">
                    Color DPI (36–1200)
                  </label>
                  <input
                    type="number"
                    min={36}
                    max={1200}
                    disabled={disabled}
                    value={settings.colorDpi}
                    onChange={(e) =>
                      onUpdateSettings({
                        colorDpi: Number(e.target.value),
                        downsampleColor: true,
                      })
                    }
                    className="font-mono-tabular h-9 w-full rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 text-xs text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-[var(--text-secondary)]">
                    Grayscale DPI
                  </label>
                  <input
                    type="number"
                    min={36}
                    max={1200}
                    disabled={disabled}
                    value={settings.grayDpi}
                    onChange={(e) =>
                      onUpdateSettings({
                        grayDpi: Number(e.target.value),
                        downsampleGray: true,
                      })
                    }
                    className="font-mono-tabular h-9 w-full rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 text-xs text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-[var(--text-secondary)]">
                    Mono DPI (72–2400)
                  </label>
                  <input
                    type="number"
                    min={72}
                    max={2400}
                    disabled={disabled}
                    value={settings.monoDpi}
                    onChange={(e) =>
                      onUpdateSettings({
                        monoDpi: Number(e.target.value),
                        downsampleMono: true,
                      })
                    }
                    className="font-mono-tabular h-9 w-full rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 text-xs text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-[var(--text-secondary)]">
                    Color Compression
                  </label>
                  <select
                    disabled={disabled}
                    value={settings.colorCompression}
                    onChange={(e) =>
                      onUpdateSettings({
                        colorCompression: e.target
                          .value as ImageCompressionAlgorithm,
                      })
                    }
                    className="h-9 w-full rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 text-xs text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
                  >
                    <option value="jpeg">JPEG (DCTEncode)</option>
                    <option value="flate">Lossless (Flate)</option>
                    <option value="auto">Auto</option>
                    <option value="none">Unchanged</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-[var(--text-secondary)]">
                    Grayscale Compression
                  </label>
                  <select
                    disabled={disabled}
                    value={settings.grayCompression}
                    onChange={(e) =>
                      onUpdateSettings({
                        grayCompression: e.target
                          .value as ImageCompressionAlgorithm,
                      })
                    }
                    className="h-9 w-full rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 text-xs text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
                  >
                    <option value="jpeg">JPEG (DCTEncode)</option>
                    <option value="flate">Lossless (Flate)</option>
                    <option value="auto">Auto</option>
                    <option value="none">Unchanged</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-[var(--text-secondary)]">
                    Monochrome Compression
                  </label>
                  <select
                    disabled={disabled}
                    value={settings.monoCompression}
                    onChange={(e) =>
                      onUpdateSettings({
                        monoCompression: e.target
                          .value as MonoCompressionAlgorithm,
                      })
                    }
                    className="h-9 w-full rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 text-xs text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
                  >
                    <option value="ccitt4">CCITT Group 4</option>
                    <option value="flate">Lossless (Flate)</option>
                    <option value="runlength">Run-Length</option>
                    <option value="none">Unchanged</option>
                  </select>
                </div>
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between text-[11px]">
                  <span className="font-medium text-[var(--text-secondary)]">
                    JPEG Quality (20–100)
                  </span>
                  <span className="font-mono-tabular font-semibold text-[var(--text-primary)]">
                    {settings.jpegQuality}
                  </span>
                </div>
                <input
                  type="range"
                  min={20}
                  max={100}
                  disabled={disabled}
                  value={settings.jpegQuality}
                  onChange={(e) =>
                    onUpdateSettings({ jpegQuality: Number(e.target.value) })
                  }
                  className="w-full accent-[var(--accent-primary)]"
                />
              </div>
            </div>

            {/* PDF Settings */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-semibold text-[var(--text-primary)]">
                  PDF Structure & Preservation
                </h4>
                <div className="flex items-center gap-2">
                  <label className="text-[11px] text-[var(--text-secondary)]">
                    Compatibility:
                  </label>
                  <select
                    disabled={disabled}
                    value={settings.compatibilityLevel}
                    onChange={(e) =>
                      onUpdateSettings({
                        compatibilityLevel: e.target
                          .value as PdfCompatibilityLevel,
                      })
                    }
                    className="font-mono-tabular h-7 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 text-xs text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
                  >
                    <option value="1.4">PDF 1.4</option>
                    <option value="1.5">PDF 1.5</option>
                    <option value="1.6">PDF 1.6</option>
                    <option value="1.7">PDF 1.7</option>
                  </select>
                </div>
              </div>

              <div className="grid gap-2.5 sm:grid-cols-2">
                <div className="flex items-center justify-between rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 px-3 py-2">
                  <span className="text-xs text-[var(--text-primary)]">
                    Object stream compression
                  </span>
                  <Switch
                    checked={settings.enableObjectStreams}
                    disabled={disabled}
                    onChange={(val) =>
                      onUpdateSettings({ enableObjectStreams: val })
                    }
                    label="Enable object stream compression"
                  />
                </div>

                <div className="flex items-center justify-between rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 px-3 py-2">
                  <span className="text-xs text-[var(--text-primary)]">
                    Compress PDF streams
                  </span>
                  <Switch
                    checked={settings.compressStreams}
                    disabled={disabled}
                    onChange={(val) =>
                      onUpdateSettings({ compressStreams: val })
                    }
                    label="Compress PDF streams"
                  />
                </div>

                <div className="flex items-center justify-between rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 px-3 py-2">
                  <span className="text-xs text-[var(--text-primary)]">
                    Preserve color profiles
                  </span>
                  <Switch
                    checked={settings.preserveColorProfiles}
                    disabled={disabled}
                    onChange={(val) =>
                      onUpdateSettings({ preserveColorProfiles: val })
                    }
                    label="Preserve color profiles"
                  />
                </div>

                <div className="flex items-center justify-between rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 px-3 py-2">
                  <span className="text-xs text-[var(--text-primary)]">
                    Preserve annotations
                  </span>
                  <Switch
                    checked={settings.preserveAnnotations}
                    disabled={disabled}
                    onChange={(val) =>
                      onUpdateSettings({ preserveAnnotations: val })
                    }
                    label="Preserve annotations"
                  />
                </div>

                <div className="flex items-center justify-between rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 px-3 py-2">
                  <span className="text-xs text-[var(--text-primary)]">
                    Preserve bookmarks & links
                  </span>
                  <Switch
                    checked={settings.preserveBookmarksAndLinks}
                    disabled={disabled}
                    onChange={(val) =>
                      onUpdateSettings({ preserveBookmarksAndLinks: val })
                    }
                    label="Preserve bookmarks and links"
                  />
                </div>

                <div className="flex items-center justify-between rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 px-3 py-2">
                  <span className="text-xs text-[var(--text-primary)]">
                    Compatibility mode
                  </span>
                  <Switch
                    checked={settings.compatibilityMode}
                    disabled={disabled}
                    onChange={(val) =>
                      onUpdateSettings({
                        compatibilityMode: val,
                        ...(val
                          ? {
                              preserveColorProfiles: true,
                              preserveAnnotations: true,
                              preserveBookmarksAndLinks: true,
                            }
                          : {}),
                      })
                    }
                    label="Compatibility-oriented compression mode"
                  />
                </div>
              </div>
            </div>
          </div>

          {!validation.valid ? (
            <div className="rounded-[var(--radius-sm)] border border-[var(--danger-fg)]/40 bg-[var(--danger-fg)]/10 px-3 py-2 text-xs text-[var(--danger-fg)]">
              {validation.errors.join(' ')}
            </div>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] pt-3">
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                leftIcon={<RotateCcw className="h-3.5 w-3.5" />}
                onClick={onRestoreDefaults}
                disabled={disabled}
              >
                Restore Defaults
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={onResetSettings}
                disabled={disabled}
              >
                Reset Settings
              </Button>
            </div>

            {savingPreset ? (
              <form
                onSubmit={handleSaveSubmit}
                className="flex flex-wrap items-center gap-2"
              >
                <input
                  type="text"
                  value={customName}
                  onChange={(e) => setCustomName(e.target.value)}
                  placeholder="Preset name (e.g. Web Archive)"
                  maxLength={40}
                  autoFocus
                  className="h-8 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none"
                />
                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  disabled={!customName.trim() || !validation.valid}
                >
                  Save Preset
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setSavingPreset(false);
                    setCustomName('');
                  }}
                >
                  Cancel
                </Button>
              </form>
            ) : (
              <Button
                variant="secondary"
                size="sm"
                leftIcon={<Save className="h-3.5 w-3.5" />}
                onClick={() => setSavingPreset(true)}
                disabled={disabled || !validation.valid}
              >
                Save Custom Preset
              </Button>
            )}
          </div>
        </div>
      ) : null}
    </section>
  );
};
