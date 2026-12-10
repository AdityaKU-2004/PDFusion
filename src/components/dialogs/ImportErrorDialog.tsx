import React from 'react';
import { AlertCircle, X } from 'lucide-react';
import { Button } from '@/src/components/ui/Button';
import type { PdfImportError } from '@/src/types';

interface ImportErrorDialogProps {
  errors: PdfImportError[];
  onClose: () => void;
}

export const ImportErrorDialog: React.FC<ImportErrorDialogProps> = ({
  errors,
  onClose,
}) => {
  if (errors.length === 0) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="import-error-dialog-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]"
    >
      <div className="w-full max-w-lg rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-card)] p-6 shadow-[var(--shadow-elevated)]">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-red-500/10 text-[var(--danger-fg)]">
              <AlertCircle className="h-5 w-5" />
            </div>
            <div>
              <h2
                id="import-error-dialog-title"
                className="text-base font-semibold text-[var(--text-primary)]"
              >
                Unable to Import {errors.length === 1 ? 'Document' : `${errors.length} Documents`}
              </h2>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                The following files failed PDF validation and were skipped safely.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close error summary"
            className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <ul className="mt-4 max-h-64 divide-y divide-[var(--border-subtle)] overflow-y-auto rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/45">
          {errors.map((err) => (
            <li key={err.id} className="px-3.5 py-3 text-xs">
              <p className="truncate font-semibold text-[var(--text-primary)]">
                {err.fileName}
              </p>
              <p className="mt-0.5 leading-relaxed text-[var(--text-secondary)]">
                {err.reason}
              </p>
            </li>
          ))}
        </ul>

        <div className="mt-5 flex justify-end">
          <Button variant="primary" size="sm" onClick={onClose}>
            Dismiss
          </Button>
        </div>
      </div>
    </div>
  );
};
