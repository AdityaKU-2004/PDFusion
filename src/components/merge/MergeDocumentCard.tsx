import React, { useEffect, useRef, useState } from 'react';
import { useDroppable } from '@dnd-kit/core';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  ArrowDown,
  ArrowUp,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  FileText,
  GripVertical,
  MoreHorizontal,
  Square,
  Trash2,
} from 'lucide-react';
import type { MergeSourceDocument } from '@/src/types';
import { formatFileSize } from '@/src/utils/format';

interface MergeDocumentCardProps {
  doc: MergeSourceDocument;
  index: number;
  totalDocs: number;
  selectedInDocCount: number;
  totalInDocCount: number;
  isActive: boolean;
  onSelectAllInDoc: (docId: string) => void;
  onDeselectAllInDoc: (docId: string) => void;
  onToggleCollapse: (docId: string) => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onOpenInViewer: (docId: string) => void;
  onRemoveDoc: (docId: string) => void;
  onFocusDoc: (docId: string) => void;
}

export const MergeDocumentCard: React.FC<MergeDocumentCardProps> = ({
  doc,
  index,
  totalDocs,
  selectedInDocCount,
  totalInDocCount,
  isActive,
  onSelectAllInDoc,
  onDeselectAllInDoc,
  onToggleCollapse,
  onMoveUp,
  onMoveDown,
  onOpenInViewer,
  onRemoveDoc,
  onFocusDoc,
}) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const checkboxRef = useRef<HTMLInputElement>(null);

  const sortableId = `doc:${doc.documentId}`;
  const {
    attributes,
    listeners,
    setNodeRef: setSortableRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: sortableId });

  const { setNodeRef: setDroppableRef, isOver } = useDroppable({
    id: `doc-drop:${doc.documentId}`,
  });

  const allSelected =
    totalInDocCount > 0 && selectedInDocCount === totalInDocCount;
  const partiallySelected =
    selectedInDocCount > 0 && selectedInDocCount < totalInDocCount;

  useEffect(() => {
    if (checkboxRef.current) {
      checkboxRef.current.indeterminate = partiallySelected;
    }
  }, [partiallySelected]);

  useEffect(() => {
    if (!menuOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [menuOpen]);

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  return (
    <div
      ref={(node) => {
        setSortableRef(node);
        setDroppableRef(node);
      }}
      style={style}
      onClick={() => onFocusDoc(doc.documentId)}
      className={`surface-card relative p-3.5 transition-colors duration-150 ${
        isDragging ? 'opacity-45' : 'opacity-100'
      } ${
        isOver
          ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]'
          : isActive
            ? 'border-[var(--accent-primary)]/50'
            : 'hover:border-[var(--border-strong)]'
      }`}
    >
      <div className="flex items-start gap-2.5">
        {/* Drag Handle */}
        <button
          type="button"
          {...attributes}
          {...listeners}
          aria-label={`Reorder ${doc.name}`}
          title="Drag to reorder document"
          className="mt-1 flex h-7 w-6 shrink-0 cursor-grab items-center justify-center rounded text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] active:cursor-grabbing"
        >
          <GripVertical className="h-4 w-4" />
        </button>

        {/* Selection Checkbox */}
        <input
          ref={checkboxRef}
          type="checkbox"
          checked={allSelected}
          aria-label={`Select all pages in ${doc.name}`}
          onClick={(e) => e.stopPropagation()}
          onChange={() =>
            allSelected
              ? onDeselectAllInDoc(doc.documentId)
              : onSelectAllInDoc(doc.documentId)
          }
          className="mt-2 h-4 w-4 shrink-0 cursor-pointer accent-[var(--accent-primary)]"
        />

        {/* Cover Thumbnail */}
        {doc.thumbnailDataUrl ? (
          <img
            src={doc.thumbnailDataUrl}
            alt=""
            className="h-12 w-9 shrink-0 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-white object-cover"
          />
        ) : (
          <div className="flex h-12 w-9 shrink-0 items-center justify-center rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--accent-soft)] text-[var(--accent-primary)]">
            <FileText className="h-4 w-4" />
          </div>
        )}

        {/* Document Metadata */}
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-1">
            <span
              title={doc.name}
              className="truncate text-xs font-semibold text-[var(--text-primary)]"
            >
              {doc.name}
            </span>
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-[var(--text-muted)] tabular-nums">
            <span>{totalInDocCount} pages in queue</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-tabular">
              {formatFileSize(doc.sizeBytes)}
            </span>
          </div>
          <div className="mt-1 text-[11px] text-[var(--text-secondary)] tabular-nums">
            {selectedInDocCount} of {totalInDocCount} selected
          </div>
        </div>

        {/* Collapse + Options */}
        <div className="flex shrink-0 items-center gap-0.5">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleCollapse(doc.documentId);
            }}
            aria-label={doc.collapsed ? `Expand ${doc.name}` : `Collapse ${doc.name}`}
            title={doc.collapsed ? 'Show pages in grid' : 'Collapse pages in grid'}
            className="flex h-7 w-7 items-center justify-center rounded text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
          >
            {doc.collapsed ? (
              <ChevronRight className="h-4 w-4" />
            ) : (
              <ChevronDown className="h-4 w-4" />
            )}
          </button>

          <div className="relative" ref={menuRef}>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setMenuOpen((prev) => !prev);
              }}
              aria-label={`Options for ${doc.name}`}
              aria-expanded={menuOpen}
              className="flex h-7 w-7 items-center justify-center rounded text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
            >
              <MoreHorizontal className="h-4 w-4" />
            </button>

            {menuOpen ? (
              <div
                onClick={(e) => e.stopPropagation()}
                className="absolute right-0 z-40 mt-1 w-48 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-card)] py-1.5 shadow-[var(--shadow-elevated)]"
              >
                <button
                  type="button"
                  onClick={() => {
                    onSelectAllInDoc(doc.documentId);
                    setMenuOpen(false);
                  }}
                  className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
                >
                  <CheckSquare className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                  <span>Select all pages</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onDeselectAllInDoc(doc.documentId);
                    setMenuOpen(false);
                  }}
                  className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
                >
                  <Square className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                  <span>Deselect all pages</span>
                </button>
                <div className="my-1 border-t border-[var(--border-subtle)]" />
                <button
                  type="button"
                  disabled={index === 0}
                  onClick={() => {
                    onMoveUp();
                    setMenuOpen(false);
                  }}
                  className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] disabled:opacity-40"
                >
                  <ArrowUp className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                  <span>Move document up</span>
                </button>
                <button
                  type="button"
                  disabled={index >= totalDocs - 1}
                  onClick={() => {
                    onMoveDown();
                    setMenuOpen(false);
                  }}
                  className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] disabled:opacity-40"
                >
                  <ArrowDown className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                  <span>Move document down</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onOpenInViewer(doc.documentId);
                    setMenuOpen(false);
                  }}
                  className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
                >
                  <ExternalLink className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                  <span>Open in Viewer</span>
                </button>
                <div className="my-1 border-t border-[var(--border-subtle)]" />
                <button
                  type="button"
                  onClick={() => {
                    onRemoveDoc(doc.documentId);
                    setMenuOpen(false);
                  }}
                  className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs text-[var(--danger-fg)] hover:bg-[var(--bg-elevated)]"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Remove PDF</span>
                </button>
              </div>
            ) : null}
          </div>
        </div>
      </div>

      {isOver ? (
        <p className="mt-2 text-[11px] font-medium text-[var(--accent-primary)]">
          Drop pages here to move into {doc.name}
        </p>
      ) : null}
    </div>
  );
};
