import React, { useState } from 'react';
import { useDroppable } from '@dnd-kit/core';
import {
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  AlertTriangle,
  Check,
  FilePlus2,
  FileText,
  GripVertical,
  Lock,
  Pencil,
  Trash2,
  X,
} from 'lucide-react';
import type { WorkspaceDocumentEntry } from '@/src/types';
import { formatFileSize } from '@/src/utils/format';

interface DocumentRowProps {
  doc: WorkspaceDocumentEntry;
  index: number;
  isActive: boolean;
  isDraggingPageFromOtherDoc: boolean;
  onSelect: () => void;
  onRequestClose: () => void;
  onRenameLabel: (newLabel: string) => void;
}

const WorkspaceDocumentItemRow: React.FC<DocumentRowProps> = ({
  doc,
  index,
  isActive,
  isDraggingPageFromOtherDoc,
  onSelect,
  onRequestClose,
  onRenameLabel,
}) => {
  const [editing, setEditing] = useState(false);
  const [draftName, setDraftName] = useState(doc.customLabel ?? doc.name);

  const {
    attributes,
    listeners,
    setNodeRef: setSortableRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: `ws-doc:${doc.id}` });

  const { setNodeRef: setDropRef, isOver } = useDroppable({
    id: `ws-doc-drop:${doc.id}`,
    data: { type: 'workspace-document-drop', docId: doc.id },
  });

  const combinedRef = (node: HTMLDivElement | null) => {
    setSortableRef(node);
    setDropRef(node);
  };

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  const displayName = doc.customLabel ?? doc.name;

  const commitRename = () => {
    setEditing(false);
    onRenameLabel(draftName);
  };

  return (
    <div
      ref={combinedRef}
      style={style}
      className={`group relative rounded-[var(--radius-md)] border transition-colors ${
        isDragging ? 'opacity-50' : ''
      } ${
        isOver && isDraggingPageFromOtherDoc
          ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]'
          : isActive
            ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]/60'
            : 'border-[var(--border-subtle)] bg-[var(--bg-main)] hover:bg-[var(--bg-elevated)]/70'
      }`}
    >
      <div
        role="button"
        tabIndex={0}
        onClick={onSelect}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onSelect();
          }
        }}
        className="flex cursor-pointer items-start gap-2.5 p-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]"
      >
        <button
          type="button"
          {...attributes}
          {...listeners}
          onClick={(e) => e.stopPropagation()}
          aria-label={`Reorder ${displayName}`}
          title="Drag to reorder document in workspace"
          className="mt-1 shrink-0 cursor-grab rounded p-0.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] active:cursor-grabbing"
        >
          <GripVertical className="h-3.5 w-3.5" />
        </button>

        <div className="relative h-11 w-8 shrink-0 overflow-hidden rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)]">
          {doc.coverThumbnailUrl ? (
            <img
              src={doc.coverThumbnailUrl}
              alt=""
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-[var(--text-muted)]">
              <FileText className="h-4 w-4" />
            </div>
          )}
        </div>

        <div className="min-w-0 flex-1">
          {editing ? (
            <div
              className="flex items-center gap-1"
              onClick={(e) => e.stopPropagation()}
            >
              <input
                type="text"
                autoFocus
                value={draftName}
                onChange={(e) => setDraftName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') commitRename();
                  if (e.key === 'Escape') {
                    setEditing(false);
                    setDraftName(doc.customLabel ?? doc.name);
                  }
                }}
                onBlur={commitRename}
                aria-label="Workspace document label"
                className="h-6 min-w-0 flex-1 rounded border border-[var(--accent-primary)] bg-[var(--bg-card)] px-1.5 text-xs text-[var(--text-primary)] focus:outline-none"
              />
              <button
                type="button"
                onClick={commitRename}
                aria-label="Confirm rename"
                className="rounded p-0.5 text-[var(--accent-primary)] hover:bg-[var(--bg-elevated)]"
              >
                <Check className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : (
            <p
              title={doc.filePath}
              className={`truncate text-xs font-medium ${
                isActive
                  ? 'text-[var(--text-primary)]'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              {index + 1}. {displayName}
            </p>
          )}

          <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-[var(--text-muted)] tabular-nums">
            <span>
              {doc.pages.length} {doc.pages.length === 1 ? 'pg' : 'pgs'}
            </span>
            <span aria-hidden="true">·</span>
            <span>{formatFileSize(doc.sizeBytes)}</span>
            {doc.modified ? (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-medium text-[var(--accent-primary)]">
                  Modified
                </span>
              </>
            ) : null}
            {doc.passwordProtected ? (
              <Lock
                className="ml-0.5 h-3 w-3 text-[var(--text-muted)]"
                aria-label="Password protected"
              />
            ) : null}
          </div>

          {doc.fileMissing ? (
            <div className="mt-1 flex items-center gap-1 text-[11px] font-medium text-[var(--danger-fg)]">
              <AlertTriangle className="h-3 w-3 shrink-0" />
              <span className="truncate">Source file missing</span>
            </div>
          ) : null}

          {isOver && isDraggingPageFromOtherDoc ? (
            <p className="mt-1 text-[11px] font-medium text-[var(--accent-primary)]">
              Drop pages here
            </p>
          ) : null}
        </div>

        <div
          className="flex shrink-0 items-center gap-0.5 opacity-80 transition-opacity group-hover:opacity-100"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={() => {
              setDraftName(doc.customLabel ?? doc.name);
              setEditing(true);
            }}
            aria-label={`Rename workspace label for ${displayName}`}
            title="Rename workspace label"
            className="flex h-6 w-6 items-center justify-center rounded text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
          >
            <Pencil className="h-3 w-3" />
          </button>
          <button
            type="button"
            onClick={onRequestClose}
            aria-label={`Close ${displayName}`}
            title="Close document from workspace"
            className="flex h-6 w-6 items-center justify-center rounded text-[var(--text-muted)] hover:bg-red-500/10 hover:text-[var(--danger-fg)]"
          >
            <Trash2 className="h-3 w-3" />
          </button>
        </div>
      </div>
    </div>
  );
};

interface WorkspaceDocumentLibraryProps {
  documents: WorkspaceDocumentEntry[];
  activeDocumentId: string | null;
  isDraggingPage: boolean;
  open: boolean;
  onToggleOpen: () => void;
  onAddDocuments: () => void;
  onSelectDocument: (docId: string) => void;
  onRequestCloseDocument: (doc: WorkspaceDocumentEntry) => void;
  onRenameDocumentLabel: (docId: string, label: string) => void;
}

export const WorkspaceDocumentLibrary: React.FC<
  WorkspaceDocumentLibraryProps
> = ({
  documents,
  activeDocumentId,
  isDraggingPage,
  open,
  onToggleOpen,
  onAddDocuments,
  onSelectDocument,
  onRequestCloseDocument,
  onRenameDocumentLabel,
}) => {
  if (!open) {
    return null;
  }

  return (
    <aside
      aria-label="Open Workspace Documents"
      className="flex w-full shrink-0 flex-col border-b border-[var(--border-subtle)] bg-[var(--bg-card)] lg:h-full lg:w-[272px] lg:border-r lg:border-b-0"
    >
      <div className="flex h-12 shrink-0 items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-3.5">
        <div className="min-w-0">
          <h3 className="truncate text-xs font-semibold tracking-wide text-[var(--text-primary)]">
            Documents ({documents.length})
          </h3>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={onAddDocuments}
            className="inline-flex h-7 shrink-0 items-center gap-1 whitespace-nowrap rounded-[var(--radius-sm)] bg-[var(--accent-primary)] px-2.5 text-xs font-medium text-white transition-colors hover:bg-[var(--accent-hover)]"
          >
            <FilePlus2 className="h-3.5 w-3.5" />
            <span>Add PDF</span>
          </button>
          <button
            type="button"
            onClick={onToggleOpen}
            aria-label="Hide documents panel"
            title="Hide documents panel"
            className="flex h-7 w-7 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div className="flex-1 space-y-2 overflow-y-auto p-2.5">
        {documents.length === 0 ? (
          <div className="rounded-[var(--radius-md)] border border-dashed border-[var(--border-subtle)] px-3 py-6 text-center">
            <p className="text-xs font-medium text-[var(--text-primary)]">
              No PDFs open
            </p>
            <p className="mt-1 text-[11px] leading-relaxed text-[var(--text-muted)]">
              Open one or multiple PDFs to organize pages or drag pages between documents.
            </p>
          </div>
        ) : (
          <SortableContext
            items={documents.map((d) => `ws-doc:${d.id}`)}
            strategy={verticalListSortingStrategy}
          >
            {documents.map((doc, idx) => (
              <WorkspaceDocumentItemRow
                key={doc.id}
                doc={doc}
                index={idx}
                isActive={doc.id === activeDocumentId}
                isDraggingPageFromOtherDoc={
                  isDraggingPage && doc.id !== activeDocumentId
                }
                onSelect={() => onSelectDocument(doc.id)}
                onRequestClose={() => onRequestCloseDocument(doc)}
                onRenameLabel={(label) => onRenameDocumentLabel(doc.id, label)}
              />
            ))}
          </SortableContext>
        )}
      </div>

      {documents.length > 1 ? (
        <div className="border-t border-[var(--border-subtle)] px-3 py-2 text-[11px] text-[var(--text-muted)]">
          Drag thumbnails onto another document above to move pages (hold Alt to copy).
        </div>
      ) : null}
    </aside>
  );
};
