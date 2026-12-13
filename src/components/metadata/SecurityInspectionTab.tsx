import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileWarning,
  Lock,
  Paperclip,
  Shield,
  ShieldAlert,
} from 'lucide-react';
import { Button } from '@/src/components/ui/Button';
import type { SecurityInspectionReport } from '@/src/types';
import { formatFileSize } from '@/src/utils/format';

interface SecurityInspectionTabProps {
  report: SecurityInspectionReport | null;
  isInspecting: boolean;
  onUnlockClick: () => void;
  onQueueAllAttachmentsForRemoval: () => void;
}

export const SecurityInspectionTab: React.FC<SecurityInspectionTabProps> = ({
  report,
  isInspecting,
  onUnlockClick,
  onQueueAllAttachmentsForRemoval,
}) => {
  if (isInspecting) {
    return (
      <div className="surface-card p-8 text-center text-sm text-[var(--text-secondary)]">
        Inspecting encryption headers, permissions, digital signatures, attachments, and active triggers...
      </div>
    );
  }

  if (!report) {
    return null;
  }

  const permissionRows: Array<{ label: string; allowed: boolean | null }> = [
    { label: 'Printing', allowed: report.permissions.printAllowed },
    {
      label: 'High-Quality Print',
      allowed: report.permissions.printHighQualityAllowed,
    },
    { label: 'Content Modification', allowed: report.permissions.modifyContentsAllowed },
    { label: 'Copy / Text Extraction', allowed: report.permissions.copyContentAllowed },
    {
      label: 'Annotation Modification',
      allowed: report.permissions.modifyAnnotationsAllowed,
    },
    { label: 'Fill Interactive Forms', allowed: report.permissions.fillFormsAllowed },
    {
      label: 'Accessibility Extraction',
      allowed: report.permissions.accessibilityExtractAllowed,
    },
    { label: 'Page Assembly', allowed: report.permissions.assembleDocumentAllowed },
  ];

  return (
    <div className="space-y-4">
      {/* Passive Inspection Guarantee */}
      <section className="surface-card flex flex-wrap items-center justify-between gap-3 p-4 text-xs">
        <div className="flex items-start gap-2.5 text-[var(--text-secondary)]">
          <Shield className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-primary)]" />
          <span>{report.overallNote}</span>
        </div>
        {report.encrypted && !report.unlocked ? (
          <Button
            variant="primary"
            size="sm"
            leftIcon={<Lock className="h-3.5 w-3.5" />}
            onClick={onUnlockClick}
          >
            Unlock PDF
          </Button>
        ) : null}
      </section>

      {/* Encryption & Permissions Grid */}
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="surface-card p-4">
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">
            Encryption Inspection
          </h3>
          <dl className="mt-3 space-y-2 text-xs">
            <div className="flex items-center justify-between gap-2">
              <dt className="text-[var(--text-muted)]">Encryption Status</dt>
              <dd className="font-medium text-[var(--text-primary)]">
                {report.encryption.encrypted ? 'Encrypted' : 'Unencrypted'}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-[var(--text-muted)]">Algorithm</dt>
              <dd className="font-mono-tabular font-medium text-[var(--text-primary)]">
                {report.encryption.algorithm}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-[var(--text-muted)]">Revision / Version</dt>
              <dd className="font-mono-tabular text-[var(--text-secondary)]">
                {report.encryption.version !== null ||
                report.encryption.revision !== null
                  ? `V${report.encryption.version ?? '—'} · R${report.encryption.revision ?? '—'}`
                  : '—'}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-[var(--text-muted)]">Key Length</dt>
              <dd className="font-mono-tabular text-[var(--text-secondary)]">
                {report.encryption.keyLengthBits
                  ? `${report.encryption.keyLengthBits}-bit`
                  : '—'}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-[var(--text-muted)]">Open Password</dt>
              <dd className="text-[var(--text-secondary)]">
                {report.encryption.requiresPasswordToOpen
                  ? report.encryption.unlockedInSession
                    ? 'Required (unlocked)'
                    : 'Required'
                  : 'Not required'}
              </dd>
            </div>
          </dl>
          <p className="mt-3 border-t border-[var(--border-subtle)] pt-2.5 text-[11px] leading-relaxed text-[var(--text-muted)]">
            {report.encryption.backendCapability}
          </p>
        </section>

        <section className="surface-card p-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
              Declared Permissions
            </h3>
            {report.permissions.pFlagRaw !== null ? (
              <span className="font-mono-tabular text-[11px] text-[var(--text-muted)]">
                /P {report.permissions.pFlagRaw}
              </span>
            ) : null}
          </div>
          <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 text-xs">
            {permissionRows.map((row) => (
              <div
                key={row.label}
                className="flex items-center justify-between gap-1.5"
              >
                <span className="truncate text-[var(--text-secondary)]">
                  {row.label}
                </span>
                <span
                  className={`shrink-0 font-medium ${
                    row.allowed === null
                      ? 'text-[var(--text-muted)]'
                      : row.allowed
                        ? 'text-[var(--success-fg)]'
                        : 'text-[var(--warning-fg)]'
                  }`}
                >
                  {row.allowed === null
                    ? 'Unknown'
                    : row.allowed
                      ? 'Allowed'
                      : 'Restricted'}
                </span>
              </div>
            ))}
          </div>
          <p className="mt-3 border-t border-[var(--border-subtle)] pt-2.5 text-[11px] leading-relaxed text-[var(--text-muted)]">
            {report.permissions.note}
          </p>
        </section>
      </div>

      {/* Digital Signatures */}
      <section className="surface-card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-4 py-3">
          <div>
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
              Digital Signatures
            </h3>
            <p className="text-xs text-[var(--text-muted)]">
              Detected signature fields and `/ByteRange` structures
            </p>
          </div>
          <span className="font-mono-tabular text-xs font-medium text-[var(--text-secondary)] tabular-nums">
            {report.signatures.signatureCount} detected
          </span>
        </div>

        <div className="px-4 py-3 text-xs">
          <div
            className={`flex items-start gap-2 ${
              report.signatures.hasSignatures
                ? 'text-[var(--warning-fg)]'
                : 'text-[var(--text-muted)]'
            }`}
          >
            {report.signatures.hasSignatures ? (
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
            ) : (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--success-fg)]" />
            )}
            <span>{report.signatures.warningMessage}</span>
          </div>

          {report.signatures.signatures.length > 0 ? (
            <div className="mt-3 overflow-x-auto border-t border-[var(--border-subtle)] pt-2">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="text-[11px] text-[var(--text-muted)] uppercase">
                    <th className="py-1.5 pr-3">Field</th>
                    <th className="py-1.5 pr-3">Signer</th>
                    <th className="py-1.5 pr-3">SubFilter</th>
                    <th className="py-1.5">ByteRange</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {report.signatures.signatures.map((sig, idx) => (
                    <tr key={`${sig.fieldName}-${idx}`}>
                      <td className="py-2 pr-3 font-medium text-[var(--text-primary)]">
                        {sig.fieldName}
                        {sig.pageNumber ? ` (p.${sig.pageNumber})` : ''}
                      </td>
                      <td className="py-2 pr-3 text-[var(--text-secondary)]">
                        {sig.signerName ?? 'Not declared'}
                        {sig.reason ? ` · ${sig.reason}` : ''}
                      </td>
                      <td className="py-2 pr-3 font-mono-tabular text-[var(--text-muted)]">
                        {sig.subFilter ?? '—'}
                      </td>
                      <td className="py-2 text-[var(--text-secondary)]">
                        {sig.byteRangeCoversFullFile === null
                          ? 'Unchecked'
                          : sig.byteRangeCoversFullFile
                            ? 'Covers full file'
                            : 'Incremental edit after sig'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </div>
      </section>

      {/* Embedded Attachments */}
      <section className="surface-card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-4 py-3">
          <div className="flex items-center gap-2">
            <Paperclip className="h-4 w-4 text-[var(--text-muted)]" />
            <div>
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                Embedded Files & Attachments
              </h3>
              <p className="text-xs text-[var(--text-muted)]">
                Catalog `/EmbeddedFiles`, `/AF`, and `/FileAttachment` annotations
              </p>
            </div>
          </div>
          {report.attachments.hasAttachments ? (
            <Button
              variant="secondary"
              size="sm"
              onClick={onQueueAllAttachmentsForRemoval}
            >
              Strip Attachments in Removal Tab
            </Button>
          ) : null}
        </div>

        {report.attachments.attachments.length === 0 ? (
          <div className="px-4 py-4 text-xs text-[var(--text-muted)]">
            No embedded attachments found in this PDF.
          </div>
        ) : (
          <div className="divide-y divide-[var(--border-subtle)]">
            {report.attachments.attachments.map((att) => (
              <div
                key={att.id}
                className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-xs"
              >
                <div className="min-w-0">
                  <p className="truncate font-medium text-[var(--text-primary)]">
                    {att.name}
                  </p>
                  <p className="text-[11px] text-[var(--text-muted)]">
                    {att.sourceLocation}
                    {att.pageNumber ? ` · Page ${att.pageNumber}` : ''}
                    {att.mimeType ? ` · ${att.mimeType}` : ''}
                  </p>
                </div>
                <span className="font-mono-tabular text-[var(--text-secondary)]">
                  {att.sizeBytes !== null ? formatFileSize(att.sizeBytes) : 'Unknown size'}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Security & Hidden Content Indicators */}
      <section className="surface-card overflow-hidden">
        <div className="border-b border-[var(--border-subtle)] px-4 py-3">
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">
            Active Content & Hidden Structure Indicators
          </h3>
          <p className="text-xs text-[var(--text-muted)]">
            Passive inspection checks without executing scripts, actions, or external links
          </p>
        </div>

        <div className="divide-y divide-[var(--border-subtle)]">
          {report.indicators.map((ind) => (
            <div
              key={ind.id}
              className="flex items-start justify-between gap-3 px-4 py-2.5 text-xs"
            >
              <div className="flex items-start gap-2.5">
                {ind.detected ? (
                  ind.severity === 'warning' ? (
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--danger-fg)]" />
                  ) : (
                    <FileWarning className="mt-0.5 h-4 w-4 shrink-0 text-[var(--warning-fg)]" />
                  )
                ) : (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--success-fg)]" />
                )}
                <div>
                  <p className="font-medium text-[var(--text-primary)]">
                    {ind.label}
                  </p>
                  <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                    {ind.summary}
                  </p>
                </div>
              </div>
              <span className="shrink-0 font-mono-tabular text-[11px] text-[var(--text-secondary)] tabular-nums">
                {ind.detected ? `${ind.count} found` : 'Clear'}
              </span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
