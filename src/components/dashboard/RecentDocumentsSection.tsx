import React, { useMemo, useState } from 'react';
import { ArrowDownUp, FolderOpen, Search } from 'lucide-react';
import { DocumentList } from '@/src/components/document/DocumentList';
import { Button } from '@/src/components/ui/Button';
import { ConfirmModal } from '@/src/components/ui/ConfirmModal';
import { useDocumentImport } from '@/src/hooks/useDocumentImport';
import {
  useDocumentsStore,
  usePreferencesStore,
  useUIStore,
} from '@/src/stores';
import type { DocumentSortField, PdfDocumentRecord } from '@/src/types';

export const RecentDocumentsSection: React.FC = () => {
  const { browseAndImport, openExistingDocument, relinkMissingDocument } =
    useDocumentImport();

  const documents = useDocumentsStore((s) => s.documents);
  const searchQuery = useDocumentsStore((s) => s.searchQuery);
  const sortField = useDocumentsStore((s) => s.sortField);
  const sortDirection = useDocumentsStore((s) => s.sortDirection);
  const setSearchQuery = useDocumentsStore((s) => s.setSearchQuery);
  const setSortField = useDocumentsStore((s) => s.setSortField);
  const setSortDirection = useDocumentsStore((s) => s.setSortDirection);
  const toggleStarDocument = useDocumentsStore((s) => s.toggleStarDocument);
  const removeDocument = useDocumentsStore((s) => s.removeDocument);

  const confirmBeforeDeleting = usePreferencesStore(
    (s) => s.confirmBeforeDeleting
  );
  const showToast = useUIStore((s) => s.showToast);
  const pendingDeleteDocId = useUIStore((s) => s.pendingDeleteDocId);
  const setPendingDeleteDocId = useUIStore((s) => s.setPendingDeleteDocId);

  const [showAll, setShowAll] = useState(false);

  const filteredAndSorted = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    const filtered = query
      ? documents.filter(
          (doc) =>
            doc.name.toLowerCase().includes(query) ||
            doc.filePath.toLowerCase().includes(query) ||
            (doc.metadata.title ?? '').toLowerCase().includes(query) ||
            (doc.metadata.author ?? '').toLowerCase().includes(query)
        )
      : documents;

    return [...filtered].sort((a, b) => {
      let comparison = 0;
      if (sortField === 'name') {
        comparison = a.name.localeCompare(b.name);
      } else if (sortField === 'sizeBytes') {
        comparison = a.sizeBytes - b.sizeBytes;
      } else if (sortField === 'pageCount') {
        comparison = a.pageCount - b.pageCount;
      } else if (sortField === 'importDate') {
        comparison =
          new Date(a.importDate).getTime() - new Date(b.importDate).getTime();
      } else {
        comparison =
          new Date(a.lastAccessedDate).getTime() -
          new Date(b.lastAccessedDate).getTime();
      }
      return sortDirection === 'asc' ? comparison : -comparison;
    });
  }, [documents, searchQuery, sortField, sortDirection]);

  const visibleDocuments = showAll
    ? filteredAndSorted
    : filteredAndSorted.slice(0, 5);

  const handleRequestDelete = (doc: PdfDocumentRecord) => {
    if (confirmBeforeDeleting) {
      setPendingDeleteDocId(doc.id);
    } else {
      removeDocument(doc.id);
      showToast(`Removed "${doc.name}" from recent documents.`, 'info');
    }
  };

  const handleCopyPath = async (doc: PdfDocumentRecord) => {
    try {
      await navigator.clipboard.writeText(doc.filePath);
      showToast('Copied file path to clipboard.', 'success');
    } catch {
      showToast(`File location: ${doc.filePath}`, 'info');
    }
  };

  const pendingDeleteDoc = documents.find((d) => d.id === pendingDeleteDocId);

  return (
    <section aria-labelledby="recent-docs-heading" className="space-y-3">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3
            id="recent-docs-heading"
            className="text-sm font-semibold text-[var(--text-primary)]"
          >
            Recent Documents
          </h3>
          <p className="text-xs text-[var(--text-muted)]">
            Click any document to open it in the PDF viewer, or drop files anywhere to import
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            leftIcon={<FolderOpen className="h-3.5 w-3.5" />}
            onClick={() => void browseAndImport({ openInViewer: true })}
          >
            Import PDFs
          </Button>
          {filteredAndSorted.length > 5 ? (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setShowAll((prev) => !prev)}
            >
              {showAll ? 'Show less' : `View all (${filteredAndSorted.length})`}
            </Button>
          ) : null}
        </div>
      </div>

      {/* Search and Sort Controls */}
      <div className="surface-card overflow-visible">
        <div className="flex flex-col gap-3 border-b border-[var(--border-subtle)] p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1 sm:max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search imported PDFs..."
              aria-label="Search recent documents"
              className="h-9 w-full rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] pl-9 pr-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-2">
            <label htmlFor="sort-documents" className="sr-only">
              Sort documents
            </label>
            <select
              id="sort-documents"
              value={sortField}
              onChange={(e) =>
                setSortField(e.target.value as DocumentSortField)
              }
              className="h-9 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 text-xs font-medium text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
            >
              <option value="lastAccessedDate">Sort: Last opened</option>
              <option value="importDate">Sort: Import date</option>
              <option value="name">Sort: File name</option>
              <option value="sizeBytes">Sort: File size</option>
              <option value="pageCount">Sort: Page count</option>
            </select>

            <button
              type="button"
              onClick={() =>
                setSortDirection(sortDirection === 'asc' ? 'desc' : 'asc')
              }
              aria-label={`Sort direction: ${sortDirection === 'asc' ? 'ascending' : 'descending'}`}
              title={`Order: ${sortDirection === 'asc' ? 'Ascending' : 'Descending'}`}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
            >
              <ArrowDownUp className="h-4 w-4" />
            </button>
          </div>
        </div>

        <DocumentList
          documents={visibleDocuments}
          totalCount={documents.length}
          searchQuery={searchQuery}
          onClearSearch={() => setSearchQuery('')}
          onImportFiles={() => void browseAndImport({ openInViewer: true })}
          onOpenDocument={(doc) => void openExistingDocument(doc)}
          onRelinkDocument={(doc) => void relinkMissingDocument(doc)}
          onToggleStar={toggleStarDocument}
          onCopyPath={(doc) => void handleCopyPath(doc)}
          onRequestDelete={handleRequestDelete}
        />
      </div>

      <ConfirmModal
        open={Boolean(pendingDeleteDoc)}
        title="Remove from recent documents?"
        description={
          pendingDeleteDoc
            ? `Remove "${pendingDeleteDoc.name}" from PDFusion's recent list? The original PDF file on disk will not be deleted.`
            : ''
        }
        confirmLabel="Remove"
        onCancel={() => setPendingDeleteDocId(null)}
        onConfirm={() => {
          if (pendingDeleteDoc) {
            removeDocument(pendingDeleteDoc.id);
            showToast(
              `Removed "${pendingDeleteDoc.name}" from recent documents.`,
              'info'
            );
          }
          setPendingDeleteDocId(null);
        }}
      />
    </section>
  );
};
