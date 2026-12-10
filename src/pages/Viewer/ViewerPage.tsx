import React from 'react';
import { ArrowLeft, FileText, FolderOpen } from 'lucide-react';
import { Link } from 'react-router-dom';
import { DocumentDropzone } from '@/src/components/document/DocumentDropzone';
import { Button } from '@/src/components/ui/Button';
import { PDFViewer } from '@/src/components/viewer/PDFViewer';
import { useDocumentImport } from '@/src/hooks/useDocumentImport';
import { useDocumentsStore, useViewerStore } from '@/src/stores';
import { formatFileSize, formatShortDate } from '@/src/utils/format';

export const ViewerPage: React.FC = () => {
  const openTabs = useViewerStore((s) => s.openTabs);
  const activeDocId = useViewerStore((s) => s.activeDocId);
  const documents = useDocumentsStore((s) => s.documents);
  const { browseAndImport, openExistingDocument, relinkMissingDocument } =
    useDocumentImport();

  const hasActiveDocument =
    openTabs.length > 0 &&
    Boolean(activeDocId) &&
    documents.some((d) => d.id === activeDocId);

  if (hasActiveDocument) {
    return (
      <div className="h-[calc(100vh-7.5rem)] min-h-[580px]">
        <PDFViewer />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex items-center justify-between gap-4">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to Dashboard</span>
        </Link>

        <Button
          variant="secondary"
          size="sm"
          leftIcon={<FolderOpen className="h-3.5 w-3.5" />}
          onClick={() => void browseAndImport({ openInViewer: true })}
        >
          Browse PDFs
        </Button>
      </div>

      <section className="surface-card surface-glass p-6 sm:p-8">
        <DocumentDropzone
          title="Open a PDF in Document Viewer"
          subtitle="Drop one or multiple PDF documents here, or browse from your computer to inspect pages, thumbnails, and metadata."
          openInViewer
        />
      </section>

      {documents.length > 0 ? (
        <section className="surface-card overflow-hidden">
          <div className="border-b border-[var(--border-subtle)] px-5 py-3.5">
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
              Reopen Recent PDFs
            </h3>
          </div>
          <div className="divide-y divide-[var(--border-subtle)]">
            {documents.slice(0, 6).map((doc) => {
              const isMissing = doc.validationStatus === 'missing';
              return (
                <button
                  key={doc.id}
                  type="button"
                  onClick={() =>
                    void (isMissing
                      ? relinkMissingDocument(doc)
                      : openExistingDocument(doc))
                  }
                  className="flex w-full items-center justify-between gap-4 px-5 py-3 text-left transition-colors hover:bg-[var(--bg-elevated)]/60"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-sm)] bg-[var(--accent-soft)] text-[var(--accent-primary)]">
                      <FileText className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-[var(--text-primary)]">
                        {doc.name}
                      </p>
                      <p className="text-xs text-[var(--text-muted)] tabular-nums">
                        {formatFileSize(doc.sizeBytes)} ·{' '}
                        {doc.pageCount > 0 ? `${doc.pageCount} pages` : 'PDF'} · Opened{' '}
                        {formatShortDate(doc.lastAccessedDate)}
                      </p>
                    </div>
                  </div>

                  <span className="shrink-0 text-xs font-medium text-[var(--accent-primary)]">
                    {isMissing ? 'Locate file' : 'Open'}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      ) : null}
    </div>
  );
};
