import React from 'react';
import { AlertTriangle, CheckCircle2, Info } from 'lucide-react';
import type { PdfMetadataInspection } from '@/src/types';

interface MetadataInspectorTabProps {
  inspection: PdfMetadataInspection | null;
  isInspecting: boolean;
  error: string | null;
  onJumpToEdit: () => void;
  onJumpToRemove: () => void;
}

export const MetadataInspectorTab: React.FC<MetadataInspectorTabProps> = ({
  inspection,
  isInspecting,
  error,
  onJumpToEdit,
  onJumpToRemove,
}) => {
  if (isInspecting) {
    return (
      <div className="surface-card p-8 text-center text-sm text-[var(--text-secondary)]">
        Inspecting PDF Info dictionary, XMP XML stream, and object metadata...
      </div>
    );
  }

  if (error) {
    return (
      <div className="surface-card p-6">
        <div className="flex items-start gap-3">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[var(--danger-fg)]" />
          <div>
            <p className="text-sm font-semibold text-[var(--text-primary)]">
              Metadata inspection failed
            </p>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">{error}</p>
          </div>
        </div>
      </div>
    );
  }

  if (!inspection) {
    return null;
  }

  return (
    <div className="space-y-4">
      {/* Diagnostics & Conflict Summary */}
      {inspection.conflicts.length > 0 || inspection.warnings.length > 0 ? (
        <section className="surface-card space-y-2 p-4">
          {inspection.conflicts.map((conflict) => (
            <div
              key={`${conflict.field}-${conflict.infoValue}`}
              className="flex items-start gap-2.5 text-xs text-[var(--warning-fg)]"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <p>
                <span className="font-semibold">Metadata Conflict:</span>{' '}
                {conflict.message}
              </p>
            </div>
          ))}
          {inspection.warnings.map((w, idx) => (
            <div
              key={idx}
              className="flex items-start gap-2.5 text-xs text-[var(--text-secondary)]"
            >
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-primary)]" />
              <p>{w}</p>
            </div>
          ))}
        </section>
      ) : (
        <section className="surface-card flex items-center justify-between gap-3 p-4 text-xs">
          <div className="flex items-center gap-2 text-[var(--success-fg)]">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>
              No Info vs XMP metadata conflicts detected across inspected fields.
            </span>
          </div>
          <div className="flex items-center gap-3 text-[var(--text-secondary)] tabular-nums">
            <span>
              XMP: {inspection.hasXmpMetadata ? `${inspection.xmpBytesCount} B` : 'None'}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Doc ID: {inspection.documentIdPresent ? 'Present' : 'Absent'}
            </span>
          </div>
        </section>
      )}

      {/* Standard PDF Metadata Table */}
      <section className="surface-card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-4 py-3">
          <div>
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
              Standard PDF Metadata
            </h3>
            <p className="text-xs text-[var(--text-muted)]">
              Document Information Dictionary & synchronized XMP fields
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <button
              type="button"
              onClick={onJumpToEdit}
              className="font-medium text-[var(--accent-primary)] hover:underline"
            >
              Edit Fields
            </button>
            <span className="text-[var(--text-muted)]">·</span>
            <button
              type="button"
              onClick={onJumpToRemove}
              className="font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:underline"
            >
              Strip Metadata
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[11px] font-semibold tracking-wide text-[var(--text-muted)] uppercase">
                <th className="px-4 py-2.5">Property</th>
                <th className="px-4 py-2.5">Current Value</th>
                <th className="px-4 py-2.5">Source</th>
                <th className="px-4 py-2.5 text-right">Capabilities</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {inspection.standardFields.map((field) => (
                <tr key={field.key} className="align-top">
                  <td className="px-4 py-2.5 font-medium whitespace-nowrap text-[var(--text-primary)]">
                    <div>{field.label}</div>
                    {field.sensitiveHint && field.displayValue ? (
                      <div className="mt-0.5 text-[11px] font-normal text-[var(--warning-fg)]">
                        Identifying property
                      </div>
                    ) : null}
                  </td>
                  <td className="max-w-xs px-4 py-2.5 text-[var(--text-secondary)] break-words">
                    {field.displayValue ? (
                      <span>{field.displayValue}</span>
                    ) : (
                      <span className="text-[var(--text-muted)] italic">
                        Not set
                      </span>
                    )}
                    {field.hasConflict && field.conflictDetail ? (
                      <p className="mt-1 text-[11px] text-[var(--warning-fg)]">
                        {field.conflictDetail}
                      </p>
                    ) : null}
                  </td>
                  <td className="px-4 py-2.5 whitespace-nowrap text-[var(--text-muted)]">
                    {field.displayValue ? field.source : '—'}
                  </td>
                  <td className="px-4 py-2.5 text-right whitespace-nowrap text-[var(--text-muted)]">
                    {field.editable ? 'Editable' : 'Read-only'} ·{' '}
                    {field.removable ? 'Removable' : 'Fixed'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Custom Info Properties */}
      <section className="surface-card overflow-hidden">
        <div className="border-b border-[var(--border-subtle)] px-4 py-3">
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">
            Custom Info Properties
          </h3>
          <p className="text-xs text-[var(--text-muted)]">
            Non-standard keys found inside the PDF trailer Info dictionary
          </p>
        </div>

        {inspection.customFields.length === 0 ? (
          <div className="px-4 py-5 text-xs text-[var(--text-muted)]">
            No custom Info dictionary keys detected.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[11px] font-semibold tracking-wide text-[var(--text-muted)] uppercase">
                  <th className="px-4 py-2">Key</th>
                  <th className="px-4 py-2">Value</th>
                  <th className="px-4 py-2 text-right">Source</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {inspection.customFields.map((item) => (
                  <tr key={item.key}>
                    <td className="px-4 py-2 font-mono-tabular font-medium text-[var(--text-primary)]">
                      {item.key}
                    </td>
                    <td className="px-4 py-2 text-[var(--text-secondary)] break-words">
                      {item.displayValue ?? '—'}
                    </td>
                    <td className="px-4 py-2 text-right text-[var(--text-muted)]">
                      {item.source}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* XMP Metadata Stream Table */}
      <section className="surface-card overflow-hidden">
        <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-4 py-3">
          <div>
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
              Embedded XMP Metadata Stream
            </h3>
            <p className="text-xs text-[var(--text-muted)]">
              XML RDF namespaces (`dc:`, `xmp:`, `pdf:`, `xmpMM:`, `pdfaid:`)
            </p>
          </div>
          <span className="font-mono-tabular text-xs text-[var(--text-muted)] tabular-nums">
            {inspection.hasXmpMetadata
              ? `${inspection.xmpProperties.length} properties · ${inspection.xmpBytesCount} B`
              : 'Not present'}
          </span>
        </div>

        {inspection.xmpProperties.length === 0 ? (
          <div className="px-4 py-5 text-xs text-[var(--text-muted)]">
            No embedded Catalog XMP properties found.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[11px] font-semibold tracking-wide text-[var(--text-muted)] uppercase">
                  <th className="px-4 py-2">Tag</th>
                  <th className="px-4 py-2">Value</th>
                  <th className="px-4 py-2 text-right">Disposition</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {inspection.xmpProperties.map((prop) => (
                  <tr key={`${prop.prefix}:${prop.property}`}>
                    <td className="px-4 py-2 font-mono-tabular whitespace-nowrap text-[var(--text-primary)]">
                      {prop.prefix}:{prop.property}
                    </td>
                    <td className="px-4 py-2 text-[var(--text-secondary)] break-words">
                      {prop.value}
                    </td>
                    <td className="px-4 py-2 text-right whitespace-nowrap text-[var(--text-muted)]">
                      {prop.editable ? 'Editable' : 'Read-only'} · Removable
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
