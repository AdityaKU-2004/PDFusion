import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Eye,
  FolderSearch,
  KeyRound,
  Save,
  ShieldCheck,
  Sparkles,
  Trash2,
  XCircle,
} from 'lucide-react';
import { Button } from '@/src/components/ui/Button';
import type {
  MetadataExportResult,
  MetadataOperationKind,
  MetadataProgressEvent,
  MetadataRemovalPreview,
  MetadataWorkspaceDocument,
  SecurityInspectionReport,
} from '@/src/types';
import { formatFileSize } from '@/src/utils/format';

interface MetadataActionsPanelProps {
  selectedDocument: MetadataWorkspaceDocument | null;
  securityReport: SecurityInspectionReport | null;
  removalPreview: MetadataRemovalPreview | null;
  customOutputName: string;
  overwriteConfirmed: boolean;
  isProcessing: boolean;
  progress: MetadataProgressEvent | null;
  lastResult: MetadataExportResult | null;
  operationError: string | null;
  hasUnsavedEditError: string | null;
  onOutputNameChange: (name: string) => void;
  onToggleOverwrite: (overwrite: boolean) => void;
  onTriggerExport: (operation: MetadataOperationKind) => void;
  onCancelProcessing: () => void;
  onPreviewResult: (result: MetadataExportResult) => void;
  onOpenResultInViewer: (result: MetadataExportResult) => void;
  onShowInFolder: (outputPath: string) => void;
  onClearPasswords: () => void;
}

export const MetadataActionsPanel: React.FC<MetadataActionsPanelProps> = ({
  selectedDocument,
  securityReport,
  removalPreview,
  customOutputName,
  overwriteConfirmed,
  isProcessing,
  progress,
  lastResult,
  operationError,
  hasUnsavedEditError,
  onOutputNameChange,
  onToggleOverwrite,
  onTriggerExport,
  onCancelProcessing,
  onPreviewResult,
  onOpenResultInViewer,
  onShowInFolder,
  onClearPasswords,
}) => {
  const canOperate =
    Boolean(selectedDocument) &&
    Boolean(selectedDocument?.unlocked) &&
    !isProcessing;
  const hasSignatures = Boolean(securityReport?.signatures.hasSignatures);

  return (
    <aside className="flex flex-col gap-4">
      {/* Export Actions Card */}
      <section className="surface-card space-y-4 p-4">
        <div>
          <h3 className="text-xs font-semibold tracking-wide text-[var(--text-secondary)] uppercase">
            Actions & Safe Export
          </h3>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            Original documents are never overwritten. Every export creates a verified new PDF.
          </p>
        </div>

        {/* Output Filename */}
        <div className="space-y-1.5">
          <label
            htmlFor="metadata-output-name"
            className="block text-xs font-medium text-[var(--text-secondary)]"
          >
            Default Output Filename
          </label>
          <input
            id="metadata-output-name"
            type="text"
            disabled={!selectedDocument || isProcessing}
            value={customOutputName}
            onChange={(e) => onOutputNameChange(e.target.value)}
            placeholder="Document_Sanitized.pdf"
            className="h-9 w-full rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 font-mono-tabular text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none disabled:opacity-50"
          />
          <label className="inline-flex cursor-pointer items-center gap-2 pt-1 text-[11px] text-[var(--text-secondary)]">
            <input
              type="checkbox"
              disabled={!selectedDocument || isProcessing}
              checked={overwriteConfirmed}
              onChange={(e) => onToggleOverwrite(e.target.checked)}
              className="rounded border-[var(--border-subtle)] accent-[var(--accent-primary)]"
            />
            <span>Allow replacing destination file if chosen path exists</span>
          </label>
        </div>

        {hasSignatures ? (
          <div className="rounded-[var(--radius-sm)] border border-[var(--warning-fg)]/35 bg-[var(--warning-bg)]/40 p-2.5 text-[11px] text-[var(--warning-fg)]">
            <p className="font-semibold">Digital signature present</p>
            <p className="mt-0.5 leading-relaxed">
              Exporting edited or sanitized copies requires explicit confirmation because changes invalidate existing signatures.
            </p>
          </div>
        ) : null}

        {/* Action Buttons */}
        <div className="space-y-2 pt-1">
          <Button
            variant="primary"
            size="md"
            className="w-full"
            leftIcon={<Sparkles className="h-4 w-4" />}
            disabled={!canOperate}
            onClick={() => onTriggerExport('sanitize_pdf')}
          >
            Sanitize & Export PDF
          </Button>

          <Button
            variant="secondary"
            size="sm"
            className="w-full"
            leftIcon={<Save className="h-3.5 w-3.5" />}
            disabled={!canOperate || Boolean(hasUnsavedEditError)}
            onClick={() => onTriggerExport('edit_metadata')}
          >
            Export Edited Metadata
          </Button>

          <Button
            variant="secondary"
            size="sm"
            className="w-full"
            leftIcon={<Trash2 className="h-3.5 w-3.5" />}
            disabled={!canOperate}
            onClick={() => onTriggerExport('remove_metadata')}
          >
            Remove Metadata Only
          </Button>
        </div>

        {selectedDocument?.sessionPassword ? (
          <div className="border-t border-[var(--border-subtle)] pt-3">
            <Button
              variant="ghost"
              size="sm"
              className="w-full"
              leftIcon={<KeyRound className="h-3.5 w-3.5" />}
              disabled={isProcessing}
              onClick={onClearPasswords}
            >
              Clear Session Password
            </Button>
          </div>
        ) : null}

        {removalPreview ? (
          <div className="border-t border-[var(--border-subtle)] pt-3 text-[11px] text-[var(--text-muted)] tabular-nums">
            <p>
              Targeted for removal:{' '}
              <span className="font-semibold text-[var(--text-primary)]">
                {removalPreview.totalItemsToRemove} item(s)
              </span>
            </p>
          </div>
        ) : null}
      </section>

      {/* 6-Stage Progress Card */}
      {isProcessing ? (
        <section className="surface-card space-y-3 p-4">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-[var(--text-primary)]">
              {progress
                ? `Stage ${progress.stageIndex}/${progress.totalStages}`
                : 'Starting...'}
            </span>
            <span className="font-mono-tabular text-[var(--accent-primary)] tabular-nums">
              {progress ? `${progress.percent}%` : '0%'}
            </span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-elevated)]">
            <div
              className="h-full bg-[var(--accent-primary)] transition-all duration-200"
              style={{ width: `${progress?.percent ?? 8}%` }}
            />
          </div>
          <p className="text-xs text-[var(--text-secondary)]">
            {progress?.message ?? 'Preparing local PDF processing...'}
          </p>
          {!progress || progress.cancellable ? (
            <Button
              variant="secondary"
              size="sm"
              className="w-full"
              leftIcon={<XCircle className="h-3.5 w-3.5" />}
              onClick={onCancelProcessing}
            >
              Cancel Operation
            </Button>
          ) : null}
        </section>
      ) : null}

      {/* Error Message */}
      {operationError && !isProcessing ? (
        <section className="surface-card p-4 text-xs">
          <div className="flex items-start gap-2.5 text-[var(--danger-fg)]">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              <p className="font-semibold">Operation did not complete</p>
              <p className="mt-1 leading-relaxed text-[var(--text-secondary)]">
                {operationError}
              </p>
            </div>
          </div>
        </section>
      ) : null}

      {/* Verified Result Summary Card */}
      {lastResult && lastResult.status === 'completed' ? (
        <section className="surface-card space-y-3 p-4">
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--success-fg)]" />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-[var(--text-primary)]">
                Export Verified & Saved
              </p>
              <p
                title={lastResult.outputName}
                className="mt-0.5 truncate font-mono-tabular text-[11px] text-[var(--text-secondary)]"
              >
                {lastResult.outputName}
              </p>
            </div>
          </div>

          <dl className="space-y-1.5 border-t border-[var(--border-subtle)] pt-2.5 text-xs tabular-nums">
            <div className="flex items-center justify-between gap-2">
              <dt className="text-[var(--text-muted)]">File Size</dt>
              <dd className="font-mono-tabular text-[var(--text-primary)]">
                {formatFileSize(lastResult.originalSizeBytes)} →{' '}
                {formatFileSize(lastResult.outputSizeBytes)}
              </dd>
            </div>
            {lastResult.validation ? (
              <>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-[var(--text-muted)]">Pages Verified</dt>
                  <dd className="font-mono-tabular text-[var(--success-fg)]">
                    {lastResult.validation.actualPages}/
                    {lastResult.validation.expectedPages}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-[var(--text-muted)]">Remaining Info</dt>
                  <dd className="font-mono-tabular text-[var(--text-secondary)]">
                    {lastResult.validation.remainingMetadataCount} key(s)
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-[var(--text-muted)]">XMP Stream</dt>
                  <dd className="text-[var(--text-secondary)]">
                    {lastResult.validation.remainingXmpPresent
                      ? 'Present'
                      : 'Removed'}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-[var(--text-muted)]">Render Check</dt>
                  <dd className="inline-flex items-center gap-1 font-medium text-[var(--success-fg)]">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    <span>
                      {lastResult.validation.pdfJsRenderVerified
                        ? 'PDF.js Passed'
                        : 'Structurally Verified'}
                    </span>
                  </dd>
                </div>
              </>
            ) : null}
          </dl>

          <div className="grid grid-cols-2 gap-2 pt-1">
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<Eye className="h-3.5 w-3.5" />}
              onClick={() => onPreviewResult(lastResult)}
            >
              Preview
            </Button>
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<ExternalLink className="h-3.5 w-3.5" />}
              onClick={() => onOpenResultInViewer(lastResult)}
            >
              Viewer
            </Button>
          </div>
          <Button
            variant="ghost"
            size="sm"
            className="w-full"
            leftIcon={<FolderSearch className="h-3.5 w-3.5" />}
            onClick={() => onShowInFolder(lastResult.outputPath)}
          >
            Show in Folder
          </Button>
        </section>
      ) : null}
    </aside>
  );
};
