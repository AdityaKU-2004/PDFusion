import React from 'react';
import {
  CopyPlus,
  Download,
  Eye,
  RotateCcw,
  RotateCw,
  Trash2,
  X,
} from 'lucide-react';
import { Button } from '@/src/components/ui/Button';
import type {
  WorkspaceDocumentEntry,
  WorkspaceOperationRecord,
  WorkspacePageReference,
} from '@/src/types';
import { formatFileSize } from '@/src/utils/format';
import {
  formatWorkspaceDimensions,
  normalizeWorkspaceRotation,
} from '@/src/utils/workspaceIndexing';

interface WorkspaceInspectorPanelProps {
  open: boolean;
  activeDoc: WorkspaceDocumentEntry | null;
  selectedPages: Array<{
    page: WorkspacePageReference;
    oneBasedIndex: number;
  }>;
  recentOperations: WorkspaceOperationRecord[];
  onClose: () => void;
  onPreviewPage: (oneBasedIndex: number) => void;
  onRotateSelected: (delta: 90 | -90 | 180) => void;
  onDuplicateSelected: () => void;
  onDeleteSelected: () => void;
  onExportSelected: () => void;
}

export const WorkspaceInspectorPanel: React.FC<
  WorkspaceInspectorPanelProps
> = ({
  open,
  activeDoc,
  selectedPages,
  recentOperations,
  onClose,
  onPreviewPage,
  onRotateSelected,
  onDuplicateSelected,
  onDeleteSelected,
  onExportSelected,
}) => {
  if (!open) return null;

  const single = selectedPages.length === 1 ? selectedPages[0] : null;
  const singleRotation = single
    ? normalizeWorkspaceRotation(
        single.page.baseRotation + single.page.rotationDelta
      )
    : 0;
  const singleDims = single
    ? formatWorkspaceDimensions(
        single.page.widthPt,
        single.page.heightPt,
        singleRotation
      )
    : null;

  return (
    <aside
      aria-label="Workspace Page Inspector"
      className="flex w-full shrink-0 flex-col border-t border-[var(--border-subtle)] bg-[var(--bg-card)] lg:h-full lg:w-[296px] lg:border-t-0 lg:border-l"
    >
      <div className="flex h-12 shrink-0 items-center justify-between border-b border-[var(--border-subtle)] px-4">
        <h3 className="text-xs font-semibold tracking-wide text-[var(--text-primary)]">
          {single
            ? `Page ${single.oneBasedIndex} Inspector`
            : selectedPages.length > 1
              ? `${selectedPages.length} Pages Selected`
              : 'Document Inspector'}
        </h3>
        <button
          type="button"
          onClick={onClose}
          aria-label="Hide inspector panel"
          className="flex h-7 w-7 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="flex-1 space-y-5 overflow-y-auto p-4 text-xs">
        {!activeDoc ? (
          <p className="text-[var(--text-muted)]">
            Open a PDF document to inspect page dimensions, orientation, rotation, and workspace changes.
          </p>
        ) : single && singleDims ? (
          <>
            <dl className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <dt className="text-[var(--text-muted)]">Output Page</dt>
                <dd className="font-mono-tabular font-semibold text-[var(--text-primary)]">
                  {single.oneBasedIndex} of {activeDoc.pages.length}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-[var(--text-muted)]">Source Document</dt>
                <dd
                  title={single.page.sourceFileName}
                  className="max-w-[165px] truncate font-medium text-[var(--text-primary)]"
                >
                  {single.page.sourceFileName}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-[var(--text-muted)]">Original Page</dt>
                <dd className="font-mono-tabular text-[var(--text-secondary)]">
                  p. {single.page.sourcePageNumber}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-[var(--text-muted)]">Dimensions (pt)</dt>
                <dd className="font-mono-tabular text-[var(--text-primary)]">
                  {singleDims.widthPt} × {singleDims.heightPt} pt
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-[var(--text-muted)]">Physical Size</dt>
                <dd className="font-mono-tabular text-[var(--text-secondary)]">
                  {singleDims.widthIn} × {singleDims.heightIn} in ({singleDims.widthMm} × {singleDims.heightMm} mm)
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-[var(--text-muted)]">Orientation</dt>
                <dd className="font-medium text-[var(--text-primary)]">
                  {singleDims.orientation}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-[var(--text-muted)]">Effective Rotation</dt>
                <dd className="font-mono-tabular text-[var(--text-primary)]">
                  {singleRotation}°
                  {single.page.rotationDelta !== 0
                    ? ` (delta +${single.page.rotationDelta}°)`
                    : ''}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-[var(--text-muted)]">Source Size</dt>
                <dd className="font-mono-tabular text-[var(--text-secondary)]">
                  {formatFileSize(activeDoc.sizeBytes)}
                </dd>
              </div>
            </dl>

            <div className="space-y-2 border-t border-[var(--border-subtle)] pt-4">
              <p className="font-medium text-[var(--text-secondary)]">
                Quick Page Actions
              </p>
              <div className="grid grid-cols-2 gap-1.5">
                <Button
                  variant="secondary"
                  size="sm"
                  leftIcon={<Eye className="h-3.5 w-3.5" />}
                  onClick={() => onPreviewPage(single.oneBasedIndex)}
                >
                  Preview
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  leftIcon={<CopyPlus className="h-3.5 w-3.5" />}
                  onClick={onDuplicateSelected}
                >
                  Duplicate
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  leftIcon={<RotateCcw className="h-3.5 w-3.5" />}
                  onClick={() => onRotateSelected(-90)}
                >
                  Rotate CCW
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  leftIcon={<RotateCw className="h-3.5 w-3.5" />}
                  onClick={() => onRotateSelected(90)}
                >
                  Rotate CW
                </Button>
              </div>
              <div className="grid grid-cols-2 gap-1.5 pt-1">
                <Button
                  variant="primary"
                  size="sm"
                  leftIcon={<Download className="h-3.5 w-3.5" />}
                  onClick={onExportSelected}
                >
                  Export
                </Button>
                <Button
                  variant="danger"
                  size="sm"
                  leftIcon={<Trash2 className="h-3.5 w-3.5" />}
                  onClick={onDeleteSelected}
                >
                  Delete
                </Button>
              </div>
            </div>
          </>
        ) : selectedPages.length > 1 ? (
          <>
            <dl className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <dt className="text-[var(--text-muted)]">Selected Count</dt>
                <dd className="font-mono-tabular font-semibold text-[var(--text-primary)]">
                  {selectedPages.length} of {activeDoc.pages.length}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-[var(--text-muted)]">Page Numbers</dt>
                <dd className="max-w-[165px] truncate font-mono-tabular text-[var(--text-secondary)]">
                  {selectedPages.map((s) => s.oneBasedIndex).join(', ')}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-[var(--text-muted)]">Orientations</dt>
                <dd className="text-[var(--text-secondary)]">
                  {(() => {
                    let portrait = 0;
                    let landscape = 0;
                    for (const item of selectedPages) {
                      const d = formatWorkspaceDimensions(
                        item.page.widthPt,
                        item.page.heightPt,
                        item.page.baseRotation + item.page.rotationDelta
                      );
                      if (d.orientation === 'Landscape') landscape += 1;
                      else portrait += 1;
                    }
                    return `${portrait} Portrait · ${landscape} Landscape`;
                  })()}
                </dd>
              </div>
            </dl>

            <div className="space-y-2 border-t border-[var(--border-subtle)] pt-4">
              <p className="font-medium text-[var(--text-secondary)]">
                Bulk Selection Actions
              </p>
              <div className="grid grid-cols-2 gap-1.5">
                <Button
                  variant="secondary"
                  size="sm"
                  leftIcon={<RotateCcw className="h-3.5 w-3.5" />}
                  onClick={() => onRotateSelected(-90)}
                >
                  Rotate CCW
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  leftIcon={<RotateCw className="h-3.5 w-3.5" />}
                  onClick={() => onRotateSelected(90)}
                >
                  Rotate CW
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  leftIcon={<CopyPlus className="h-3.5 w-3.5" />}
                  onClick={onDuplicateSelected}
                >
                  Duplicate
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  leftIcon={<Download className="h-3.5 w-3.5" />}
                  onClick={onExportSelected}
                >
                  Export
                </Button>
              </div>
              <Button
                variant="danger"
                size="sm"
                className="w-full"
                leftIcon={<Trash2 className="h-3.5 w-3.5" />}
                onClick={onDeleteSelected}
              >
                Delete Selected Pages
              </Button>
            </div>
          </>
        ) : (
          <dl className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <dt className="text-[var(--text-muted)]">Document</dt>
              <dd className="max-w-[165px] truncate font-medium text-[var(--text-primary)]">
                {activeDoc.customLabel ?? activeDoc.name}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-[var(--text-muted)]">Current Pages</dt>
              <dd className="font-mono-tabular text-[var(--text-primary)]">
                {activeDoc.pages.length} (orig {activeDoc.originalPageCount})
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-[var(--text-muted)]">File Size</dt>
              <dd className="font-mono-tabular text-[var(--text-secondary)]">
                {formatFileSize(activeDoc.sizeBytes)}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-[var(--text-muted)]">Status</dt>
              <dd
                className={
                  activeDoc.modified
                    ? 'font-medium text-[var(--accent-primary)]'
                    : 'text-[var(--text-secondary)]'
                }
              >
                {activeDoc.modified ? 'Unsaved workspace edits' : 'Matches source'}
              </dd>
            </div>
          </dl>
        )}

        {recentOperations.length > 0 ? (
          <div className="space-y-2 border-t border-[var(--border-subtle)] pt-4">
            <p className="font-medium text-[var(--text-secondary)]">
              Recent Workspace Edits
            </p>
            <ul className="space-y-1.5">
              {recentOperations.slice(0, 6).map((op) => (
                <li
                  key={op.id}
                  className="text-[11px] leading-snug text-[var(--text-muted)]"
                >
                  {op.summary}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
    </aside>
  );
};
