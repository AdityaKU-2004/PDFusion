import React, { useEffect, useState } from 'react';
import { AlertTriangle, ShieldAlert } from 'lucide-react';
import { Button } from '@/src/components/ui/Button';
import type {
  MetadataOperationKind,
  MetadataRemovalPreview,
} from '@/src/types';

interface MetadataConfirmModalProps {
  open: boolean;
  operation: MetadataOperationKind | null;
  fileName: string;
  hasSignatures: boolean;
  preview: MetadataRemovalPreview | null;
  onConfirm: (confirmSignedModification: boolean) => void;
  onCancel: () => void;
}

export const MetadataConfirmModal: React.FC<MetadataConfirmModalProps> = ({
  open,
  operation,
  fileName,
  hasSignatures,
  preview,
  onConfirm,
  onCancel,
}) => {
  const [signedChecked, setSignedChecked] = useState(false);

  useEffect(() => {
    if (open) {
      setSignedChecked(false);
    }
  }, [open, operation]);

  if (!open || !operation) return null;

  const title =
    operation === 'edit_metadata'
      ? 'Confirm Signed Metadata Export'
      : operation === 'remove_metadata'
        ? 'Confirm Metadata Removal'
        : 'Confirm PDF Sanitization';

  const canProceed = !hasSignatures || signedChecked;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="metadata-confirm-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]"
    >
      <div className="w-full max-w-lg rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-card)] p-6 shadow-[var(--shadow-elevated)]">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-[var(--warning-bg)] text-[var(--warning-fg)]">
            {hasSignatures ? (
              <ShieldAlert className="h-5 w-5" />
            ) : (
              <AlertTriangle className="h-5 w-5" />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <h2
              id="metadata-confirm-title"
              className="text-base font-semibold text-[var(--text-primary)]"
            >
              {title}
            </h2>
            <p className="mt-1 truncate text-xs text-[var(--text-secondary)]">
              Target document: <span className="font-medium">{fileName}</span>
            </p>
          </div>
        </div>

        <div className="mt-4 space-y-3 text-xs text-[var(--text-secondary)]">
          {preview && preview.items.length > 0 && operation !== 'edit_metadata' ? (
            <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3">
              <p className="font-semibold text-[var(--text-primary)]">
                Items scheduled for removal ({preview.totalItemsToRemove}):
              </p>
              <ul className="mt-1.5 space-y-1">
                {preview.items.map((item) => (
                  <li
                    key={item.category}
                    className="flex items-center justify-between gap-2"
                  >
                    <span>{item.label}</span>
                    <span className="font-mono-tabular font-medium text-[var(--text-primary)]">
                      {item.count}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          <p className="leading-relaxed">
            Your original PDF on disk remains unchanged. PDFusion writes all modifications to a new destination PDF file you select.
          </p>

          {hasSignatures ? (
            <label className="flex cursor-pointer items-start gap-2.5 rounded-[var(--radius-md)] border border-[var(--warning-fg)]/40 bg-[var(--warning-bg)]/50 p-3 text-[var(--warning-fg)]">
              <input
                type="checkbox"
                checked={signedChecked}
                onChange={(e) => setSignedChecked(e.target.checked)}
                className="mt-0.5 rounded border-[var(--border-subtle)] accent-[var(--accent-primary)]"
              />
              <span className="leading-relaxed">
                I understand this PDF contains digital signature structures, and exporting a modified or sanitized copy will invalidate those digital signatures on the new file.
              </span>
            </label>
          ) : null}
        </div>

        <div className="mt-6 flex items-center justify-end gap-2">
          <Button variant="secondary" size="sm" onClick={onCancel}>
            Cancel
          </Button>
          <Button
            variant="primary"
            size="sm"
            disabled={!canProceed}
            onClick={() => onConfirm(signedChecked)}
          >
            Choose Output & Export
          </Button>
        </div>
      </div>
    </div>
  );
};
