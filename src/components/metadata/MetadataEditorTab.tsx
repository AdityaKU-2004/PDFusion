import React, { useMemo } from 'react';
import { Eraser, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { Button } from '@/src/components/ui/Button';
import {
  buildMetadataComparisonRows,
  validateMetadataEditDraft,
} from '@/src/services/pdf/metadataService';
import type { MetadataEditDraft, PdfMetadataInspection } from '@/src/types';

interface MetadataEditorTabProps {
  inspection: PdfMetadataInspection | null;
  draft: MetadataEditDraft;
  disabled: boolean;
  onUpdateDraft: (patch: Partial<MetadataEditDraft>) => void;
  onResetDraft: () => void;
  onAddCustomProperty: () => void;
  onUpdateCustomProperty: (
    index: number,
    patch: Partial<{ key: string; value: string }>
  ) => void;
  onRemoveCustomProperty: (index: number) => void;
}

const STANDARD_INPUTS: Array<{
  key: keyof Pick<
    MetadataEditDraft,
    | 'title'
    | 'author'
    | 'subject'
    | 'keywords'
    | 'creator'
    | 'producer'
    | 'creationDate'
    | 'modDate'
  >;
  label: string;
  placeholder: string;
}> = [
  { key: 'title', label: 'Title', placeholder: 'Document title' },
  { key: 'author', label: 'Author', placeholder: 'Author or organization' },
  { key: 'subject', label: 'Subject', placeholder: 'Brief document subject' },
  {
    key: 'keywords',
    label: 'Keywords',
    placeholder: 'Comma-separated keywords',
  },
  {
    key: 'creator',
    label: 'Creator Application',
    placeholder: 'Originating software (e.g. LibreOffice Writer)',
  },
  {
    key: 'producer',
    label: 'PDF Producer',
    placeholder: 'PDF generator library/tool',
  },
  {
    key: 'creationDate',
    label: 'Creation Date',
    placeholder: 'D:20260115100000Z or 2026-01-15T10:00:00Z',
  },
  {
    key: 'modDate',
    label: 'Modification Date',
    placeholder: 'D:20260115100000Z or 2026-01-15T10:00:00Z',
  },
];

export const MetadataEditorTab: React.FC<MetadataEditorTabProps> = ({
  inspection,
  draft,
  disabled,
  onUpdateDraft,
  onResetDraft,
  onAddCustomProperty,
  onUpdateCustomProperty,
  onRemoveCustomProperty,
}) => {
  const comparisonRows = useMemo(
    () => buildMetadataComparisonRows(inspection, draft),
    [draft, inspection]
  );

  const validationError = useMemo(
    () => validateMetadataEditDraft(draft),
    [draft]
  );

  const changedCount = comparisonRows.filter((r) => r.changed).length;

  const handleClearAllFields = () => {
    onUpdateDraft({
      title: '',
      author: '',
      subject: '',
      keywords: '',
      creator: '',
      producer: '',
      creationDate: '',
      modDate: '',
      customProperties: [],
      clearEmptyFields: true,
    });
  };

  return (
    <div className="space-y-4">
      <section className="surface-card p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
          <div>
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
              Edit Document Metadata
            </h3>
            <p className="text-xs text-[var(--text-muted)]">
              Updates are written to a new exported copy; your original PDF remains untouched.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="ghost"
              size="sm"
              leftIcon={<Eraser className="h-3.5 w-3.5" />}
              onClick={handleClearAllFields}
              disabled={disabled}
            >
              Clear All
            </Button>
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<RotateCcw className="h-3.5 w-3.5" />}
              onClick={onResetDraft}
              disabled={disabled}
            >
              Revert Draft
            </Button>
          </div>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {STANDARD_INPUTS.map((field) => (
            <div key={field.key} className="space-y-1">
              <label
                htmlFor={`meta-edit-${field.key}`}
                className="block text-xs font-medium text-[var(--text-secondary)]"
              >
                {field.label}
              </label>
              <input
                id={`meta-edit-${field.key}`}
                type="text"
                disabled={disabled}
                value={draft[field.key]}
                onChange={(e) => onUpdateDraft({ [field.key]: e.target.value })}
                placeholder={field.placeholder}
                className="h-9 w-full rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none disabled:opacity-60"
              />
            </div>
          ))}
        </div>

        {/* Custom Info Keys */}
        <div className="mt-5 border-t border-[var(--border-subtle)] pt-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h4 className="text-xs font-semibold text-[var(--text-primary)]">
                Custom Info Properties
              </h4>
              <p className="text-[11px] text-[var(--text-muted)]">
                Add or update custom Info dictionary entries (ASCII key names).
              </p>
            </div>
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<Plus className="h-3.5 w-3.5" />}
              onClick={onAddCustomProperty}
              disabled={disabled}
            >
              Add Property
            </Button>
          </div>

          {draft.customProperties.length > 0 ? (
            <div className="mt-3 space-y-2">
              {draft.customProperties.map((prop, index) => (
                <div
                  key={index}
                  className="grid grid-cols-[1fr_1.4fr_auto] items-center gap-2"
                >
                  <input
                    type="text"
                    disabled={disabled}
                    value={prop.key}
                    onChange={(e) =>
                      onUpdateCustomProperty(index, { key: e.target.value })
                    }
                    placeholder="PropertyKey"
                    aria-label={`Custom property key ${index + 1}`}
                    className="h-8 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 font-mono-tabular text-xs text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
                  />
                  <input
                    type="text"
                    disabled={disabled}
                    value={prop.value}
                    onChange={(e) =>
                      onUpdateCustomProperty(index, { value: e.target.value })
                    }
                    placeholder="Property value"
                    aria-label={`Custom property value ${index + 1}`}
                    className="h-8 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 text-xs text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => onRemoveCustomProperty(index)}
                    aria-label={`Remove custom property ${index + 1}`}
                    className="flex h-8 w-8 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--danger-fg)]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          ) : null}
        </div>

        {/* Sync & Empty Field Options */}
        <div className="mt-4 flex flex-wrap gap-5 border-t border-[var(--border-subtle)] pt-3 text-xs text-[var(--text-secondary)]">
          <label className="inline-flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              disabled={disabled}
              checked={draft.clearEmptyFields}
              onChange={(e) =>
                onUpdateDraft({ clearEmptyFields: e.target.checked })
              }
              className="rounded border-[var(--border-subtle)] accent-[var(--accent-primary)]"
            />
            <span>Remove fields left empty</span>
          </label>
          <label className="inline-flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              disabled={disabled}
              checked={draft.syncXmpPacket}
              onChange={(e) =>
                onUpdateDraft({ syncXmpPacket: e.target.checked })
              }
              className="rounded border-[var(--border-subtle)] accent-[var(--accent-primary)]"
            />
            <span>Synchronize embedded XMP XML stream with edited values</span>
          </label>
        </div>

        {validationError ? (
          <p className="mt-3 text-xs font-medium text-[var(--danger-fg)]">
            {validationError}
          </p>
        ) : null}
      </section>

      {/* Before / After Comparison Table */}
      <section className="surface-card overflow-hidden">
        <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-4 py-3">
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">
            Before / After Comparison
          </h3>
          <span className="text-xs text-[var(--text-muted)] tabular-nums">
            {changedCount} pending {changedCount === 1 ? 'change' : 'changes'}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[11px] font-semibold tracking-wide text-[var(--text-muted)] uppercase">
                <th className="px-4 py-2">Field</th>
                <th className="px-4 py-2">Before</th>
                <th className="px-4 py-2">After Export</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {comparisonRows.map((row) => (
                <tr
                  key={row.key}
                  className={row.changed ? 'bg-[var(--accent-soft)]/35' : ''}
                >
                  <td className="px-4 py-2 font-medium whitespace-nowrap text-[var(--text-primary)]">
                    {row.label}
                  </td>
                  <td className="max-w-[200px] px-4 py-2 text-[var(--text-muted)] break-words">
                    {row.beforeValue || <span className="italic">Empty</span>}
                  </td>
                  <td
                    className={`max-w-[200px] px-4 py-2 break-words ${
                      row.changed
                        ? 'font-medium text-[var(--accent-primary)]'
                        : 'text-[var(--text-secondary)]'
                    }`}
                  >
                    {row.afterValue || <span className="italic">Removed</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
