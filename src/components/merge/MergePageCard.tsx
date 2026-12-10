import React, { useEffect, useRef, useState } from 'react';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  ArrowDownToLine,
  ArrowUpToLine,
  CopyPlus,
  GripVertical,
  MoreVertical,
  Trash2,
} from 'lucide-react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import type { MergePageReference } from '@/src/types';
import { MergePageThumbnail } from './MergePageThumbnail';

interface MergePageCardProps {
  page: MergePageReference;
  pdfDoc: PDFDocumentProxy | null;
  onSelectClick: (
    pageId: string,
    event: { shiftKey: boolean; ctrlOrMetaKey: boolean }
  ) => void;
  onDuplicate: (pageId: string) => void;
  onRemove: (pageId: string) => void;
  onMoveToStart: (pageId: string) => void;
  onMoveToEnd: (pageId: string) => void;
}

export const MergePageCard: React.FC<MergePageCardProps> = ({
  page,
  pdfDoc,
  onSelectClick,
  onDuplicate,
  onRemove,
  onMoveToStart,
  onMoveToEnd,
}) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  const sortableId = `page:${page.id}`;
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: sortableId });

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
      ref={setNodeRef}
      style={style}
      onClick={(e) =>
        onSelectClick(page.id, {
          shiftKey: e.shiftKey,
          ctrlOrMetaKey: e.ctrlKey || e.metaKey,
        })
      }
      className={`group surface-card relative flex flex-col p-2.5 select-none transition-all duration-150 cursor-pointer ${
        isDragging ? 'opacity-40' : 'opacity-100'
      } ${
        page.selected
          ? 'border-[var(--accent-primary)] ring-2 ring-[var(--accent-primary)]/25 bg-[var(--accent-soft)]'
          : 'hover:border-[var(--border-strong)]'
      }`}
    >
      {/* Top Bar: Checkbox, Output Position, Drag Handle & Menu */}
      <div className="mb-2 flex items-center justify-between gap-1">
        <div className="flex items-center gap-1.5">
          <input
            type="checkbox"
            checked={page.selected}
            aria-label={`Select page ${page.originalPageNumber} of ${page.sourceDocumentName}`}
            onClick={(e) => {
              e.stopPropagation();
              onSelectClick(page.id, {
                shiftKey: e.shiftKey,
                ctrlOrMetaKey: e.ctrlKey || e.metaKey,
              });
            }}
            onChange={() => {}}
            className="h-3.5 w-3.5 cursor-pointer accent-[var(--accent-primary)]"
          />
          <span className="font-mono-tabular text-[11px] font-semibold text-[var(--text-primary)]">
            #{page.outputPosition}
          </span>
        </div>

        <div className="flex items-center gap-0.5">
          <button
            type="button"
            {...attributes}
            {...listeners}
            onClick={(e) => e.stopPropagation()}
            aria-label={`Drag page ${page.originalPageNumber}`}
            title="Drag to reorder page"
            className="flex h-6 w-6 cursor-grab items-center justify-center rounded text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] active:cursor-grabbing"
          >
            <GripVertical className="h-3.5 w-3.5" />
          </button>

          <div className="relative" ref={menuRef}>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setMenuOpen((prev) => !prev);
              }}
              aria-label={`Page ${page.originalPageNumber} options`}
              aria-expanded={menuOpen}
              className="flex h-6 w-6 items-center justify-center rounded text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
            >
              <MoreVertical className="h-3.5 w-3.5" />
            </button>

            {menuOpen ? (
              <div
                onClick={(e) => e.stopPropagation()}
                className="absolute right-0 z-40 mt-1 w-44 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-card)] py-1.5 shadow-[var(--shadow-elevated)]"
              >
                <button
                  type="button"
                  onClick={() => {
                    onDuplicate(page.id);
                    setMenuOpen(false);
                  }}
                  className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
                >
                  <CopyPlus className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                  <span>Duplicate page</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onMoveToStart(page.id);
                    setMenuOpen(false);
                  }}
                  className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
                >
                  <ArrowUpToLine className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                  <span>Move to beginning</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onMoveToEnd(page.id);
                    setMenuOpen(false);
                  }}
                  className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
                >
                  <ArrowDownToLine className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                  <span>Move to end</span>
                </button>
                <div className="my-1 border-t border-[var(--border-subtle)]" />
                <button
                  type="button"
                  onClick={() => {
                    onRemove(page.id);
                    setMenuOpen(false);
                  }}
                  className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs text-[var(--danger-fg)] hover:bg-[var(--bg-elevated)]"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Remove page</span>
                </button>
              </div>
            ) : null}
          </div>
        </div>
      </div>

      {/* Thumbnail Frame */}
      <div className="flex aspect-[3/4] w-full items-center justify-center overflow-hidden rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-white">
        <MergePageThumbnail
          pdfDoc={pdfDoc}
          pageNumber={page.originalPageNumber}
          width={176}
          className="h-full w-full"
        />
      </div>

      {/* Unboxed Footer Metadata */}
      <div className="mt-2 space-y-0.5 px-0.5">
        <div className="flex items-center justify-between gap-2 text-[11px] tabular-nums">
          <span className="font-medium text-[var(--text-primary)]">
            Orig. p. {page.originalPageNumber}
          </span>
          <span className="text-[var(--text-muted)]">
            {page.selected ? 'Included' : 'Excluded'}
          </span>
        </div>
        <p
          title={page.sourceDocumentName}
          className="truncate text-[11px] text-[var(--text-muted)]"
        >
          {page.sourceDocumentName}
        </p>
      </div>
    </div>
  );
};
