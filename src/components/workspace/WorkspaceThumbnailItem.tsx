import React, { memo, useEffect, useRef, useState } from 'react';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  AlertCircle,
  Check,
  CopyPlus,
  Eye,
  GripVertical,
  Loader2,
  RotateCw,
  Trash2,
} from 'lucide-react';
import {
  getCachedThumbnailUrl,
  buildThumbnailCacheKey,
  requestWorkspaceThumbnail,
  type ThumbnailWidthBucket,
} from '@/src/services/pdf/workspaceThumbnailCache';
import type { WorkspacePageReference, WorkspaceViewMode } from '@/src/types';
import {
  formatWorkspaceDimensions,
  normalizeWorkspaceRotation,
} from '@/src/utils/workspaceIndexing';

interface WorkspaceThumbnailItemProps {
  page: WorkspacePageReference;
  oneBasedIndex: number;
  isSelected: boolean;
  viewMode: WorkspaceViewMode;
  bucket: ThumbnailWidthBucket;
  refreshNonce: number;
  docLoaded: boolean;
  onSelect: (e: React.MouseEvent) => void;
  onDoubleClick: () => void;
  onContextMenu: (e: React.MouseEvent) => void;
  onRotateCw: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onPreview: () => void;
}

const WorkspaceThumbnailItemInner: React.FC<WorkspaceThumbnailItemProps> = ({
  page,
  oneBasedIndex,
  isSelected,
  viewMode,
  bucket,
  refreshNonce,
  docLoaded,
  onSelect,
  onDoubleClick,
  onContextMenu,
  onRotateCw,
  onDuplicate,
  onDelete,
  onPreview,
}) => {
  const cardRef = useRef<HTMLDivElement>(null);
  const [isVisible, setIsVisible] = useState(false);

  const effectiveRotation = normalizeWorkspaceRotation(
    page.baseRotation + page.rotationDelta
  );
  const cacheKey = buildThumbnailCacheKey(
    page.sourceDocumentId,
    page.sourcePageNumber,
    effectiveRotation,
    bucket
  );

  const [thumbUrl, setThumbUrl] = useState<string | null>(
    () => getCachedThumbnailUrl(cacheKey)?.url ?? null
  );
  const [loading, setLoading] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: page.id,
    data: {
      type: 'workspace-page',
      pageId: page.id,
      sourceDocumentId: page.sourceDocumentId,
    },
  });

  const mergedRef = (node: HTMLDivElement | null) => {
    cardRef.current = node;
    setNodeRef(node);
  };

  useEffect(() => {
    const el = cardRef.current;
    if (!el) return;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          setIsVisible(entry.isIntersecting);
        }
      },
      { rootMargin: '220px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const hit = getCachedThumbnailUrl(cacheKey);
    if (hit) {
      setThumbUrl(hit.url);
      setLoading(false);
      setErrorMsg(null);
      return;
    }

    if (!isVisible || !docLoaded) {
      return;
    }

    const controller = new AbortController();
    setLoading(true);
    setErrorMsg(null);

    requestWorkspaceThumbnail({
      docId: page.sourceDocumentId,
      pageNumber: page.sourcePageNumber,
      baseRotation: page.baseRotation,
      rotationDelta: page.rotationDelta,
      bucket,
      signal: controller.signal,
    })
      .then((res) => {
        if (!controller.signal.aborted) {
          setThumbUrl(res.url);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setLoading(false);
        setErrorMsg('Preview unavailable');
      });

    return () => {
      controller.abort();
    };
  }, [
    bucket,
    cacheKey,
    docLoaded,
    isVisible,
    page.baseRotation,
    page.rotationDelta,
    page.sourceDocumentId,
    page.sourcePageNumber,
    refreshNonce,
  ]);

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  const dims = formatWorkspaceDimensions(
    page.widthPt,
    page.heightPt,
    effectiveRotation
  );

  if (viewMode === 'list') {
    return (
      <div
        ref={mergedRef}
        style={style}
        onClick={onSelect}
        onDoubleClick={onDoubleClick}
        onContextMenu={onContextMenu}
        className={`group flex items-center gap-3 rounded-[var(--radius-md)] border px-3 py-2 transition-colors select-none ${
          isDragging ? 'opacity-45' : ''
        } ${
          isSelected
            ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]/50'
            : 'border-[var(--border-subtle)] bg-[var(--bg-card)] hover:bg-[var(--bg-elevated)]/60'
        }`}
      >
        <button
          type="button"
          {...attributes}
          {...listeners}
          onClick={(e) => e.stopPropagation()}
          aria-label={`Drag page ${oneBasedIndex}`}
          className="cursor-grab rounded p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] active:cursor-grabbing"
        >
          <GripVertical className="h-4 w-4" />
        </button>

        <div
          className={`flex h-5 w-5 shrink-0 items-center justify-center rounded border transition-colors ${
            isSelected
              ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)] text-white'
              : 'border-[var(--border-subtle)] bg-[var(--bg-main)] text-transparent'
          }`}
        >
          <Check className="h-3 w-3" />
        </div>

        <div className="relative flex h-14 w-11 shrink-0 items-center justify-center overflow-hidden rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-white">
          {thumbUrl ? (
            <img
              src={thumbUrl}
              alt={`Page ${oneBasedIndex}`}
              className="h-full w-full object-contain"
            />
          ) : errorMsg ? (
            <AlertCircle className="h-4 w-4 text-[var(--danger-fg)]" />
          ) : (
            <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--text-muted)]" />
          )}
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 text-xs">
            <span className="font-mono-tabular font-semibold text-[var(--text-primary)]">
              Page {oneBasedIndex}
            </span>
            <span className="text-[var(--text-muted)]">·</span>
            <span className="truncate text-[var(--text-secondary)]">
              {page.sourceFileName} (src p. {page.sourcePageNumber})
            </span>
            {page.isDuplicate ? (
              <>
                <span className="text-[var(--text-muted)]">·</span>
                <span className="text-[11px] font-medium text-[var(--accent-primary)]">
                  Copy
                </span>
              </>
            ) : null}
            {page.isCrossDocument ? (
              <>
                <span className="text-[var(--text-muted)]">·</span>
                <span className="text-[11px] font-medium text-[var(--accent-primary)]">
                  Imported
                </span>
              </>
            ) : null}
          </div>
          <p className="mt-0.5 font-mono-tabular text-[11px] text-[var(--text-muted)]">
            {dims.widthPt} × {dims.heightPt} pt · {dims.orientation} ·{' '}
            {effectiveRotation}°
          </p>
        </div>

        <div
          className="flex shrink-0 items-center gap-1 opacity-85 transition-opacity group-hover:opacity-100"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={onPreview}
            title="Preview page"
            aria-label={`Preview page ${oneBasedIndex}`}
            className="flex h-7 w-7 items-center justify-center rounded text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
          >
            <Eye className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onRotateCw}
            title="Rotate 90° clockwise"
            aria-label={`Rotate page ${oneBasedIndex}`}
            className="flex h-7 w-7 items-center justify-center rounded text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
          >
            <RotateCw className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onDuplicate}
            title="Duplicate page"
            aria-label={`Duplicate page ${oneBasedIndex}`}
            className="flex h-7 w-7 items-center justify-center rounded text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
          >
            <CopyPlus className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onDelete}
            title="Delete page"
            aria-label={`Delete page ${oneBasedIndex}`}
            className="flex h-7 w-7 items-center justify-center rounded text-[var(--text-secondary)] hover:bg-red-500/10 hover:text-[var(--danger-fg)]"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      ref={mergedRef}
      style={style}
      onClick={onSelect}
      onDoubleClick={onDoubleClick}
      onContextMenu={onContextMenu}
      className={`group relative flex flex-col rounded-[var(--radius-md)] border p-2 transition-colors select-none ${
        isDragging ? 'opacity-40' : ''
      } ${
        isSelected
          ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]/50 ring-1 ring-[var(--accent-primary)]'
          : 'border-[var(--border-subtle)] bg-[var(--bg-card)] hover:border-[var(--text-muted)]/60'
      }`}
    >
      {/* Top Action Strip */}
      <div className="mb-1.5 flex items-center justify-between gap-1">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            {...attributes}
            {...listeners}
            onClick={(e) => e.stopPropagation()}
            aria-label={`Drag page ${oneBasedIndex}`}
            className="cursor-grab rounded p-0.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] active:cursor-grabbing"
          >
            <GripVertical className="h-3.5 w-3.5" />
          </button>
          <span className="font-mono-tabular text-xs font-semibold text-[var(--text-primary)]">
            {oneBasedIndex}
          </span>
        </div>

        <div
          className="flex items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={onPreview}
            title="Large preview"
            aria-label={`Preview page ${oneBasedIndex}`}
            className="flex h-6 w-6 items-center justify-center rounded text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
          >
            <Eye className="h-3 w-3" />
          </button>
          <button
            type="button"
            onClick={onRotateCw}
            title="Rotate 90° CW"
            aria-label={`Rotate page ${oneBasedIndex}`}
            className="flex h-6 w-6 items-center justify-center rounded text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
          >
            <RotateCw className="h-3 w-3" />
          </button>
          <button
            type="button"
            onClick={onDuplicate}
            title="Duplicate"
            aria-label={`Duplicate page ${oneBasedIndex}`}
            className="flex h-6 w-6 items-center justify-center rounded text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
          >
            <CopyPlus className="h-3 w-3" />
          </button>
          <button
            type="button"
            onClick={onDelete}
            title="Delete"
            aria-label={`Delete page ${oneBasedIndex}`}
            className="flex h-6 w-6 items-center justify-center rounded text-[var(--text-secondary)] hover:bg-red-500/10 hover:text-[var(--danger-fg)]"
          >
            <Trash2 className="h-3 w-3" />
          </button>
        </div>

        <div
          className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors ${
            isSelected
              ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)] text-white'
              : 'border-[var(--border-subtle)] bg-[var(--bg-main)] text-transparent group-hover:border-[var(--text-muted)]'
          }`}
        >
          <Check className="h-2.5 w-2.5" />
        </div>
      </div>

      {/* Thumbnail Canvas Surface */}
      <div className="relative flex aspect-[3/4] w-full items-center justify-center overflow-hidden rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-white">
        {thumbUrl ? (
          <img
            src={thumbUrl}
            alt={`Page ${oneBasedIndex}`}
            draggable={false}
            className="max-h-full max-w-full object-contain"
          />
        ) : errorMsg ? (
          <div className="flex flex-col items-center gap-1 p-2 text-center text-[var(--text-muted)]">
            <AlertCircle className="h-4 w-4 text-[var(--danger-fg)]" />
            <span className="text-[10px]">{errorMsg}</span>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-1.5 text-[var(--text-muted)]">
            <Loader2 className="h-4 w-4 animate-spin text-[var(--accent-primary)]" />
            <span className="font-mono-tabular text-[10px]">
              p. {page.sourcePageNumber}
            </span>
          </div>
        )}
      </div>

      {/* Footer Meta (no pills/capsules — clean tabular text) */}
      <div className="mt-1.5 flex items-center justify-between gap-1 text-[11px] text-[var(--text-muted)] tabular-nums">
        <span className="truncate font-mono-tabular">
          {page.isCrossDocument
            ? `${page.sourceFileName} · p.${page.sourcePageNumber}`
            : `Src p. ${page.sourcePageNumber}`}
        </span>
        <span className="shrink-0 font-mono-tabular">
          {effectiveRotation !== 0 ? `${effectiveRotation}°` : `${dims.widthPt}×${dims.heightPt}`}
        </span>
      </div>
    </div>
  );
};

export const WorkspaceThumbnailItem = memo(WorkspaceThumbnailItemInner);
