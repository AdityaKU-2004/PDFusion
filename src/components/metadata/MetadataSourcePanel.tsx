import React from 'react';
import {
  FileText,
  FolderOpen,
  Lock,
  LockOpen,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import { Button } from '@/src/components/ui/Button';
import type {
  MetadataWorkspaceDocument,
  PdfDocumentRecord,
  PdfMetadataInspection,
  SecurityInspectionReport,
} from '@/src/types';
import { formatFileSize } from '@/src/utils/format';

interface MetadataSourcePanelProps {
  selectedDocument: MetadataWorkspaceDocument | null;
  metadataInspection: PdfMetadataInspection | null;
  securityReport: SecurityInspectionReport | null;
  recentLibraryDocs: PdfDocumentRecord[];
  isProcessing: boolean;
  isInspecting: boolean;
  osDropActive: boolean;
  onBrowsePdf: () => void;
  onSelectLibraryDoc: (doc: PdfDocumentRecord) => void;
  onRemoveDocument: () => void;
  onUnlockClick: () => void;
  onBrowserFilesDropped: (files: File[]) => void;
}

export const MetadataSourcePanel: React.FC<MetadataSourcePanelProps> = ({
  selectedDocument,
  metadataInspection,
  securityReport,
  recentLibraryDocs,
  isProcessing,
  isInspecting,
  osDropActive,
  onBrowsePdf,
  onSelectLibraryDoc,
  onRemoveDocument,
  onUnlockClick,
  onBrowserFilesDropped,
}) => {
  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const files = Array.from(e.dataTransfer.files).filter((f) =>
      f.name.toLowerCase().endsWith('.pdf')
    );
    if (files.length > 0) {
      onBrowserFilesDropped(files);
    }
  };

  const infoCount =
    (metadataInspection?.standardFields.filter((f) => Boolean(f.infoValue))
      .length ?? 0) + (metadataInspection?.customFields.length ?? 0);
  const xmpCount = metadataInspection?.xmpProperties.length ?? 0;
  const attachmentCount = securityReport?.attachments.attachmentCount ?? 0;
  const signatureCount = securityReport?.signatures.signatureCount ?? 0;

  return (
    <aside className="flex flex-col gap-4">
      {/* Selection Dropzone / Active File */}
      <section
        onDragOver={handleDragOver}
        onDrop={handleDrop}
        className={`surface-card p-4 transition-colors ${
          osDropActive
            ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]'
            : ''
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-semibold tracking-wide text-[var(--text-secondary)] uppercase">
            Source Document
          </h3>
          {selectedDocument ? (
            <button
              type="button"
              disabled={isProcessing}
              onClick={onRemoveDocument}
              title="Remove selected PDF from workspace"
              className="inline-flex items-center gap-1 text-xs font-medium text-[var(--text-muted)] transition-colors hover:text-[var(--danger-fg)] disabled:opacity-50"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Remove</span>
            </button>
          ) : null}
        </div>

        {!selectedDocument ? (
          <div className="mt-3 rounded-[var(--radius-md)] border border-dashed border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-5 text-center">
            <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-[var(--radius-md)] bg-[var(--accent-soft)] text-[var(--accent-primary)]">
              <UploadCloud className="h-5 w-5" />
            </div>
            <p className="mt-3 text-sm font-medium text-[var(--text-primary)]">
              Drop a PDF to inspect
            </p>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              Inspect metadata, XMP streams, encryption, signatures, and hidden objects locally.
            </p>
            <div className="mt-4 flex justify-center">
              <Button
                variant="primary"
                size="sm"
                leftIcon={<FolderOpen className="h-3.5 w-3.5" />}
                onClick={onBrowsePdf}
                disabled={isProcessing}
              >
                Browse PDF
              </Button>
            </div>
          </div>
        ) : (
          <div className="mt-3 space-y-3">
            <div className="flex items-start gap-3">
              <div className="flex h-20 w-14 shrink-0 items-center justify-center overflow-hidden rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)]">
                {selectedDocument.thumbnailDataUrl ? (
                  <img
                    src={selectedDocument.thumbnailDataUrl}
                    alt={`${selectedDocument.fileName} thumbnail`}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <FileText className="h-6 w-6 text-[var(--text-muted)]" />
                )}
              </div>

              <div className="min-w-0 flex-1 space-y-1">
                <p
                  title={selectedDocument.fileName}
                  className="truncate text-sm font-semibold text-[var(--text-primary)]"
                >
                  {selectedDocument.fileName}
                </p>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[var(--text-secondary)] tabular-nums">
                  <span className="font-mono-tabular">
                    {formatFileSize(selectedDocument.sizeBytes)}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {selectedDocument.pageCount || '—'}{' '}
                    {selectedDocument.pageCount === 1 ? 'page' : 'pages'}
                  </span>
                  {metadataInspection?.pdfVersion ? (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>PDF {metadataInspection.pdfVersion}</span>
                    </>
                  ) : null}
                </div>
                <p
                  title={selectedDocument.filePath}
                  className="truncate font-mono-tabular text-[11px] text-[var(--text-muted)]"
                >
                  {selectedDocument.filePath}
                </p>
              </div>
            </div>

            {/* Encryption / Unlock Line */}
            <div className="flex items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs">
              <div className="flex items-center gap-2">
                {selectedDocument.encrypted && !selectedDocument.unlocked ? (
                  <Lock className="h-3.5 w-3.5 text-[var(--warning-fg)]" />
                ) : (
                  <LockOpen className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                )}
                <span className="text-[var(--text-secondary)]">
                  {selectedDocument.encrypted
                    ? selectedDocument.unlocked
                      ? 'Encrypted · Unlocked in memory'
                      : 'Encrypted · Password required'
                    : 'Unencrypted PDF'}
                </span>
              </div>
              {selectedDocument.encrypted && !selectedDocument.unlocked ? (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={onUnlockClick}
                  disabled={isProcessing}
                >
                  Unlock
                </Button>
              ) : null}
            </div>

            {/* Inspection Counts Summary */}
            <div className="grid grid-cols-2 gap-2 border-t border-[var(--border-subtle)] pt-3 text-xs tabular-nums">
              <div>
                <p className="text-[11px] text-[var(--text-muted)]">Info Fields</p>
                <p className="font-mono-tabular font-semibold text-[var(--text-primary)]">
                  {isInspecting ? '...' : infoCount}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-[var(--text-muted)]">XMP Tags</p>
                <p className="font-mono-tabular font-semibold text-[var(--text-primary)]">
                  {isInspecting ? '...' : xmpCount}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-[var(--text-muted)]">Attachments</p>
                <p className="font-mono-tabular font-semibold text-[var(--text-primary)]">
                  {isInspecting ? '...' : attachmentCount}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-[var(--text-muted)]">Signatures</p>
                <p className="font-mono-tabular font-semibold text-[var(--text-primary)]">
                  {isInspecting ? '...' : signatureCount}
                </p>
              </div>
            </div>

            <div className="pt-1">
              <Button
                variant="secondary"
                size="sm"
                className="w-full"
                leftIcon={<FolderOpen className="h-3.5 w-3.5" />}
                onClick={onBrowsePdf}
                disabled={isProcessing}
              >
                Choose Different PDF
              </Button>
            </div>
          </div>
        )}
      </section>

      {/* Recent PDFs Picker */}
      {recentLibraryDocs.length > 0 ? (
        <section className="surface-card p-4">
          <h3 className="text-xs font-semibold tracking-wide text-[var(--text-secondary)] uppercase">
            Recent PDFs
          </h3>
          <div className="mt-2.5 max-h-64 divide-y divide-[var(--border-subtle)] overflow-y-auto">
            {recentLibraryDocs.slice(0, 8).map((doc) => {
              const isSelected = selectedDocument?.documentId === doc.id;
              return (
                <button
                  key={doc.id}
                  type="button"
                  disabled={isProcessing}
                  onClick={() => onSelectLibraryDoc(doc)}
                  className={`flex w-full items-center justify-between gap-2 py-2 text-left transition-colors hover:text-[var(--accent-primary)] disabled:opacity-50 ${
                    isSelected
                      ? 'font-semibold text-[var(--accent-primary)]'
                      : 'text-[var(--text-primary)]'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs">{doc.name}</p>
                    <p className="mt-0.5 text-[11px] text-[var(--text-muted)] tabular-nums">
                      {formatFileSize(doc.sizeBytes)} · {doc.pageCount || '—'}p
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      ) : null}
    </aside>
  );
};
