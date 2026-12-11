import React from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowUpDown,
  Columns,
  Download,
  Eye,
  FileStack,
  ListOrdered,
  Scissors,
  SlidersHorizontal,
} from 'lucide-react';
import { Button } from '@/src/components/ui/Button';
import { Switch } from '@/src/components/ui/Switch';
import type { SplitMode, SplitOutputGroup } from '@/src/types';

interface SplitModePanelProps {
  totalPages: number;
  selectedPages: number[];
  splitMode: SplitMode;
  pageRangesInput: string;
  preserveRangeOrder: boolean;
  splitInterval: number;
  groupCount: number;
  filenamePrefix: string;
  customFilename: string;
  outputGroups: SplitOutputGroup[];
  validationError: string | null;
  validationWarning: string | null;
  onChangeMode: (mode: SplitMode) => void;
  onChangeRanges: (val: string) => void;
  onChangePreserveOrder: (preserve: boolean) => void;
  onChangeInterval: (val: number) => void;
  onChangeGroupCount: (val: number) => void;
  onChangePrefix: (val: string) => void;
  onChangeCustomFilename: (val: string) => void;
  onSortSelectedAscending: () => void;
  onOpenPreview: () => void;
  onOpenExport: () => void;
}

const MODE_OPTIONS: Array<{
  id: SplitMode;
  label: string;
  icon: React.FC<{ className?: string }>;
}> = [
  { id: 'selected', label: 'Selected Pages', icon: Scissors },
  { id: 'ranges', label: 'Page Ranges', icon: ListOrdered },
  { id: 'every-page', label: 'Every Page', icon: FileStack },
  { id: 'interval', label: 'At Intervals', icon: SlidersHorizontal },
  { id: 'equal-groups', label: 'Equal Groups', icon: Columns },
];

function summarizePageList(pages: number[]): string {
  if (pages.length === 0) return 'None';
  if (pages.length <= 6) return pages.join(', ');
  const isContiguous = pages.every(
    (val, idx) => idx === 0 || val === pages[idx - 1] + 1
  );
  if (isContiguous) {
    return `${pages[0]}–${pages[pages.length - 1]}`;
  }
  return `${pages.slice(0, 4).join(', ')} ... (+${pages.length - 4})`;
}

export const SplitModePanel: React.FC<SplitModePanelProps> = ({
  totalPages,
  selectedPages,
  splitMode,
  pageRangesInput,
  preserveRangeOrder,
  splitInterval,
  groupCount,
  filenamePrefix,
  customFilename,
  outputGroups,
  validationError,
  validationWarning,
  onChangeMode,
  onChangeRanges,
  onChangePreserveOrder,
  onChangeInterval,
  onChangeGroupCount,
  onChangePrefix,
  onChangeCustomFilename,
  onSortSelectedAscending,
  onOpenPreview,
  onOpenExport,
}) => {
  const canProceed = outputGroups.length > 0 && !validationError;

  return (
    <div className="surface-card flex flex-col gap-5 p-5">
      <div>
        <h2 className="text-sm font-semibold text-[var(--text-primary)]">
          Split Configuration
        </h2>
        <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
          Choose how PDFusion divides the {totalPages}-page document locally.
        </p>
      </div>

      {/* Split Mode Selector */}
      <div className="grid grid-cols-2 gap-1.5 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-secondary)] p-1.5 sm:grid-cols-3 lg:grid-cols-2">
        {MODE_OPTIONS.map((mode) => {
          const Icon = mode.icon;
          const active = splitMode === mode.id;
          return (
            <button
              key={mode.id}
              type="button"
              onClick={() => onChangeMode(mode.id)}
              className={`flex items-center gap-2 rounded-[var(--radius-sm)] px-2.5 py-2 text-left text-xs font-medium whitespace-nowrap transition-colors ${
                active
                  ? 'bg-[var(--accent-primary)] text-white'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{mode.label}</span>
            </button>
          );
        })}
      </div>

      {/* Mode-specific Controls */}
      {splitMode === 'selected' ? (
        <div className="space-y-3 border-t border-[var(--border-subtle)] pt-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-[var(--text-secondary)]">
              Selected Sequence ({selectedPages.length})
            </span>
            {selectedPages.length > 1 ? (
              <button
                type="button"
                onClick={onSortSelectedAscending}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--accent-primary)] hover:underline"
              >
                <ArrowUpDown className="h-3 w-3" />
                <span>Sort 1–{totalPages}</span>
              </button>
            ) : null}
          </div>

          <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 p-3 font-mono-tabular text-xs text-[var(--text-primary)]">
            {selectedPages.length > 0
              ? selectedPages.join(', ')
              : 'No pages selected yet. Click pages on the left grid.'}
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="split-extracted-filename"
              className="block text-xs font-medium text-[var(--text-secondary)]"
            >
              Output filename
            </label>
            <input
              id="split-extracted-filename"
              type="text"
              value={customFilename}
              onChange={(e) => onChangeCustomFilename(e.target.value)}
              placeholder="PDFusion_Extracted.pdf"
              className="h-9 w-full rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 font-mono-tabular text-xs text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
            />
          </div>
        </div>
      ) : null}

      {splitMode === 'ranges' ? (
        <div className="space-y-3 border-t border-[var(--border-subtle)] pt-4">
          <div className="space-y-1.5">
            <label
              htmlFor="split-range-expression"
              className="block text-xs font-medium text-[var(--text-secondary)]"
            >
              Page ranges (comma-separated, 1–{totalPages})
            </label>
            <input
              id="split-range-expression"
              type="text"
              value={pageRangesInput}
              onChange={(e) => onChangeRanges(e.target.value)}
              placeholder="1-5, 8-12, 15"
              className="h-9 w-full rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 font-mono-tabular text-xs text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
            />
            <p className="text-[11px] text-[var(--text-muted)]">
              Each comma-separated page or range generates a separate PDF part.
            </p>
          </div>

          <div className="flex items-center justify-between gap-3 pt-1">
            <div>
              <label
                htmlFor="split-preserve-order"
                className="text-xs font-medium text-[var(--text-primary)]"
              >
                Follow entered range order
              </label>
              <p className="text-[11px] text-[var(--text-muted)]">
                Turn off to sort parts by starting document page.
              </p>
            </div>
            <Switch
              id="split-preserve-order"
              label="Follow entered range order"
              checked={preserveRangeOrder}
              onChange={onChangePreserveOrder}
            />
          </div>
        </div>
      ) : null}

      {splitMode === 'every-page' ? (
        <div className="space-y-2 border-t border-[var(--border-subtle)] pt-4">
          <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
            Every page from <span className="font-mono-tabular">1</span> to{' '}
            <span className="font-mono-tabular">{totalPages}</span> will be exported
            as its own standalone PDF with original dimensions and resources intact.
          </p>
          <p className="font-mono-tabular text-xs font-semibold text-[var(--text-primary)]">
            Expected output count: {totalPages} PDF files
          </p>
        </div>
      ) : null}

      {splitMode === 'interval' ? (
        <div className="space-y-3 border-t border-[var(--border-subtle)] pt-4">
          <div className="space-y-1.5">
            <label
              htmlFor="split-interval-input"
              className="block text-xs font-medium text-[var(--text-secondary)]"
            >
              Pages per split document
            </label>
            <input
              id="split-interval-input"
              type="number"
              min={1}
              max={Math.max(1, totalPages)}
              value={splitInterval}
              onChange={(e) =>
                onChangeInterval(Math.max(1, Number(e.target.value) || 1))
              }
              className="h-9 w-full rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 font-mono-tabular text-xs text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
            />
          </div>
        </div>
      ) : null}

      {splitMode === 'equal-groups' ? (
        <div className="space-y-3 border-t border-[var(--border-subtle)] pt-4">
          <div className="space-y-1.5">
            <label
              htmlFor="split-group-count-input"
              className="block text-xs font-medium text-[var(--text-secondary)]"
            >
              Number of output groups
            </label>
            <input
              id="split-group-count-input"
              type="number"
              min={1}
              max={Math.max(1, totalPages)}
              value={groupCount}
              onChange={(e) =>
                onChangeGroupCount(Math.max(1, Number(e.target.value) || 1))
              }
              className="h-9 w-full rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 font-mono-tabular text-xs text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
            />
            <p className="text-[11px] text-[var(--text-muted)]">
              Remainder pages are distributed evenly across the earliest groups.
            </p>
          </div>
        </div>
      ) : null}

      {/* Prefix setting for multi-file split modes */}
      {splitMode !== 'selected' ? (
        <div className="space-y-1.5">
          <label
            htmlFor="split-prefix-input"
            className="block text-xs font-medium text-[var(--text-secondary)]"
          >
            Output filename prefix
          </label>
          <input
            id="split-prefix-input"
            type="text"
            value={filenamePrefix}
            onChange={(e) => onChangePrefix(e.target.value)}
            placeholder="PDFusion"
            className="h-9 w-full rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 font-mono-tabular text-xs text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
          />
        </div>
      ) : null}

      {/* Validation Feedback */}
      {validationError ? (
        <div className="flex items-start gap-2 rounded-[var(--radius-md)] border border-red-500/30 bg-red-500/10 p-3 text-xs text-[var(--danger-fg)]">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{validationError}</span>
        </div>
      ) : null}

      {validationWarning && !validationError ? (
        <div className="flex items-start gap-2 rounded-[var(--radius-md)] border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-600 dark:text-amber-300">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{validationWarning}</span>
        </div>
      ) : null}

      {/* Resulting Groups Summary */}
      <div className="space-y-2 border-t border-[var(--border-subtle)] pt-4">
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold text-[var(--text-primary)]">
            Output Plan
          </span>
          <span className="font-mono-tabular text-[var(--text-muted)]">
            {outputGroups.length}{' '}
            {outputGroups.length === 1 ? 'PDF file' : 'PDF files'}
          </span>
        </div>

        {outputGroups.length > 0 ? (
          <div className="max-h-48 space-y-1.5 overflow-y-auto pr-1">
            {outputGroups.slice(0, 24).map((group, idx) => (
              <div
                key={group.id}
                className="flex items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/40 px-2.5 py-1.5 text-xs"
              >
                <span
                  title={group.name}
                  className="truncate font-mono-tabular text-[var(--text-primary)]"
                >
                  {idx + 1}. {group.name}
                </span>
                <span className="shrink-0 font-mono-tabular text-[11px] text-[var(--text-muted)]">
                  p. {summarizePageList(group.pages)} ({group.pages.length})
                </span>
              </div>
            ))}
            {outputGroups.length > 24 ? (
              <p className="px-1 text-[11px] text-[var(--text-muted)]">
                + {outputGroups.length - 24} more files shown in Preview Output.
              </p>
            ) : null}
          </div>
        ) : null}
      </div>

      {/* Actions */}
      <div className="flex flex-col gap-2 pt-1">
        <Button
          variant="secondary"
          size="md"
          disabled={!canProceed}
          leftIcon={<Eye className="h-4 w-4" />}
          onClick={onOpenPreview}
          className="w-full"
        >
          Preview Output ({outputGroups.length})
        </Button>
        <Button
          variant="primary"
          size="md"
          disabled={!canProceed}
          leftIcon={<Download className="h-4 w-4" />}
          onClick={onOpenExport}
          className="w-full"
        >
          Export Split PDFs
        </Button>
      </div>
    </div>
  );
};
