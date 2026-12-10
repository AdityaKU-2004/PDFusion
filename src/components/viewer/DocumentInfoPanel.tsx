import React from 'react';
import type { PdfDocumentRecord } from '@/src/types';
import { formatFileSize } from '@/src/utils/format';

interface DocumentInfoPanelProps {
  document: PdfDocumentRecord;
  open: boolean;
}

interface InfoRowProps {
  label: string;
  value: string | null | undefined;
  mono?: boolean;
}

const InfoRow: React.FC<InfoRowProps> = ({ label, value, mono = false }) => {
  const displayValue = value && value.trim().length > 0 ? value : 'Not available';
  const isMissing = displayValue === 'Not available';

  return (
    <div className="space-y-0.5 py-2.5">
      <dt className="text-[11px] font-medium text-[var(--text-muted)]">
        {label}
      </dt>
      <dd
        title={displayValue}
        className={`break-words text-xs ${
          mono ? 'font-mono-tabular' : ''
        } ${
          isMissing
            ? 'italic text-[var(--text-muted)]'
            : 'text-[var(--text-primary)]'
        }`}
      >
        {displayValue}
      </dd>
    </div>
  );
};

export const DocumentInfoPanel: React.FC<DocumentInfoPanelProps> = ({
  document,
  open,
}) => {
  if (!open) return null;

  const { metadata } = document;

  return (
    <aside
      aria-label="Document information"
      className="flex w-[280px] shrink-0 flex-col border-l border-[var(--border-subtle)] bg-[var(--bg-secondary)]"
    >
      <div className="flex h-9 shrink-0 items-center border-b border-[var(--border-subtle)] px-4 text-xs font-medium text-[var(--text-secondary)]">
        Document Information
      </div>

      <div className="flex-1 space-y-6 overflow-y-auto p-4">
        {/* General File Section */}
        <section>
          <h4 className="mb-1 text-xs font-semibold text-[var(--text-primary)]">
            General
          </h4>
          <dl className="divide-y divide-[var(--border-subtle)]">
            <InfoRow label="Document name" value={document.name} />
            <InfoRow label="File type" value={document.fileType} />
            <InfoRow
              label="File size"
              value={formatFileSize(document.sizeBytes)}
              mono
            />
            <InfoRow
              label="Number of pages"
              value={
                document.pageCount > 0 ? String(document.pageCount) : 'Not available'
              }
              mono
            />
            <InfoRow label="File location" value={document.filePath} mono />
          </dl>
        </section>

        {/* PDF Metadata Section */}
        <section className="border-t border-[var(--border-subtle)] pt-4">
          <h4 className="mb-1 text-xs font-semibold text-[var(--text-primary)]">
            PDF Information
          </h4>
          <dl className="divide-y divide-[var(--border-subtle)]">
            <InfoRow label="Title" value={metadata.title} />
            <InfoRow label="Author" value={metadata.author} />
            <InfoRow label="Subject" value={metadata.subject} />
            <InfoRow label="Creator" value={metadata.creator} />
            <InfoRow label="Producer" value={metadata.producer} />
            <InfoRow label="Creation date" value={metadata.creationDate} />
            <InfoRow label="Modification date" value={metadata.modificationDate} />
            <InfoRow label="PDF version" value={metadata.pdfVersion} mono />
          </dl>
        </section>
      </div>
    </aside>
  );
};
