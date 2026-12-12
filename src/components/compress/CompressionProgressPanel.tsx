import React, { useEffect, useState } from 'react';
import { Loader2, StopCircle } from 'lucide-react';
import { Button } from '@/src/components/ui/Button';
import type { CompressionProgressEvent } from '@/src/types';

interface CompressionProgressPanelProps {
  isCompressing: boolean;
  progress: CompressionProgressEvent | null;
  totalQueued: number;
  cancelling: boolean;
  onCancel: () => void;
}

const ORDERED_STAGES: Array<{ key: string; label: string }> = [
  { key: 'validating-source', label: '1. Validating source PDF' },
  { key: 'checking-ghostscript', label: '2. Checking Ghostscript' },
  { key: 'preparing-settings', label: '3. Preparing settings' },
  { key: 'running-ghostscript', label: '4. Running Ghostscript' },
  { key: 'validating-output', label: '5. Validating compressed PDF' },
  { key: 'calculating-size', label: '6. Calculating output size' },
  { key: 'finalizing-output', label: '7. Finalizing output' },
];

function formatElapsed(ms: number): string {
  const secs = Math.max(0, Math.floor(ms / 1000));
  const mins = Math.floor(secs / 60);
  const rem = secs % 60;
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export const CompressionProgressPanel: React.FC<
  CompressionProgressPanelProps
> = ({ isCompressing, progress, totalQueued, cancelling, onCancel }) => {
  const [liveElapsedMs, setLiveElapsedMs] = useState(0);

  useEffect(() => {
    if (!isCompressing) {
      setLiveElapsedMs(0);
      return;
    }
    const start = Date.now();
    const timer = window.setInterval(() => {
      setLiveElapsedMs(Date.now() - start);
    }, 250);
    return () => window.clearInterval(timer);
  }, [isCompressing]);

  if (!isCompressing) return null;

  const totalDocs = progress?.totalDocs || totalQueued || 1;
  const completedDocs = progress?.completedDocs ?? 0;
  const remainingDocs = Math.max(0, totalDocs - completedDocs);
  const currentStageIndex = ORDERED_STAGES.findIndex(
    (s) => s.key === progress?.stage
  );
  const determinatePercent =
    progress && !progress.indeterminate && typeof progress.percent === 'number'
      ? Math.max(0, Math.min(100, Math.round(progress.percent)))
      : null;

  const elapsedDisplay = formatElapsed(
    Math.max(liveElapsedMs, progress?.elapsedMs ?? 0)
  );

  return (
    <section
      aria-live="polite"
      className="surface-card surface-glass space-y-4 border-[var(--accent-primary)]/40 p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-[var(--accent-soft)] text-[var(--accent-primary)]">
            <Loader2 className="h-5 w-5 animate-spin" />
          </div>
          <div className="min-w-0">
            <h3 className="truncate text-sm font-semibold text-[var(--text-primary)]">
              {progress?.stageLabel ?? 'Preparing Ghostscript compression...'}
            </h3>
            <p className="truncate text-xs text-[var(--text-secondary)]">
              {progress?.fileName
                ? `File: ${progress.fileName}`
                : 'Initializing local compression job'}
              {progress?.currentPage && progress?.totalPages
                ? ` · Page ${progress.currentPage} of ${progress.totalPages}`
                : ''}
            </p>
          </div>
        </div>

        <Button
          variant="secondary"
          size="sm"
          leftIcon={<StopCircle className="h-3.5 w-3.5 text-[var(--danger-fg)]" />}
          onClick={onCancel}
          disabled={cancelling}
        >
          {cancelling ? 'Cancelling...' : 'Cancel Compression'}
        </Button>
      </div>

      {/* Progress Bar */}
      <div className="space-y-1.5">
        <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--bg-elevated)]">
          {determinatePercent !== null ? (
            <div
              className="h-full rounded-full bg-[var(--accent-primary)] transition-all duration-200"
              style={{ width: `${determinatePercent}%` }}
            />
          ) : (
            <div className="h-full w-2/5 animate-[indeterminate_1.3s_ease-in-out_infinite] rounded-full bg-[var(--accent-primary)]" />
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-muted)] tabular-nums">
          <div className="flex items-center gap-2 font-mono-tabular">
            <span>Elapsed: {elapsedDisplay}</span>
            <span aria-hidden="true">·</span>
            <span>
              Completed: {completedDocs}/{totalDocs}
            </span>
            <span aria-hidden="true">·</span>
            <span>Remaining: {remainingDocs}</span>
          </div>
          <span className="font-mono-tabular text-[var(--text-secondary)]">
            {determinatePercent !== null
              ? `${determinatePercent}%`
              : 'Processing locally...'}
          </span>
        </div>
      </div>

      {/* Stage Stepper */}
      <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4 lg:grid-cols-7">
        {ORDERED_STAGES.map((st, idx) => {
          const isCurrent = idx === currentStageIndex;
          const isDone = currentStageIndex > idx;
          return (
            <div
              key={st.key}
              className={`rounded-[var(--radius-sm)] border px-2.5 py-1.5 text-[11px] ${
                isCurrent
                  ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] font-semibold text-[var(--accent-primary)]'
                  : isDone
                    ? 'border-[var(--success-fg)]/35 bg-[var(--success-bg)]/50 text-[var(--success-fg)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-muted)]'
              }`}
            >
              <span className="block truncate">{st.label}</span>
            </div>
          );
        })}
      </div>
    </section>
  );
};
