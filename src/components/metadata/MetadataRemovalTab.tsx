import React from 'react';
import { AlertTriangle, ExternalLink, ShieldAlert } from 'lucide-react';
import { Link } from 'react-router-dom';
import { DEFAULT_REMOVAL_STANDARD_KEYS } from '@/src/stores/useMetadataStore';
import type {
  MetadataRemovalMode,
  MetadataRemovalOptions,
  MetadataRemovalPreview,
  SecurityInspectionReport,
} from '@/src/types';
import { formatFileSize } from '@/src/utils/format';

interface MetadataRemovalTabProps {
  options: MetadataRemovalOptions;
  preview: MetadataRemovalPreview | null;
  securityReport: SecurityInspectionReport | null;
  disabled: boolean;
  onSetMode: (mode: MetadataRemovalMode) => void;
  onUpdateOptions: (patch: Partial<MetadataRemovalOptions>) => void;
  onToggleStandardKey: (key: string) => void;
  onToggleAttachment: (attachmentId: string) => void;
}

const REMOVAL_MODES: Array<{
  id: MetadataRemovalMode;
  title: string;
  desc: string;
}> = [
  {
    id: 'standard',
    title: 'Standard Cleanup',
    desc: 'Strips Info Dictionary author, creator, producer, timestamps, and custom keys.',
  },
  {
    id: 'deep',
    title: 'Deep Sanitization',
    desc: 'Strips Info Dictionary, Catalog XMP, object metadata streams, /PieceInfo, Doc IDs, and attachments.',
  },
  {
    id: 'custom',
    title: 'Custom Selection',
    desc: 'Choose individual standard fields, hidden streams, attachments, annotations, or forms.',
  },
];

export const MetadataRemovalTab: React.FC<MetadataRemovalTabProps> = ({
  options,
  preview,
  securityReport,
  disabled,
  onSetMode,
  onUpdateOptions,
  onToggleStandardKey,
  onToggleAttachment,
}) => {
  const attachments = securityReport?.attachments.attachments ?? [];

  return (
    <div className="space-y-4">
      {/* Mode Selector */}
      <section className="surface-card p-4">
        <h3 className="text-sm font-semibold text-[var(--text-primary)]">
          Metadata Removal & Sanitization Scope
        </h3>
        <p className="mt-1 text-xs text-[var(--text-muted)]">
          Configure what identifying properties and hidden PDF structures are stripped on export.
        </p>

        <div className="mt-3 grid gap-2.5 sm:grid-cols-3">
          {REMOVAL_MODES.map((m) => {
            const active = options.mode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                disabled={disabled}
                onClick={() => onSetMode(m.id)}
                className={`rounded-[var(--radius-md)] border p-3 text-left transition-colors disabled:opacity-50 ${
                  active
                    ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] hover:border-[var(--border-strong)]'
                }`}
              >
                <p className="text-xs font-semibold text-[var(--text-primary)]">
                  {m.title}
                </p>
                <p className="mt-1 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                  {m.desc}
                </p>
              </button>
            );
          })}
        </div>

        {/* Standard Field Checkboxes */}
        <div className="mt-4 border-t border-[var(--border-subtle)] pt-4">
          <p className="text-xs font-semibold text-[var(--text-primary)]">
            Standard Info Fields to Remove
          </p>
          <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
            {DEFAULT_REMOVAL_STANDARD_KEYS.map((key) => (
              <label
                key={key}
                className="inline-flex cursor-pointer items-center gap-2 text-xs text-[var(--text-secondary)]"
              >
                <input
                  type="checkbox"
                  disabled={disabled}
                  checked={options.selectedStandardKeys.includes(key)}
                  onChange={() => onToggleStandardKey(key)}
                  className="rounded border-[var(--border-subtle)] accent-[var(--accent-primary)]"
                />
                <span>{key}</span>
              </label>
            ))}
          </div>
        </div>

        {/* Hidden Metadata & Structural Options */}
        <div className="mt-4 border-t border-[var(--border-subtle)] pt-4">
          <p className="text-xs font-semibold text-[var(--text-primary)]">
            Hidden Streams & Structural Sanitization
          </p>
          <div className="mt-2.5 grid gap-2.5 sm:grid-cols-2">
            {[
              {
                key: 'removeCustomInfoFields' as const,
                label: 'Custom Info dictionary properties',
              },
              {
                key: 'removeXmpMetadata' as const,
                label: 'Catalog XMP XML metadata packet',
              },
              {
                key: 'removeObjectMetadataStreams' as const,
                label: 'Object-level /Metadata streams',
              },
              {
                key: 'removePieceInfo' as const,
                label: 'Application private data (/PieceInfo)',
              },
              {
                key: 'removeDocumentIds' as const,
                label: 'Trailer Document /ID & /Prev history pointers',
              },
              {
                key: 'removeEmbeddedAttachments' as const,
                label: 'Embedded files & attachment annotations',
              },
              {
                key: 'removeAnnotations' as const,
                label: 'Page annotations, comments & links (destructive)',
              },
              {
                key: 'removeFormFields' as const,
                label: 'Interactive AcroForm fields (destructive)',
              },
              {
                key: 'removeOutlines' as const,
                label: 'Document bookmarks / outlines',
              },
            ].map((item) => (
              <label
                key={item.key}
                className="inline-flex cursor-pointer items-center gap-2 text-xs text-[var(--text-secondary)]"
              >
                <input
                  type="checkbox"
                  disabled={disabled}
                  checked={options[item.key]}
                  onChange={(e) =>
                    onUpdateOptions({
                      mode: 'custom',
                      [item.key]: e.target.checked,
                    })
                  }
                  className="rounded border-[var(--border-subtle)] accent-[var(--accent-primary)]"
                />
                <span>{item.label}</span>
              </label>
            ))}
          </div>
        </div>

        {/* Selective Attachment Checkboxes when attachments exist */}
        {attachments.length > 0 ? (
          <div className="mt-4 border-t border-[var(--border-subtle)] pt-4">
            <p className="text-xs font-semibold text-[var(--text-primary)]">
              Selective Attachment Removal ({attachments.length} found)
            </p>
            <div className="mt-2 space-y-1.5">
              {attachments.map((att) => (
                <label
                  key={att.id}
                  className="flex cursor-pointer items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs"
                >
                  <span className="flex items-center gap-2 truncate text-[var(--text-primary)]">
                    <input
                      type="checkbox"
                      disabled={disabled}
                      checked={
                        options.removeEmbeddedAttachments &&
                        (options.selectedAttachmentIds.length === 0 ||
                          options.selectedAttachmentIds.includes(att.id))
                      }
                      onChange={() => onToggleAttachment(att.id)}
                      className="rounded border-[var(--border-subtle)] accent-[var(--accent-primary)]"
                    />
                    <span className="truncate font-medium">{att.name}</span>
                  </span>
                  <span className="shrink-0 font-mono-tabular text-[11px] text-[var(--text-muted)]">
                    {att.sizeBytes !== null ? formatFileSize(att.sizeBytes) : '—'}{' '}
                    · {att.sourceLocation}
                  </span>
                </label>
              ))}
            </div>
          </div>
        ) : null}
      </section>

      {/* Live Removal Preview */}
      <section className="surface-card overflow-hidden">
        <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-4 py-3">
          <div>
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
              Removal & Sanitization Preview
            </h3>
            <p className="text-xs text-[var(--text-muted)]">
              Exact items targeted for removal vs preserved page content
            </p>
          </div>
          <span className="font-mono-tabular text-xs font-semibold text-[var(--text-primary)] tabular-nums">
            {preview ? `${preview.totalItemsToRemove} items targeted` : '—'}
          </span>
        </div>

        {preview && preview.items.length > 0 ? (
          <div className="divide-y divide-[var(--border-subtle)]">
            {preview.items.map((item) => (
              <div
                key={item.category}
                className="flex items-start justify-between gap-3 px-4 py-2.5 text-xs"
              >
                <div className="min-w-0">
                  <p className="font-medium text-[var(--text-primary)]">
                    {item.label}
                  </p>
                  <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                    {item.details}
                  </p>
                </div>
                <span
                  className={`shrink-0 font-mono-tabular font-semibold tabular-nums ${
                    item.destructive
                      ? 'text-[var(--warning-fg)]'
                      : 'text-[var(--text-secondary)]'
                  }`}
                >
                  {item.count}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <div className="px-4 py-5 text-xs text-[var(--text-muted)]">
            No matching metadata or hidden objects found for the currently selected removal scope.
          </div>
        )}

        {/* Scope Notice & Redaction Link */}
        <div className="space-y-2 border-t border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 py-3 text-xs">
          {preview?.requiresSignatureConfirmation ? (
            <div className="flex items-start gap-2 text-[var(--warning-fg)]">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                Document is digitally signed. Exporting with metadata removal will invalidate signatures on the exported copy.
              </span>
            </div>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-2 text-[var(--text-secondary)]">
            <span className="inline-flex items-center gap-1.5">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
              <span>
                Metadata sanitization removes document properties and hidden streams — not visible page text or images.
              </span>
            </span>
            <Link
              to="/redact"
              className="inline-flex shrink-0 items-center gap-1 font-medium text-[var(--accent-primary)] hover:underline"
            >
              <span>Open Redact PDF</span>
              <ExternalLink className="h-3 w-3" />
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
};
