import React, { useEffect, useRef, useState } from 'react';
import { FolderOpen, FolderX } from 'lucide-react';
import { Button } from '@/src/components/ui/Button';
import type { PdfDocumentRecord } from '@/src/types';
import { DocumentCard } from './DocumentCard';

interface DocumentListProps {
  documents: PdfDocumentRecord[];
  totalCount: number;
  searchQuery: string;
  onClearSearch: () => void;
  onImportFiles: () => void;
  onOpenDocument: (doc: PdfDocumentRecord) => void;
  onRelinkDocument: (doc: PdfDocumentRecord) => void;
  onToggleStar: (id: string) => void;
  onCopyPath: (doc: PdfDocumentRecord) => void;
  onRequestDelete: (doc: PdfDocumentRecord) => void;
}

export const DocumentList: React.FC<DocumentListProps> = ({
  documents,
  totalCount,
  searchQuery,
  onClearSearch,
  onImportFiles,
  onOpenDocument,
  onRelinkDocument,
  onToggleStar,
  onCopyPath,
  onRequestDelete,
}) => {
  const [openMenuDocId, setOpenMenuDocId] = useState<string | null>(null);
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

  if (documents.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
        <div className="flex h-11 w-11 items-center justify-center rounded-[var(--radius-md)] bg-[var(--bg-elevated)] text-[var(--text-muted)]">
          <FolderX className="h-5 w-5" />
        </div>
        <h4 className="mt-3 text-sm font-semibold text-[var(--text-primary)]">
          {totalCount === 0
            ? 'No PDF documents imported yet'
            : 'No matching documents found'}
        </h4>
        <p className="mt-1 max-w-sm text-xs leading-relaxed text-[var(--text-secondary)]">
          {totalCount === 0
            ? 'Browse for local PDF files or drag and drop them anywhere on the dashboard to open and inspect them.'
            : `No imported PDFs match "${searchQuery}". Try a different filename or clear the filter.`}
        </p>
        <div className="mt-4 flex items-center gap-2">
          {searchQuery ? (
            <Button variant="secondary" size="sm" onClick={onClearSearch}>
              Clear search
            </Button>
          ) : (
            <Button
              variant="primary"
              size="sm"
              leftIcon={<FolderOpen className="h-3.5 w-3.5" />}
              onClick={onImportFiles}
            >
              Browse PDFs
            </Button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="divide-y divide-[var(--border-subtle)]">
      {documents.map((doc) => (
        <DocumentCard
          key={doc.id}
          doc={doc}
          menuOpen={openMenuDocId === doc.id}
          menuRef={menuContainerRef}
          onToggleMenu={() =>
            setOpenMenuDocId((prev) => (prev === doc.id ? null : doc.id))
          }
          onOpen={(d) => {
            setOpenMenuDocId(null);
            onOpenDocument(d);
          }}
          onRelink={(d) => {
            setOpenMenuDocId(null);
            onRelinkDocument(d);
          }}
          onToggleStar={(id) => {
            setOpenMenuDocId(null);
            onToggleStar(id);
          }}
          onCopyPath={(d) => {
            setOpenMenuDocId(null);
            onCopyPath(d);
          }}
          onRequestDelete={(d) => {
            setOpenMenuDocId(null);
            onRequestDelete(d);
          }}
        />
      ))}
    </div>
  );
};
