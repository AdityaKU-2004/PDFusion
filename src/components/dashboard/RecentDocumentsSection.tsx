import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownUp,
  Copy,
  FileText,
  FolderX,
  MoreHorizontal,
  RotateCcw,
  Search,
  Star,
  Trash2,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '@/src/components/ui/Button';
import { ConfirmModal } from '@/src/components/ui/ConfirmModal';
import {
  useDocumentsStore,
  usePreferencesStore,
  useUIStore,
} from '@/src/stores';
import type { DocumentSortField, PdfDocument } from '@/src/types';
import { formatFileSize, formatShortDate } from '@/src/utils/format';

export const RecentDocumentsSection: React.FC = () => {
  const documents = useDocumentsStore((s) => s.documents);
  const searchQuery = useDocumentsStore((s) => s.searchQuery);
  const sortField = useDocumentsStore((s) => s.sortField);
  const sortDirection = useDocumentsStore((s) => s.sortDirection);
  const setSearchQuery = useDocumentsStore((s) => s.setSearchQuery);
  const setSortField = useDocumentsStore((s) => s.setSortField);
  const setSortDirection = useDocumentsStore((s) => s.setSortDirection);
  const toggleStarDocument = useDocumentsStore((s) => s.toggleStarDocument);
  const removeDocument = useDocumentsStore((s) => s.removeDocument);
  const restoreSampleDocuments = useDocumentsStore(
    (s) => s.restoreSampleDocuments
  );

  const confirmBeforeDeleting = usePreferencesStore(
    (s) => s.confirmBeforeDeleting
  );
  const showToast = useUIStore((s) => s.showToast);
  const pendingDeleteDocId = useUIStore((s) => s.pendingDeleteDocId);
  const setPendingDeleteDocId = useUIStore((s) => s.setPendingDeleteDocId);

  const [openMenuDocId, setOpenMenuDocId] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const menuContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!openMenuDocId) return;
    const onMouseDown = (event: MouseEvent) => {
      if (
        menuContainerRef.current &&
        !menuContainerRef.current.contains(event.target as Node)
      ) {
        setOpenMenuDocId(null);
      }
    };
    document.addEventListener('mousedown', onMouseDown);
    return () => document.removeEventListener('mousedown', onMouseDown);
  }, [openMenuDocId]);

  const filteredAndSorted = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    const filtered = query
      ? documents.filter(
          (doc) =>
            doc.name.toLowerCase().includes(query) ||
            doc.category.toLowerCase().includes(query)
        )
      : documents;

    const sorted = [...filtered].sort((a, b) => {
      let comparison = 0;
      if (sortField === 'name') {
        comparison = a.name.localeCompare(b.name);
      } else if (sortField === 'sizeBytes') {
        comparison = a.sizeBytes - b.sizeBytes;
      } else if (sortField === 'pageCount') {
        comparison = a.pageCount - b.pageCount;
      } else {
        comparison =
          new Date(a.lastModified).getTime() -
          new Date(b.lastModified).getTime();
      }
      return sortDirection === 'asc' ? comparison : -comparison;
    });

    return sorted;
  }, [documents, searchQuery, sortField, sortDirection]);

  const visibleDocuments = showAll
    ? filteredAndSorted
    : filteredAndSorted.slice(0, 5);

  const handleRequestDelete = (doc: PdfDocument) => {
    setOpenMenuDocId(null);
    if (confirmBeforeDeleting) {
      setPendingDeleteDocId(doc.id);
    } else {
      removeDocument(doc.id);
      showToast(`Removed "${doc.name}" from recent documents.`, 'info');
    }
  };

  const handleCopyPath = async (doc: PdfDocument) => {
    setOpenMenuDocId(null);
    try {
      await navigator.clipboard.writeText(doc.localPath);
      showToast('Copied sample document path to clipboard.', 'success');
    } catch {
      showToast(`Sample path: ${doc.localPath}`, 'info');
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
            Sample library data for Phase 1 layout · Local file indexing connects in Phase 2
          </p>
        </div>

        <div className="flex items-center gap-2">
          {filteredAndSorted.length > 5 ? (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setShowAll((prev) => !prev)}
            >
              {showAll ? 'Show less' : `View all (${filteredAndSorted.length})`}
            </Button>
          ) : (
            <Link to="/history">
              <Button variant="ghost" size="sm">
                View all
              </Button>
            </Link>
          )}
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
              placeholder="Search sample documents..."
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
              <option value="lastModified">Sort: Last modified</option>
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

        {/* Document Rows or Empty State */}
        {visibleDocuments.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
            <div className="flex h-11 w-11 items-center justify-center rounded-[var(--radius-md)] bg-[var(--bg-elevated)] text-[var(--text-muted)]">
              <FolderX className="h-5 w-5" />
            </div>
            <h4 className="mt-3 text-sm font-semibold text-[var(--text-primary)]">
              {documents.length === 0
                ? 'No recent documents'
                : 'No matching documents found'}
            </h4>
            <p className="mt-1 max-w-sm text-xs text-[var(--text-secondary)]">
              {documents.length === 0
                ? 'Your recent local PDF documents will appear here once Phase 2 document loading is enabled.'
                : `No sample files match "${searchQuery}". Try another keyword or clear your search filter.`}
            </p>
            <div className="mt-4 flex items-center gap-2">
              {searchQuery ? (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setSearchQuery('')}
                >
                  Clear search
                </Button>
              ) : null}
              {documents.length === 0 ? (
                <Button
                  variant="secondary"
                  size="sm"
                  leftIcon={<RotateCcw className="h-3.5 w-3.5" />}
                  onClick={restoreSampleDocuments}
                >
                  Restore sample documents
                </Button>
              ) : null}
            </div>
          </div>
        ) : (
          <div className="divide-y divide-[var(--border-subtle)]">
            {visibleDocuments.map((doc) => {
              const menuOpen = openMenuDocId === doc.id;
              return (
                <div
                  key={doc.id}
                  className="flex items-center justify-between gap-4 px-4 py-3.5 transition-colors hover:bg-[var(--bg-elevated)]/60"
                >
                  {/* Document Icon + Name + Unboxed Metadata */}
                  <div className="flex min-w-0 flex-1 items-center gap-3.5">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-[var(--accent-soft)] text-[var(--accent-primary)]">
                      <FileText className="h-4 w-4" />
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-sm font-medium text-[var(--text-primary)]">
                          {doc.name}
                        </span>
                        {doc.starred ? (
                          <Star
                            aria-label="Starred document"
                            className="h-3.5 w-3.5 shrink-0 fill-amber-400 text-amber-400"
                          />
                        ) : null}
                      </div>

                      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[var(--text-muted)] tabular-nums">
                        <span>{doc.fileType}</span>
                        <span aria-hidden="true">·</span>
                        <span>{doc.category}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-tabular">
                          {formatFileSize(doc.sizeBytes)}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{doc.pageCount} pages</span>
                        <span aria-hidden="true">·</span>
                        <span>Modified {formatShortDate(doc.lastModified)}</span>
                      </div>
                    </div>
                  </div>

                  {/* More Options Menu */}
                  <div
                    className="relative shrink-0"
                    ref={menuOpen ? menuContainerRef : undefined}
                  >
                    <button
                      type="button"
                      onClick={() =>
                        setOpenMenuDocId(menuOpen ? null : doc.id)
                      }
                      aria-label={`More options for ${doc.name}`}
                      aria-expanded={menuOpen}
                      className="flex h-8 w-8 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]"
                    >
                      <MoreHorizontal className="h-4 w-4" />
                    </button>

                    {menuOpen ? (
                      <div className="absolute right-0 z-30 mt-1 w-48 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-card)] py-1.5 shadow-[var(--shadow-elevated)]">
                        <button
                          type="button"
                          onClick={() => {
                            toggleStarDocument(doc.id);
                            setOpenMenuDocId(null);
                          }}
                          className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
                        >
                          <Star className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                          <span>
                            {doc.starred ? 'Remove star' : 'Star document'}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCopyPath(doc)}
                          className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
                        >
                          <Copy className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                          <span>Copy sample path</span>
                        </button>
                        <div className="my-1 border-t border-[var(--border-subtle)]" />
                        <button
                          type="button"
                          onClick={() => handleRequestDelete(doc)}
                          className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-xs text-[var(--danger-fg)] hover:bg-[var(--bg-elevated)]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>Remove from list</span>
                        </button>
                      </div>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <ConfirmModal
        open={Boolean(pendingDeleteDoc)}
        title="Remove sample document?"
        description={
          pendingDeleteDoc
            ? `Remove "${pendingDeleteDoc.name}" from the recent documents list? You can restore sample items anytime.`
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
