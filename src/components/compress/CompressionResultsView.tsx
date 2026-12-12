import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Columns2,
  Download,
  ExternalLink,
  Eye,
  FolderSearch,
  Trash2,
  XCircle,
} from 'lucide-react';
import { Button } from '@/src/components/ui/Button';
import type { CompressionJobResult } from '@/src/types';
import { formatFileSize } from '@/src/utils/format';

interface CompressionResultsViewProps {
  results: CompressionJobResult[];
  onOpenPreview: (result: CompressionJobResult) => void;
  onOpenOriginal: (result: CompressionJobResult) => void;
  onCompare: (result: CompressionJobResult) => void;
  onSaveAs: (result: CompressionJobResult) => void;
  onDiscardLarger: (result: CompressionJobResult) => void;
  onKeepLarger: (result: CompressionJobResult) => void;
  onRevealInFolder: (filePath: string) => void;
  onClearResults: () => void;
}

function formatDuration(ms: number): string {
  if (ms < 1000) return `${ms} ms`;
  return `${(ms / 1000).toFixed(2)} s`;
}

export const CompressionResultsView: React.FC<CompressionResultsViewProps> = ({
  results,
  onOpenPreview,
  onOpenOriginal,
  onCompare,
  onSaveAs,
  onDiscardLarger,
  onKeepLarger,
  onRevealInFolder,
  onClearResults,
}) => {
  if (results.length === 0) return null;

  const completed = results.filter((r) => r.status === 'completed');
  const totalOrig = completed.reduce((s, r) => s + r.originalSizeBytes, 0);
  const totalComp = completed.reduce((s, r) => s + r.compressedSizeBytes, 0);
  const totalDiff = totalOrig - totalComp;
  const overallSavedPct =
    totalOrig > 0 ? Number(((totalDiff / totalOrig) * 100).toFixed(1)) : 0;
  const overallIncreased = totalComp >= totalOrig && completed.length > 0;

  return (
    <section className="surface-card space-y-5 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] pb-3.5">
        <div>
          <h3 className="text-base font-semibold text-[var(--text-primary)]">
            Compression Results & Before / After Comparison
          </h3>
          <p className="text-xs text-[var(--text-secondary)] tabular-nums">
            {completed.length} of {results.length} completed ·{' '}
            {completed.length > 0 ? (
              overallIncreased ? (
                <span className="font-medium text-[var(--warning-fg)]">
                  Output larger by {formatFileSize(Math.abs(totalDiff))}
                </span>
              ) : (
                <span className="font-medium text-[var(--success-fg)]">
                  Saved {formatFileSize(Math.max(0, totalDiff))} ({overallSavedPct}% reduction)
                </span>
              )
            ) : (
              <span>No output files committed</span>
            )}
          </p>
        </div>

        <Button variant="ghost" size="sm" onClick={onClearResults}>
          Clear Results
        </Button>
      </div>

      {/* Aggregate Size Bar when at least 1 completed */}
      {completed.length > 0 ? (
        <div className="space-y-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
            <div>
              <span className="text-[var(--text-muted)]">Original Total: </span>
              <span className="font-mono-tabular font-semibold text-[var(--text-primary)]">
                {formatFileSize(totalOrig)}
              </span>
            </div>
            <div>
              <span className="text-[var(--text-muted)]">Compressed Total: </span>
              <span className="font-mono-tabular font-semibold text-[var(--text-primary)]">
                {formatFileSize(totalComp)}
              </span>
            </div>
            <div>
              <span className="text-[var(--text-muted)]">
                {overallIncreased ? 'Size Change: ' : 'Space Saved: '}
              </span>
              <span
                className={`font-mono-tabular font-semibold ${
                  overallIncreased
                    ? 'text-[var(--warning-fg)]'
                    : 'text-[var(--success-fg)]'
                }`}
              >
                {overallIncreased
                  ? `+${formatFileSize(Math.abs(totalDiff))}`
                  : `${formatFileSize(Math.max(0, totalDiff))} (${overallSavedPct}%)`}
              </span>
            </div>
          </div>

          <div className="space-y-1.5 pt-1">
            <div className="flex items-center gap-2 text-[11px] tabular-nums">
              <span className="w-20 shrink-0 text-[var(--text-muted)]">
                Original
              </span>
              <div className="h-2 flex-1 overflow-hidden rounded-full bg-[var(--bg-card)]">
                <div
                  className="h-full rounded-full bg-[var(--text-muted)]/60"
                  style={{ width: '100%' }}
                />
              </div>
              <span className="font-mono-tabular w-20 text-right text-[var(--text-secondary)]">
                {formatFileSize(totalOrig)}
              </span>
            </div>
            <div className="flex items-center gap-2 text-[11px] tabular-nums">
              <span className="w-20 shrink-0 text-[var(--text-muted)]">
                Compressed
              </span>
              <div className="h-2 flex-1 overflow-hidden rounded-full bg-[var(--bg-card)]">
                <div
                  className={`h-full rounded-full ${
                    overallIncreased
                      ? 'bg-[var(--warning-fg)]'
                      : 'bg-[var(--success-fg)]'
                  }`}
                  style={{
                    width:
                      totalOrig > 0
                        ? `${Math.min(100, Math.max(2, (totalComp / totalOrig) * 100))}%`
                        : '100%',
                  }}
                />
              </div>
              <span className="font-mono-tabular w-20 text-right text-[var(--text-secondary)]">
                {formatFileSize(totalComp)}
              </span>
            </div>
          </div>
        </div>
      ) : null}

      {/* Per-PDF Result Cards */}
      <div className="divide-y divide-[var(--border-subtle)] rounded-[var(--radius-md)] border border-[var(--border-subtle)]">
        {results.map((res) => {
          const isCompleted = res.status === 'completed';
          const isDiscarded = res.status === 'discarded';
          const isFailed = res.status === 'failed';
          const barPct =
            res.originalSizeBytes > 0
              ? Math.min(
                  100,
                  Math.max(
                    2,
                    (res.compressedSizeBytes / res.originalSizeBytes) * 100
                  )
                )
              : 100;

          return (
            <div
              key={`${res.jobId}-${res.documentId}-${res.outputPath}`}
              className="space-y-3 p-4"
            >
              <div className="flex flex-col justify-between gap-3 lg:flex-row lg:items-start">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    {isCompleted ? (
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--success-fg)]" />
                    ) : isFailed ? (
                      <XCircle className="h-4 w-4 shrink-0 text-[var(--danger-fg)]" />
                    ) : (
                      <AlertTriangle className="h-4 w-4 shrink-0 text-[var(--warning-fg)]" />
                    )}
                    <span className="truncate text-sm font-semibold text-[var(--text-primary)]">
                      {res.originalName}
                    </span>
                    <span aria-hidden="true" className="text-[var(--text-muted)]">
                      ·
                    </span>
                    <span className="text-xs text-[var(--text-secondary)]">
                      {res.presetLabel}
                    </span>
                    <span aria-hidden="true" className="text-[var(--text-muted)]">
                      ·
                    </span>
                    <span className="font-mono-tabular text-xs text-[var(--text-muted)]">
                      {formatDuration(res.durationMs)}
                    </span>
                  </div>

                  {res.outputPath && isCompleted ? (
                    <p
                      title={res.outputPath}
                      className="font-mono-tabular truncate text-[11px] text-[var(--text-muted)]"
                    >
                      Saved to: {res.outputPath}
                    </p>
                  ) : res.errorMessage ? (
                    <p className="text-xs text-[var(--danger-fg)]">
                      {res.errorMessage}
                    </p>
                  ) : isDiscarded ? (
                    <p className="text-xs text-[var(--text-secondary)]">
                      Larger compressed file discarded; original PDF preserved untouched.
                    </p>
                  ) : null}
                </div>

                {isCompleted ? (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Button
                      variant="secondary"
                      size="sm"
                      leftIcon={<Eye className="h-3.5 w-3.5" />}
                      onClick={() => onOpenPreview(res)}
                    >
                      Open Preview
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      leftIcon={<ExternalLink className="h-3.5 w-3.5" />}
                      onClick={() => onOpenOriginal(res)}
                    >
                      Open Original
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      leftIcon={<Columns2 className="h-3.5 w-3.5" />}
                      onClick={() => onCompare(res)}
                    >
                      Compare
                    </Button>
                    <Button
                      variant="primary"
                      size="sm"
                      leftIcon={<Download className="h-3.5 w-3.5" />}
                      onClick={() => onSaveAs(res)}
                    >
                      Export
                    </Button>
                    {res.outputPath ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        leftIcon={<FolderSearch className="h-3.5 w-3.5" />}
                        onClick={() => onRevealInFolder(res.outputPath)}
                      >
                        Folder
                      </Button>
                    ) : null}
                  </div>
                ) : null}
              </div>

              {isCompleted ? (
                <>
                  {/* Before / After visual size bar */}
                  <div className="grid gap-3 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/40 p-3 sm:grid-cols-4">
                    <div>
                      <span className="text-[11px] text-[var(--text-muted)]">
                        Original Size
                      </span>
                      <p className="font-mono-tabular mt-0.5 text-xs font-semibold text-[var(--text-primary)]">
                        {formatFileSize(res.originalSizeBytes)}
                      </p>
                    </div>
                    <div>
                      <span className="text-[11px] text-[var(--text-muted)]">
                        Compressed Size
                      </span>
                      <p className="font-mono-tabular mt-0.5 text-xs font-semibold text-[var(--text-primary)]">
                        {formatFileSize(res.compressedSizeBytes)}
                      </p>
                    </div>
                    <div>
                      <span className="text-[11px] text-[var(--text-muted)]">
                        {res.sizeIncreased ? 'Size Increase' : 'Space Saved'}
                      </span>
                      <p
                        className={`font-mono-tabular mt-0.5 text-xs font-semibold ${
                          res.sizeIncreased
                            ? 'text-[var(--warning-fg)]'
                            : 'text-[var(--success-fg)]'
                        }`}
                      >
                        {res.sizeIncreased
                          ? `+${formatFileSize(Math.abs(res.spaceSavedBytes))}`
                          : formatFileSize(Math.max(0, res.spaceSavedBytes))}
                      </p>
                    </div>
                    <div>
                      <span className="text-[11px] text-[var(--text-muted)]">
                        {res.sizeIncreased ? 'Change' : 'Reduction'}
                      </span>
                      <p
                        className={`font-mono-tabular mt-0.5 text-xs font-semibold ${
                          res.sizeIncreased
                            ? 'text-[var(--warning-fg)]'
                            : 'text-[var(--success-fg)]'
                        }`}
                      >
                        {res.sizeIncreased
                          ? 'No size reduction (larger)'
                          : `${res.compressionPercent}%`}
                      </p>
                    </div>

                    <div className="sm:col-span-4">
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-card)]">
                        <div
                          className={`h-full rounded-full ${
                            res.sizeIncreased
                              ? 'bg-[var(--warning-fg)]'
                              : 'bg-[var(--success-fg)]'
                          }`}
                          style={{ width: `${barPct}%` }}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Validation summary */}
                  {res.validation ? (
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-[var(--text-secondary)] tabular-nums">
                      <span className="font-medium text-[var(--success-fg)]">
                        Output Verified
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {res.validation.actualPages}/{res.validation.expectedPages}{' '}
                        pages intact
                      </span>
                      {res.validation.pdfJsRenderVerified ? (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>PDF.js render verified</span>
                        </>
                      ) : null}
                      {res.validation.dimensionsPreserved ? (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>Page dimensions preserved</span>
                        </>
                      ) : null}
                    </div>
                  ) : null}

                  {/* Larger than original warning + discard / keep actions */}
                  {res.sizeIncreased && !res.keptLargerOutput ? (
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-sm)] border border-[var(--warning-fg)]/40 bg-[var(--warning-fg)]/8 px-3.5 py-2.5 text-xs">
                      <div className="flex items-start gap-2">
                        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--warning-fg)]" />
                        <p className="text-[var(--text-secondary)]">
                          Compression increased file size by{' '}
                          <strong className="font-semibold text-[var(--text-primary)]">
                            {formatFileSize(Math.abs(res.spaceSavedBytes))}
                          </strong>{' '}
                          (common for already-optimized PDFs). Discard the larger output or explicitly keep it.
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <Button
                          variant="secondary"
                          size="sm"
                          leftIcon={<Trash2 className="h-3.5 w-3.5 text-[var(--danger-fg)]" />}
                          onClick={() => onDiscardLarger(res)}
                        >
                          Discard Larger Result
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => onKeepLarger(res)}
                        >
                          Keep Anyway
                        </Button>
                      </div>
                    </div>
                  ) : null}
                </>
              ) : null}
            </div>
          );
        })}
      </div>
    </section>
  );
};
