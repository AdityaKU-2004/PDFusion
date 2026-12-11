import React, { useEffect, useRef, useState } from 'react';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  ArrowDownToLine,
  ArrowUpToLine,
  CopyPlus,
  Eye,
  GripVertical,
  MoreVertical,
  RotateCcw,
  RotateCw,
  Trash2,
} from 'lucide-react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { SplitPageThumb } from '@/src/components/split/SplitPageThumb';
import type {
  OrganizeViewMode,
  OrganizedPageItem,
  RotationAngle,
} from '@/src/types';

interface OrganizePageCardProps {
  page: OrganizedPageItem;
  outputPosition: number;
  pdfDoc: PDFDocumentProxy | null;
  viewMode: OrganizeViewMode;
  thumbnailWidth: number;
  isHighlighted: boolean;
  onSelectClick: (
    pageId: string,
    event: { shiftKey: boolean; ctrlOrMetaKey: boolean }
  ) => void;
  onRotate: (pageId: string, delta: RotationAngle) => void;
  onDuplicate: (pageId: string, position: 'after' | 'end') => void;
  onDelete: (pageId: string) => void;
  onMoveToStart: (pageId: string) => void;
  onMoveToEnd: (pageId: string) => void;
  onPreviewPage: (outputIndex: number) => void;
}

export const OrganizePageCard: React.FC<OrganizePageCardProps> = ({
  page,
  outputPosition,
  pdfDoc,
  viewMode,
  thumbnailWidth,
  isHighlighted,
  onSelectClick,
  onRotate,
  onDuplicate,
  onDelete,
  onMoveToStart,
  onMoveToEnd,
  onPreviewPage,
}) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  const sortableId = `org:${page.id}`;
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

  const netRotation = (page.baseRotation + page.rotationDelta) % 360;

  const renderMenu = () =>
    menuOpen ? (
      <div
        onClick={(e) => e.stopPropagation()}
        className="absolute right-0 z-40 mt-1 w-48 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-card)] py-1.5 shadow-[var(--shadow-elevated)]"
      >
        <button
          type="button"
          onClick={() => {
            onPreviewPage(outputPosition - 1);
            setMenuOpen(false);
          }}
          className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
        >
          <Eye className="h-3.5 w-3.5 text-[var(--text-muted)]" />
          <span>Preview page</span>
        </button>
        <div className="my-1 border-t border-[var(--border-subtle)]" />
        <button
          type="button"
          onClick={() => {
            onRotate(page.id, 90);
            setMenuOpen(false);
          }}
          className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
        >
          <RotateCw className="h-3.5 w-3.5 text-[var(--text-muted)]" />
          <span>Rotate 90° CW</span>
        </button>
        <button
          type="button"
          onClick={() => {
            onRotate(page.id, 270);
            setMenuOpen(false);
          }}
          className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
        >
          <RotateCcw className="h-3.5 w-3.5 text-[var(--text-muted)]" />
          <span>Rotate 90° CCW</span>
        </button>
        <button
          type="button"
          onClick={() => {
            onRotate(page.id, 180);
            setMenuOpen(false);
          }}
          className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
        >
          <RotateCw className="h-3.5 w-3.5 text-[var(--text-muted)]" />
          <span>Rotate 180°</span>
        </button>
        <div className="my-1 border-t border-[var(--border-subtle)]" />
        <button
          type="button"
          onClick={() => {
            onDuplicate(page.id, 'after');
            setMenuOpen(false);
          }}
          className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
        >
          <CopyPlus className="h-3.5 w-3.5 text-[var(--text-muted)]" />
          <span>Duplicate after</span>
        </button>
        <button
          type="button"
          onClick={() => {
            onDuplicate(page.id, 'end');
            setMenuOpen(false);
          }}
          className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
        >
          <CopyPlus className="h-3.5 w-3.5 text-[var(--text-muted)]" />
          <span>Duplicate to end</span>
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
            onDelete(page.id);
            setMenuOpen(false);
          }}
          className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs text-[var(--danger-fg)] hover:bg-[var(--bg-elevated)]"
        >
          <Trash2 className="h-3.5 w-3.5" />
          <span>Delete page</span>
        </button>
      </div>
    ) : null;

  if (viewMode === 'list') {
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
        className={`surface-card relative flex cursor-pointer items-center justify-between gap-3 px-3.5 py-2.5 select-none transition-colors ${
          isDragging ? 'opacity-40' : 'opacity-100'
        } ${
          page.selected
            ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]'
            : isHighlighted
              ? 'border-[var(--accent-secondary)]'
              : 'hover:border-[var(--border-strong)]'
        }`}
      >
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            {...attributes}
            {...listeners}
            onClick={(e) => e.stopPropagation()}
            aria-label={`Drag page ${outputPosition}`}
            className="flex h-7 w-6 shrink-0 cursor-grab items-center justify-center rounded text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] active:cursor-grabbing"
          >
            <GripVertical className="h-4 w-4" />
          </button>

          <input
            type="checkbox"
            checked={page.selected}
            aria-label={`Select output page ${outputPosition}`}
            onClick={(e) => {
              e.stopPropagation();
              onSelectClick(page.id, {
                shiftKey: e.shiftKey,
                ctrlOrMetaKey: e.ctrlKey || e.metaKey,
              });
            }}
            onChange={() => {}}
            className="h-4 w-4 shrink-0 cursor-pointer accent-[var(--accent-primary)]"
          />

          <div className="h-14 w-11 shrink-0 overflow-hidden rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-white">
            <SplitPageThumb
              pdfDoc={pdfDoc}
              pageNumber={page.originalPageNumber}
              width={72}
              additionalRotation={page.rotationDelta}
              className="h-full w-full"
            />
          </div>

          <div className="min-w-0 space-y-0.5 text-xs">
            <div className="flex flex-wrap items-center gap-x-2">
              <span className="font-mono-tabular font-semibold text-[var(--text-primary)]">
                Output #{outputPosition}
              </span>
              <span className="text-[var(--text-muted)]">·</span>
              <span className="text-[var(--text-secondary)] tabular-nums">
                Original p. {page.originalPageNumber}
              </span>
              {page.isDuplicate ? (
                <>
                  <span className="text-[var(--text-muted)]">·</span>
                  <span className="text-[var(--accent-primary)]">Duplicate</span>
                </>
              ) : null}
            </div>
            <div className="font-mono-tabular text-[11px] text-[var(--text-muted)]">
              Orientation: {netRotation}°
              {page.rotationDelta !== 0 ? ` (+${page.rotationDelta}°)` : ''}
            </div>
          </div>
        </div>

        <div
          className="flex shrink-0 items-center gap-1"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={() => onRotate(page.id, 270)}
            title="Rotate 90° CCW"
            aria-label={`Rotate page ${outputPosition} counterclockwise`}
            className="flex h-7 w-7 items-center justify-center rounded text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onRotate(page.id, 90)}
            title="Rotate 90° CW"
            aria-label={`Rotate page ${outputPosition} clockwise`}
            className="flex h-7 w-7 items-center justify-center rounded text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
          >
            <RotateCw className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onPreviewPage(outputPosition - 1)}
            title="Preview page"
            aria-label={`Preview page ${outputPosition}`}
            className="flex h-7 w-7 items-center justify-center rounded text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
          >
            <Eye className="h-3.5 w-3.5" />
          </button>

          <div className="relative" ref={menuRef}>
            <button
              type="button"
              onClick={() => setMenuOpen((prev) => !prev)}
              aria-label={`More options for page ${outputPosition}`}
              aria-expanded={menuOpen}
              className="flex h-7 w-7 items-center justify-center rounded text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
            >
              <MoreVertical className="h-3.5 w-3.5" />
            </button>
            {renderMenu()}
          </div>
        </div>
      </div>
    );
  }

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
      className={`group surface-card relative flex cursor-pointer flex-col p-2.5 select-none transition-all duration-150 ${
        isDragging ? 'opacity-40' : 'opacity-100'
      } ${
        page.selected
          ? 'border-[var(--accent-primary)] ring-2 ring-[var(--accent-primary)]/25 bg-[var(--accent-soft)]'
          : isHighlighted
            ? 'border-[var(--accent-secondary)] ring-2 ring-[var(--accent-secondary)]/25'
            : 'hover:border-[var(--border-strong)]'
      }`}
    >
      {/* Top Bar */}
      <div className="mb-2 flex items-center justify-between gap-1">
        <div className="flex items-center gap-1.5">
          <input
            type="checkbox"
            checked={page.selected}
            aria-label={`Select output page ${outputPosition}`}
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
            #{outputPosition}
          </span>
        </div>

        <div
          className="flex items-center gap-0.5"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={() => onRotate(page.id, 90)}
            title="Rotate 90° CW"
            aria-label={`Rotate page ${outputPosition} 90 degrees clockwise`}
            className="flex h-6 w-6 items-center justify-center rounded text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
          >
            <RotateCw className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            {...attributes}
            {...listeners}
            aria-label={`Drag page ${outputPosition}`}
            title="Drag to reorder page"
            className="flex h-6 w-6 cursor-grab items-center justify-center rounded text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] active:cursor-grabbing"
          >
            <GripVertical className="h-3.5 w-3.5" />
          </button>

          <div className="relative" ref={menuRef}>
            <button
              type="button"
              onClick={() => setMenuOpen((prev) => !prev)}
              aria-label={`Page ${outputPosition} options`}
              aria-expanded={menuOpen}
              className="flex h-6 w-6 items-center justify-center rounded text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
            >
              <MoreVertical className="h-3.5 w-3.5" />
            </button>
            {renderMenu()}
          </div>
        </div>
      </div>

      {/* Live Rotated PDF.js Thumbnail */}
      <div
        onDoubleClick={(e) => {
          e.stopPropagation();
          onPreviewPage(outputPosition - 1);
        }}
        className="flex aspect-[3/4] w-full items-center justify-center overflow-hidden rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-white"
      >
        <SplitPageThumb
          pdfDoc={pdfDoc}
          pageNumber={page.originalPageNumber}
          width={Math.max(140, Math.round(thumbnailWidth))}
          additionalRotation={page.rotationDelta}
          className="h-full w-full"
        />
      </div>

      {/* Unboxed Footer Metadata */}
      <div className="mt-2 space-y-0.5 px-0.5 text-[11px] tabular-nums">
        <div className="flex items-center justify-between gap-2">
          <span className="font-medium text-[var(--text-primary)]">
            Orig. p. {page.originalPageNumber}
          </span>
          <span className="font-mono-tabular text-[var(--text-muted)]">
            {netRotation}°
            {page.rotationDelta !== 0 ? ` (+${page.rotationDelta}°)` : ''}
          </span>
        </div>
        {page.isDuplicate ? (
          <p className="text-[11px] text-[var(--accent-primary)]">
            Duplicated page
          </p>
        ) : null}
      </div>
    </div>
  );
};
