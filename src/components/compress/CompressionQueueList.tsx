import React from 'react';
import {
  FilePlus2,
  FileText,
  Lock,
  Minimize2,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import { Button } from '@/src/components/ui/Button';
import type { CompressionQueueItem } from '@/src/types';
import { getPresetDisplayName } from '@/src/utils/compressionPresets';
import { formatFileSize } from '@/src/utils/format';

interface CompressionQueueListProps {
  items: CompressionQueueItem[];
  selectedFileId: string | null;
  isCompressing: boolean;
  canCompress: boolean;
  onSelectFile: (itemId: string) => void;
  onRemoveFile: (itemId: string) => void;
  onAddFiles: () => void;
  onClearAll: () => void;
  onCompressAll: () => void;
  onUnlockItem: (item: CompressionQueueItem) => void;
}

function formatStatusLabel(item: CompressionQueueItem): {
  text: string;
  toneClass: string;
} {
  switch (item.status) {
    case 'completed':
      return { text: 'Completed', toneClass: 'text-[var(--success-fg)]' };
    case 'compressing':
      return { text: 'Compressing...', toneClass: 'text-[var(--accent-primary)]' };
    case 'failed':
      return { text: 'Failed', toneClass: 'text-[var(--danger-fg)]' };
    case 'cancelled':
      return { text: 'Cancelled', toneClass: 'text-[var(--warning-fg)]' };
    case 'password-required':
      return { text: 'Password Required', toneClass: 'text-[var(--warning-fg)]' };
    default:
      return { text: 'Ready', toneClass: 'text-[var(--text-secondary)]' };
  }
}

export const CompressionQueueList: React.FC<CompressionQueueListProps> = ({
  items,
  selectedFileId,
  isCompressing,
  canCompress,
  onSelectFile,
  onRemoveFile,
  onAddFiles,
  onClearAll,
  onCompressAll,
  onUnlockItem,
}) => {
  const totalBytes = items.reduce((sum, item) => sum + item.sizeBytes, 0);

  return (
    <section className="surface-card flex flex-col overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] px-5 py-3.5">
        <div>
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">
            Compression Queue ({items.length})
          </h3>
          <p className="font-mono-tabular text-xs text-[var(--text-muted)]">
            Total original size: {formatFileSize(totalBytes)}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            leftIcon={<FilePlus2 className="h-3.5 w-3.5" />}
            onClick={onAddFiles}
            disabled={isCompressing}
          >
            Add Files
          </Button>
          <Button
            variant="ghost"
            size="sm"
            leftIcon={<Trash2 className="h-3.5 w-3.5" />}
            onClick={onClearAll}
            disabled={isCompressing || items.length === 0}
          >
            Clear All
          </Button>
          <Button
            variant="primary"
            size="sm"
            leftIcon={<Minimize2 className="h-3.5 w-3.5" />}
            onClick={onCompressAll}
            disabled={!canCompress || items.length === 0 || isCompressing}
          >
            {items.length > 1 ? `Compress All (${items.length})` : 'Compress PDF'}
          </Button>
        </div>
      </div>

      <div className="divide-y divide-[var(--border-subtle)]">
        {items.map((item) => {
          const isSelected = item.id === selectedFileId;
          const statusMeta = formatStatusLabel(item);
          const hasSigWarning = item.info?.features.hasSignatures;

          return (
            <div
              key={item.id}
              onClick={() => onSelectFile(item.id)}
              className={`flex cursor-pointer items-center justify-between gap-4 px-5 py-3.5 transition-colors ${
                isSelected
                  ? 'bg-[var(--accent-soft)]'
                  : 'hover:bg-[var(--bg-elevated)]/60'
              }`}
            >
              <div className="flex min-w-0 items-center gap-3.5">
                <div className="flex h-12 w-9 shrink-0 items-center justify-center overflow-hidden rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-white">
                  {item.thumbnailDataUrl ? (
                    <img
                      src={item.thumbnailDataUrl}
                      alt={item.fileName}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <FileText className="h-4 w-4 text-[var(--accent-primary)]" />
                  )}
                </div>

                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span
                      title={item.fileName}
                      className="truncate text-sm font-semibold text-[var(--text-primary)]"
                    >
                      {item.fileName}
                    </span>
                    {item.encrypted ? (
                      <Lock
                        className="h-3.5 w-3.5 shrink-0 text-[var(--warning-fg)]"
                        aria-label="Encrypted PDF"
                      />
                    ) : null}
                    {hasSigWarning ? (
                      <ShieldAlert
                        className="h-3.5 w-3.5 shrink-0 text-[var(--warning-fg)]"
                        aria-label="Digital signature warning"
                      />
                    ) : null}
                  </div>

                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[var(--text-muted)] tabular-nums">
                    <span className="font-mono-tabular text-[var(--text-secondary)]">
                      {formatFileSize(item.sizeBytes)}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {item.pageCount} {item.pageCount === 1 ? 'page' : 'pages'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{getPresetDisplayName(item.presetId)}</span>
                    <span aria-hidden="true">·</span>
                    <span className={`font-medium ${statusMeta.toneClass}`}>
                      {statusMeta.text}
                    </span>
                  </div>

                  {item.errorMessage ? (
                    <p className="text-[11px] text-[var(--danger-fg)]">
                      {item.errorMessage}
                    </p>
                  ) : null}
                </div>
              </div>

              <div
                className="flex shrink-0 items-center gap-2"
                onClick={(e) => e.stopPropagation()}
              >
                {item.status === 'password-required' ? (
                  <Button
                    variant="secondary"
                    size="sm"
                    leftIcon={<Lock className="h-3 w-3" />}
                    onClick={() => onUnlockItem(item)}
                  >
                    Unlock
                  </Button>
                ) : null}

                <button
                  type="button"
                  disabled={isCompressing}
                  onClick={() => onRemoveFile(item.id)}
                  title={`Remove ${item.fileName}`}
                  aria-label={`Remove ${item.fileName}`}
                  className="flex h-8 w-8 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--danger-fg)] disabled:opacity-40"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
};
