import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  Loader2,
  Pencil,
  Trash2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { Button } from '@/src/components/ui/Button';
import { usePDFRendering } from '@/src/hooks/usePDFRendering';
import type { SplitOutputGroup } from '@/src/types';
import { SplitPageThumb } from './SplitPageThumb';

interface SplitPreviewPanelProps {
  pdfDoc: PDFDocumentProxy | null;
  groups: SplitOutputGroup[];
  onBackToConfig: () => void;
  onReorderGroup: (fromIndex: number, toIndex: number) => void;
  onRenameGroup: (groupId: string, nextName: string) => void;
  onToggleGroupSelected: (groupId: string) => void;
  onRemoveGroup: (groupId: string) => void;
  onOpenExport: () => void;
}

export const SplitPreviewPanel: React.FC<SplitPreviewPanelProps> = ({
  pdfDoc,
  groups,
  onBackToConfig,
  onReorderGroup,
  onRenameGroup,
  onToggleGroupSelected,
  onRemoveGroup,
  onOpenExport,
}) => {
  const [inspectedGroupId, setInspectedGroupId] = useState<string | null>(
    groups[0]?.id ?? null
  );
  const [editingGroupId, setEditingGroupId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState('');
  const [pageCursor, setPageCursor] = useState(0);
  const [scale, setScale] = useState(0.95);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const inspectedGroup =
    groups.find((g) => g.id === inspectedGroupId) ?? groups[0] ?? null;

  useEffect(() => {
    if (inspectedGroup && inspectedGroup.id !== inspectedGroupId) {
      setInspectedGroupId(inspectedGroup.id);
      setPageCursor(0);
    }
  }, [inspectedGroup, inspectedGroupId]);

  const clampedCursor = inspectedGroup
    ? Math.max(0, Math.min(inspectedGroup.pages.length - 1, pageCursor))
    : 0;
  const activeSourcePage = inspectedGroup?.pages[clampedCursor] ?? 1;

  const { rendering, renderError } = usePDFRendering(
    pdfDoc,
    activeSourcePage,
    scale,
    canvasRef
  );

  const selectedGroupsCount = groups.filter((g) => g.selected).length;
  const totalPreviewPages = groups.reduce((acc, g) => acc + g.pages.length, 0);

  if (groups.length === 0) {
    return (
      <div className="surface-card flex flex-col items-center justify-center p-12 text-center">
        <p className="text-sm font-semibold text-[var(--text-primary)]">
          No output PDF groups remaining
        </p>
        <p className="mt-1 text-xs text-[var(--text-secondary)]">
          Return to split configuration to generate or adjust output groups.
        </p>
        <Button
          variant="primary"
          size="sm"
          className="mt-4"
          onClick={onBackToConfig}
        >
          Return to Configuration
        </Button>
      </div>
    );
  }

  return (
    <div className="flex h-[calc(100vh-11rem)] min-h-[580px] flex-col overflow-hidden rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-main)]">
      {/* Preview Top Bar */}
      <div className="flex h-12 shrink-0 items-center justify-between gap-3 overflow-x-auto border-b border-[var(--border-subtle)] bg-[var(--bg-card)] px-4">
        <div className="flex shrink-0 items-center gap-3">
          <Button
            variant="secondary"
            size="sm"
            leftIcon={<ArrowLeft className="h-3.5 w-3.5" />}
            onClick={onBackToConfig}
          >
            Back to Split Configuration
          </Button>
          <span className="hidden text-xs text-[var(--text-secondary)] sm:inline tabular-nums">
            Split Preview ·{' '}
            <strong className="text-[var(--text-primary)]">
              {groups.length} {groups.length === 1 ? 'PDF' : 'PDFs'}
            </strong>{' '}
            · {totalPreviewPages} total pages
          </span>
        </div>

        <Button
          variant="primary"
          size="sm"
          disabled={selectedGroupsCount === 0}
          leftIcon={<Download className="h-3.5 w-3.5" />}
          onClick={onOpenExport}
        >
          Export ({selectedGroupsCount} selected)
        </Button>
      </div>

      {/* Main Split Preview Pane */}
      <div className="grid min-h-0 flex-1 grid-cols-1 overflow-hidden lg:grid-cols-12">
        {/* Output Groups List (Left) */}
        <aside className="flex flex-col overflow-y-auto border-b border-[var(--border-subtle)] bg-[var(--bg-secondary)] p-3 lg:col-span-5 lg:border-b-0 lg:border-r">
          <div className="mb-2.5 flex items-center justify-between px-1 text-xs">
            <span className="font-semibold text-[var(--text-primary)]">
              Generated Documents ({groups.length})
            </span>
            <span className="text-[var(--text-muted)]">
              Rename, reorder, or inspect
            </span>
          </div>

          <div className="space-y-2.5">
            {groups.map((group, idx) => {
              const isInspected = inspectedGroup?.id === group.id;
              const isEditing = editingGroupId === group.id;

              return (
                <div
                  key={group.id}
                  onClick={() => {
                    setInspectedGroupId(group.id);
                    setPageCursor(0);
                  }}
                  className={`surface-card cursor-pointer space-y-2.5 p-3 transition-colors ${
                    isInspected
                      ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]/50'
                      : 'hover:border-[var(--border-strong)]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 flex-1 items-start gap-2.5">
                      <input
                        type="checkbox"
                        checked={group.selected}
                        aria-label={`Include ${group.name} in export`}
                        onClick={(e) => e.stopPropagation()}
                        onChange={() => onToggleGroupSelected(group.id)}
                        className="mt-1 h-4 w-4 shrink-0 cursor-pointer accent-[var(--accent-primary)]"
                      />

                      <div className="min-w-0 flex-1">
                        {isEditing ? (
                          <form
                            onClick={(e) => e.stopPropagation()}
                            onSubmit={(e) => {
                              e.preventDefault();
                              if (draftName.trim()) {
                                onRenameGroup(group.id, draftName);
                              }
                              setEditingGroupId(null);
                            }}
                            className="flex items-center gap-1.5"
                          >
                            <input
                              type="text"
                              autoFocus
                              value={draftName}
                              onChange={(e) => setDraftName(e.target.value)}
                              onBlur={() => {
                                if (draftName.trim()) {
                                  onRenameGroup(group.id, draftName);
                                }
                                setEditingGroupId(null);
                              }}
                              className="h-7 w-full rounded-[var(--radius-sm)] border border-[var(--accent-primary)] bg-[var(--bg-elevated)] px-2 font-mono-tabular text-xs text-[var(--text-primary)] focus:outline-none"
                            />
                          </form>
                        ) : (
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono-tabular text-[11px] text-[var(--text-muted)]">
                              #{idx + 1}
                            </span>
                            <span
                              title={group.name}
                              className="truncate font-mono-tabular text-xs font-semibold text-[var(--text-primary)]"
                            >
                              {group.name}
                            </span>
                          </div>
                        )}

                        <p className="mt-0.5 text-[11px] text-[var(--text-secondary)] tabular-nums">
                          {group.pages.length}{' '}
                          {group.pages.length === 1 ? 'page' : 'pages'} · Orig.
                          pages: {group.pages.slice(0, 8).join(', ')}
                          {group.pages.length > 8 ? ' ...' : ''}
                        </p>
                      </div>
                    </div>

                    {/* Group Controls */}
                    <div
                      className="flex shrink-0 items-center gap-0.5"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setInspectedGroupId(group.id);
                          setPageCursor(0);
                        }}
                        title="Open document preview"
                        aria-label={`Preview ${group.name}`}
                        className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--accent-primary)]"
                      >
                        <Eye className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingGroupId(group.id);
                          setDraftName(group.name);
                        }}
                        title="Rename output PDF"
                        aria-label={`Rename ${group.name}`}
                        className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => onReorderGroup(idx, idx - 1)}
                        title="Move group up"
                        aria-label={`Move ${group.name} earlier`}
                        className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] disabled:opacity-30"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx >= groups.length - 1}
                        onClick={() => onReorderGroup(idx, idx + 1)}
                        title="Move group down"
                        aria-label={`Move ${group.name} later`}
                        className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] disabled:opacity-30"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onRemoveGroup(group.id)}
                        title="Remove output group"
                        aria-label={`Remove ${group.name}`}
                        className="rounded p-1 text-[var(--text-muted)] hover:bg-red-500/10 hover:text-[var(--danger-fg)]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Thumbnail Strip for Group */}
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                    {group.pages.slice(0, 6).map((p, pageIdx) => (
                      <button
                        key={`${group.id}-p-${pageIdx}-${p}`}
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setInspectedGroupId(group.id);
                          setPageCursor(pageIdx);
                        }}
                        className={`relative h-14 w-10 shrink-0 overflow-hidden rounded-[var(--radius-sm)] border bg-white transition-colors ${
                          isInspected && clampedCursor === pageIdx
                            ? 'border-[var(--accent-primary)] ring-1 ring-[var(--accent-primary)]'
                            : 'border-[var(--border-subtle)]'
                        }`}
                      >
                        <SplitPageThumb
                          pdfDoc={pdfDoc}
                          pageNumber={p}
                          width={64}
                          className="h-full w-full"
                        />
                        <span className="font-mono-tabular absolute bottom-0 right-0 bg-black/70 px-1 text-[9px] text-white">
                          {p}
                        </span>
                      </button>
                    ))}
                    {group.pages.length > 6 ? (
                      <span className="px-1.5 font-mono-tabular text-[11px] text-[var(--text-muted)]">
                        +{group.pages.length - 6}
                      </span>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        </aside>

        {/* Live Document Preview (Right) */}
        <section className="flex min-h-0 flex-col bg-[var(--bg-main)] lg:col-span-7">
          {inspectedGroup ? (
            <>
              <div className="flex items-center justify-between gap-3 border-b border-[var(--border-subtle)] bg-[var(--bg-card)] px-4 py-2 text-xs">
                <div className="min-w-0">
                  <p className="truncate font-mono-tabular font-semibold text-[var(--text-primary)]">
                    {inspectedGroup.name}
                  </p>
                  <p className="text-[11px] text-[var(--text-muted)] tabular-nums">
                    Output page {clampedCursor + 1} of{' '}
                    {inspectedGroup.pages.length} · Source p.{' '}
                    {activeSourcePage}
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    disabled={clampedCursor <= 0}
                    onClick={() => setPageCursor((c) => Math.max(0, c - 1))}
                    aria-label="Previous page in group"
                    className="flex h-7 w-7 items-center justify-center rounded text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] disabled:opacity-40"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <span className="font-mono-tabular w-16 text-center text-[var(--text-primary)]">
                    {clampedCursor + 1} / {inspectedGroup.pages.length}
                  </span>
                  <button
                    type="button"
                    disabled={clampedCursor >= inspectedGroup.pages.length - 1}
                    onClick={() =>
                      setPageCursor((c) =>
                        Math.min(inspectedGroup.pages.length - 1, c + 1)
                      )
                    }
                    aria-label="Next page in group"
                    className="flex h-7 w-7 items-center justify-center rounded text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] disabled:opacity-40"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>

                  <div className="mx-1 h-4 w-px bg-[var(--border-subtle)]" />

                  <button
                    type="button"
                    disabled={scale <= 0.4}
                    onClick={() =>
                      setScale((s) => Math.max(0.4, Number((s - 0.15).toFixed(2))))
                    }
                    aria-label="Zoom out preview"
                    className="flex h-7 w-7 items-center justify-center rounded text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] disabled:opacity-40"
                  >
                    <ZoomOut className="h-4 w-4" />
                  </button>
                  <span className="font-mono-tabular w-11 text-center text-[var(--text-primary)]">
                    {Math.round(scale * 100)}%
                  </span>
                  <button
                    type="button"
                    disabled={scale >= 2.2}
                    onClick={() =>
                      setScale((s) => Math.min(2.2, Number((s + 0.15).toFixed(2))))
                    }
                    aria-label="Zoom in preview"
                    className="flex h-7 w-7 items-center justify-center rounded text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] disabled:opacity-40"
                  >
                    <ZoomIn className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div className="flex flex-1 items-start justify-center overflow-auto p-6">
                {renderError ? (
                  <p className="py-12 text-xs text-[var(--danger-fg)]">
                    {renderError}
                  </p>
                ) : !pdfDoc ? (
                  <div className="flex items-center gap-2 py-12 text-xs text-[var(--text-secondary)]">
                    <Loader2 className="h-4 w-4 animate-spin text-[var(--accent-primary)]" />
                    <span>Loading PDF preview...</span>
                  </div>
                ) : (
                  <div className="relative inline-block rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-white shadow-[var(--shadow-elevated)]">
                    <canvas ref={canvasRef} className="block" />
                    {rendering ? (
                      <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-white/40">
                        <Loader2 className="h-5 w-5 animate-spin text-[var(--accent-primary)]" />
                      </div>
                    ) : null}
                  </div>
                )}
              </div>
            </>
          ) : null}
        </section>
      </div>
    </div>
  );
};
