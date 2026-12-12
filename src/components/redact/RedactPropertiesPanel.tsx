import React, { useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Layers,
  Palette,
  PanelRightClose,
  PanelRightOpen,
  Sliders,
  Trash2,
} from 'lucide-react';
import { Button } from '@/src/components/ui/Button';
import type { RedactionAppearance, RedactionRegion } from '@/src/types';

interface RedactPropertiesPanelProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  regions: RedactionRegion[];
  selectedRegion: RedactionRegion | null;
  appearance: RedactionAppearance;
  onSelectRegion: (id: string) => void;
  onUpdateRegion: (
    id: string,
    patch: Partial<
      Pick<
        RedactionRegion,
        'x' | 'y' | 'width' | 'height' | 'fillColor' | 'borderColor' | 'borderWidth' | 'label'
      >
    >
  ) => void;
  onRemoveRegion: (id: string) => void;
  onChangeAppearance: (
    patch: Partial<RedactionAppearance>,
    applyToExisting?: boolean
  ) => void;
}

const SOURCE_LABELS: Record<RedactionRegion['sourceType'], string> = {
  rectangle: 'Rectangle',
  text: 'Text Selection',
  search: 'Search Match',
  image: 'Image Region',
  region: 'Page Region',
};

const COLOR_PRESETS = [
  { label: 'Black', hex: '#000000' },
  { label: 'White', hex: '#FFFFFF' },
  { label: 'Slate', hex: '#1E293B' },
];

export const RedactPropertiesPanel: React.FC<RedactPropertiesPanelProps> = ({
  collapsed,
  onToggleCollapse,
  regions,
  selectedRegion,
  appearance,
  onSelectRegion,
  onUpdateRegion,
  onRemoveRegion,
  onChangeAppearance,
}) => {
  const [openSelectedSec, setOpenSelectedSec] = useState(true);
  const [openAppearanceSec, setOpenAppearanceSec] = useState(true);
  const [openQueueSec, setOpenQueueSec] = useState(true);

  const affectedPagesCount = new Set(regions.map((r) => r.pageNumber)).size;

  if (collapsed) {
    return (
      <aside className="flex w-11 shrink-0 flex-col items-center border-l border-[var(--border-subtle)] bg-[var(--bg-secondary)] py-3">
        <button
          type="button"
          onClick={onToggleCollapse}
          title="Expand properties panel"
          aria-label="Expand properties panel"
          className="flex h-8 w-8 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
        >
          <PanelRightOpen className="h-4 w-4" />
        </button>
        <div className="mt-4 flex flex-col items-center gap-1 font-mono-tabular text-[11px] text-[var(--text-muted)]">
          <span>{regions.length}</span>
        </div>
      </aside>
    );
  }

  return (
    <aside className="flex w-80 shrink-0 flex-col border-l border-[var(--border-subtle)] bg-[var(--bg-secondary)]">
      <div className="flex h-11 shrink-0 items-center justify-between border-b border-[var(--border-subtle)] px-3.5">
        <div className="flex items-center gap-2 text-xs font-semibold text-[var(--text-primary)]">
          <Sliders className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
          <span>Redaction Properties</span>
        </div>
        <button
          type="button"
          onClick={onToggleCollapse}
          title="Collapse properties panel"
          aria-label="Collapse properties panel"
          className="flex h-7 w-7 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
        >
          <PanelRightClose className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="flex-1 divide-y divide-[var(--border-subtle)] overflow-y-auto">
        {/* Selected Redaction Properties */}
        <div>
          <button
            type="button"
            onClick={() => setOpenSelectedSec((v) => !v)}
            className="flex w-full items-center justify-between px-3.5 py-2.5 text-left text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
          >
            <span>Selected Region</span>
            {openSelectedSec ? (
              <ChevronDown className="h-3.5 w-3.5 text-[var(--text-muted)]" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5 text-[var(--text-muted)]" />
            )}
          </button>

          {openSelectedSec ? (
            <div className="px-3.5 pb-3.5 pt-1">
              {selectedRegion ? (
                <div className="space-y-3 text-xs">
                  <div className="flex items-center justify-between text-[var(--text-secondary)] tabular-nums">
                    <span>
                      {SOURCE_LABELS[selectedRegion.sourceType]} · Page{' '}
                      {selectedRegion.pageNumber}
                    </span>
                    <span className="font-medium capitalize text-[var(--text-primary)]">
                      {selectedRegion.status}
                    </span>
                  </div>

                  {selectedRegion.selectedText ? (
                    <div className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 py-1.5">
                      <p className="text-[11px] text-[var(--text-muted)]">
                        Marked content
                      </p>
                      <p className="mt-0.5 line-clamp-2 font-mono-tabular text-[11px] text-[var(--text-primary)]">
                        {selectedRegion.selectedText}
                      </p>
                    </div>
                  ) : null}

                  <div className="grid grid-cols-2 gap-2">
                    {(
                      [
                        { key: 'x', label: 'X (pt)', val: selectedRegion.x },
                        { key: 'y', label: 'Y (pt)', val: selectedRegion.y },
                        { key: 'width', label: 'Width (pt)', val: selectedRegion.width },
                        { key: 'height', label: 'Height (pt)', val: selectedRegion.height },
                      ] as const
                    ).map((field) => (
                      <label key={field.key} className="block space-y-1">
                        <span className="text-[11px] text-[var(--text-muted)]">
                          {field.label}
                        </span>
                        <input
                          type="number"
                          step="1"
                          value={Math.round(field.val * 10) / 10}
                          onChange={(e) => {
                            const parsed = Number(e.target.value);
                            if (Number.isFinite(parsed)) {
                              onUpdateRegion(selectedRegion.id, {
                                [field.key]:
                                  field.key === 'width' || field.key === 'height'
                                    ? Math.max(4, parsed)
                                    : Math.max(0, parsed),
                              });
                            }
                          }}
                          className="h-7 w-full rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2 font-mono-tabular text-xs text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
                        />
                      </label>
                    ))}
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    <label className="flex items-center gap-2 text-[11px] text-[var(--text-secondary)]">
                      <span>Region fill:</span>
                      <input
                        type="color"
                        value={selectedRegion.fillColor}
                        onChange={(e) =>
                          onUpdateRegion(selectedRegion.id, {
                            fillColor: e.target.value.toUpperCase(),
                          })
                        }
                        className="h-6 w-8 cursor-pointer rounded border border-[var(--border-subtle)] bg-transparent p-0"
                      />
                    </label>
                    <Button
                      variant="danger"
                      size="sm"
                      leftIcon={<Trash2 className="h-3.5 w-3.5" />}
                      onClick={() => onRemoveRegion(selectedRegion.id)}
                    >
                      Remove
                    </Button>
                  </div>
                </div>
              ) : (
                <p className="text-xs text-[var(--text-muted)]">
                  Click any redaction box on the page or in the queue to inspect or adjust its coordinates.
                </p>
              )}
            </div>
          ) : null}
        </div>

        {/* Appearance Settings */}
        <div>
          <button
            type="button"
            onClick={() => setOpenAppearanceSec((v) => !v)}
            className="flex w-full items-center justify-between px-3.5 py-2.5 text-left text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
          >
            <span className="inline-flex items-center gap-1.5">
              <Palette className="h-3.5 w-3.5 text-[var(--text-muted)]" />
              <span>Redaction Appearance</span>
            </span>
            {openAppearanceSec ? (
              <ChevronDown className="h-3.5 w-3.5 text-[var(--text-muted)]" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5 text-[var(--text-muted)]" />
            )}
          </button>

          {openAppearanceSec ? (
            <div className="space-y-3 px-3.5 pb-3.5 pt-1 text-xs">
              <div className="space-y-1.5">
                <span className="block text-[11px] text-[var(--text-muted)]">
                  Final Fill Color
                </span>
                <div className="flex items-center gap-1.5">
                  {COLOR_PRESETS.map((preset) => {
                    const active =
                      appearance.fillColor.toUpperCase() === preset.hex;
                    return (
                      <button
                        key={preset.hex}
                        type="button"
                        onClick={() =>
                          onChangeAppearance({ fillColor: preset.hex }, true)
                        }
                        className={`inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border px-2 py-1 text-[11px] font-medium transition-colors ${
                          active
                            ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        <span
                          className="h-3 w-3 rounded-xs border border-[var(--border-strong)]"
                          style={{ backgroundColor: preset.hex }}
                        />
                        <span>{preset.label}</span>
                      </button>
                    );
                  })}

                  <label
                    title="Custom fill color"
                    className="inline-flex cursor-pointer items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-card)] px-1.5 py-1 text-[11px] text-[var(--text-secondary)]"
                  >
                    <input
                      type="color"
                      value={appearance.fillColor}
                      onChange={(e) =>
                        onChangeAppearance(
                          { fillColor: e.target.value.toUpperCase() },
                          true
                        )
                      }
                      className="h-4 w-5 cursor-pointer border-0 bg-transparent p-0"
                    />
                    <span className="font-mono-tabular">
                      {appearance.fillColor}
                    </span>
                  </label>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="flex cursor-pointer items-center justify-between text-[11px] text-[var(--text-secondary)]">
                  <span>Optional Border</span>
                  <input
                    type="checkbox"
                    checked={Boolean(appearance.borderColor)}
                    onChange={(e) =>
                      onChangeAppearance(
                        {
                          borderColor: e.target.checked ? '#DC2626' : null,
                        },
                        true
                      )
                    }
                    className="h-3.5 w-3.5 accent-[var(--accent-primary)]"
                  />
                </label>

                {appearance.borderColor ? (
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={appearance.borderColor}
                      onChange={(e) =>
                        onChangeAppearance(
                          { borderColor: e.target.value.toUpperCase() },
                          true
                        )
                      }
                      className="h-6 w-8 cursor-pointer rounded border border-[var(--border-subtle)] bg-transparent p-0"
                    />
                    <input
                      type="number"
                      min={0.5}
                      max={4}
                      step={0.5}
                      value={appearance.borderWidth}
                      onChange={(e) =>
                        onChangeAppearance(
                          { borderWidth: Math.max(0.5, Number(e.target.value) || 1) },
                          true
                        )
                      }
                      className="h-7 w-20 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2 font-mono-tabular text-xs text-[var(--text-primary)]"
                    />
                    <span className="text-[11px] text-[var(--text-muted)]">pt</span>
                  </div>
                ) : null}
              </div>

              <label className="block space-y-1">
                <span className="text-[11px] text-[var(--text-muted)]">
                  Optional Overlay Label
                </span>
                <input
                  type="text"
                  maxLength={24}
                  value={appearance.label}
                  onChange={(e) =>
                    onChangeAppearance({ label: e.target.value }, true)
                  }
                  placeholder="None (solid fill only)"
                  className="h-7 w-full rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none"
                />
              </label>

              {/* Appearance Swatch Preview */}
              <div className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-card)] p-2">
                <div className="mb-1 flex items-center justify-between text-[10px] text-[var(--text-muted)]">
                  <span>Output Preview</span>
                  <span>Content permanently removed underneath</span>
                </div>
                <div
                  className="flex h-7 w-full items-center justify-center rounded-xs text-[11px] font-semibold tracking-wide"
                  style={{
                    backgroundColor: appearance.fillColor,
                    border: appearance.borderColor
                      ? `${appearance.borderWidth}px solid ${appearance.borderColor}`
                      : undefined,
                    color:
                      appearance.fillColor.toUpperCase() === '#FFFFFF'
                        ? '#000000'
                        : '#FFFFFF',
                  }}
                >
                  {appearance.label.trim() || ''}
                </div>
              </div>
            </div>
          ) : null}
        </div>

        {/* Redaction Queue */}
        <div>
          <button
            type="button"
            onClick={() => setOpenQueueSec((v) => !v)}
            className="flex w-full items-center justify-between px-3.5 py-2.5 text-left text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
          >
            <span className="inline-flex items-center gap-1.5 tabular-nums">
              <Layers className="h-3.5 w-3.5 text-[var(--text-muted)]" />
              <span>
                Queue ({regions.length} · {affectedPagesCount}{' '}
                {affectedPagesCount === 1 ? 'page' : 'pages'})
              </span>
            </span>
            {openQueueSec ? (
              <ChevronDown className="h-3.5 w-3.5 text-[var(--text-muted)]" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5 text-[var(--text-muted)]" />
            )}
          </button>

          {openQueueSec ? (
            <div className="space-y-1.5 px-3.5 pb-4 pt-1">
              {regions.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)]">
                  Draw a rectangle, select text, or run Search & Redact to queue sensitive regions.
                </p>
              ) : (
                regions.map((reg) => {
                  const selected = selectedRegion?.id === reg.id;
                  return (
                    <div
                      key={reg.id}
                      onClick={() => onSelectRegion(reg.id)}
                      className={`flex cursor-pointer items-center justify-between gap-2 rounded-[var(--radius-sm)] border px-2.5 py-2 text-xs transition-colors ${
                        selected
                          ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-card)] hover:bg-[var(--bg-elevated)]'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 text-[11px] tabular-nums">
                          <span className="font-semibold text-[var(--text-primary)]">
                            P{reg.pageNumber}
                          </span>
                          <span className="text-[var(--text-muted)]">·</span>
                          <span className="text-[var(--text-secondary)]">
                            {SOURCE_LABELS[reg.sourceType]}
                          </span>
                          <span className="text-[var(--text-muted)]">·</span>
                          <span className="font-mono-tabular text-[10px] text-[var(--text-muted)]">
                            {Math.round(reg.width)}×{Math.round(reg.height)}
                          </span>
                        </div>
                        {reg.selectedText ? (
                          <p className="mt-0.5 truncate font-mono-tabular text-[11px] text-[#DC2626] dark:text-[#F87171]">
                            {reg.selectedText}
                          </p>
                        ) : null}
                      </div>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onRemoveRegion(reg.id);
                        }}
                        aria-label="Remove queued redaction"
                        className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--danger-fg)]"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          ) : null}
        </div>
      </div>
    </aside>
  );
};
