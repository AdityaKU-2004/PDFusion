import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Clock,
  ExternalLink,
  FolderSearch,
  Layers,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  ShieldCheck,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/src/components/ui/Button';
import { importTauriPdfPaths } from '@/src/services/document/documentService';
import { revealFileInFolder } from '@/src/services/pdf/mergeService';
import { isTauriRuntime } from '@/src/services/tauriBridge';
import {
  useDocumentsStore,
  useExportStore,
  useNotificationStore,
  useViewerStore,
} from '@/src/stores';
import type { ExportJobRecord } from '@/src/types';
import { formatFileSize } from '@/src/utils/format';

function formatElapsed(startedAt: string | null, completedAt: string | null): string {
  if (!startedAt) return '0s';
  const startMs = new Date(startedAt).getTime();
  const endMs = completedAt ? new Date(completedAt).getTime() : Date.now();
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs)) return '0s';
  const secs = Math.max(0, Math.round((endMs - startMs) / 1000));
  if (secs < 60) return `${secs}s`;
  return `${Math.floor(secs / 60)}m ${secs % 60}s`;
}

export const ExportManagerModal: React.FC = () => {
  const navigate = useNavigate();
  const managerOpen = useExportStore((s) => s.managerOpen);
  const setManagerOpen = useExportStore((s) => s.setManagerOpen);
  const exportQueue = useExportStore((s) => s.exportQueue);
  const activeExportIds = useExportStore((s) => s.activeExportIds);
  const exportProgress = useExportStore((s) => s.exportProgress);
  const exportSettings = useExportStore((s) => s.exportSettings);
  const queuePaused = useExportStore((s) => s.queuePaused);

  const setQueuePaused = useExportStore((s) => s.setQueuePaused);
  const setExportSettings = useExportStore((s) => s.setExportSettings);
  const moveJobInQueue = useExportStore((s) => s.moveJobInQueue);
  const cancelExportJob = useExportStore((s) => s.cancelExportJob);
  const cancelAllPendingJobs = useExportStore((s) => s.cancelAllPendingJobs);
  const retryFailedJob = useExportStore((s) => s.retryFailedJob);
  const removeExportJob = useExportStore((s) => s.removeExportJob);
  const clearCompletedJobs = useExportStore((s) => s.clearCompletedJobs);

  const documents = useDocumentsStore((s) => s.documents);
  const upsertDocuments = useDocumentsStore((s) => s.upsertDocuments);
  const openViewerTab = useViewerStore((s) => s.openTab);
  const notify = useNotificationStore((s) => s.notify);

  const [expandedReportId, setExpandedReportId] = useState<string | null>(null);
  const [, setTick] = useState(0);

  // Refresh live elapsed timer only while at least one export is running and modal is visible
  useEffect(() => {
    if (!managerOpen || activeExportIds.length === 0) return;
    const timer = window.setInterval(() => {
      setTick((t) => (t + 1) % 1000);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [activeExportIds.length, managerOpen]);

  if (!managerOpen) return null;

  const activeJobs = exportQueue.filter(
    (j) =>
      j.status === 'validating' ||
      j.status === 'processing' ||
      j.status === 'verifying'
  );
  const pendingJobs = exportQueue.filter((j) => j.status === 'pending');
  const finishedJobs = exportQueue
    .filter(
      (j) =>
        j.status === 'completed' ||
        j.status === 'failed' ||
        j.status === 'cancelled'
    )
    .slice()
    .reverse();

  const handleOpenOutputPdf = async (job: ExportJobRecord) => {
    const targetPath = job.outputInfo?.outputPath ?? job.outputPath;
    if (!targetPath) return;

    const existing = documents.find((d) => d.filePath === targetPath);
    if (existing) {
      openViewerTab(existing.id);
      setManagerOpen(false);
      navigate('/viewer');
      return;
    }

    if (!isTauriRuntime()) {
      notify({
        tone: 'info',
        title: 'Desktop Runtime Required',
        message: 'Opening saved files from disk runs inside the Tauri desktop app.',
      });
      return;
    }

    const outcome = await importTauriPdfPaths([targetPath], documents);
    if (outcome.imported.length > 0) {
      upsertDocuments(outcome.imported);
      openViewerTab(outcome.imported[0].id);
      setManagerOpen(false);
      navigate('/viewer');
    } else if (outcome.errors.length > 0) {
      notify({
        tone: 'error',
        title: 'Unable to Open PDF',
        message: outcome.errors[0].reason,
      });
    }
  };

  const handleRevealInFolder = async (job: ExportJobRecord) => {
    const targetPath =
      job.outputInfo?.outputPath ?? job.outputPath ?? job.outputDirectory;
    if (!targetPath) return;
    try {
      await revealFileInFolder(targetPath);
    } catch (err) {
      notify({
        tone: 'warning',
        title: 'Folder Unavailable',
        message:
          err instanceof Error
            ? err.message
            : 'Unable to open output folder on disk.',
      });
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="export-manager-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-[2px]"
    >
      <div className="surface-card flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden">
        {/* Top Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-[var(--radius-md)] bg-[var(--accent-soft)] text-[var(--accent-primary)]">
              <Layers className="h-4.5 w-4.5" />
            </div>
            <div>
              <h2
                id="export-manager-modal-title"
                className="text-base font-semibold text-[var(--text-primary)]"
              >
                Unified Export Manager & Queue
              </h2>
              <p className="text-xs text-[var(--text-secondary)] tabular-nums">
                {activeJobs.length} active · {pendingJobs.length} queued ·{' '}
                {exportProgress.completedCount} completed verified
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Queue max concurrency"
              value={exportSettings.maxConcurrency}
              onChange={(e) =>
                setExportSettings({
                  maxConcurrency: Number(e.target.value) === 2 ? 2 : 1,
                })
              }
              className="h-8 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 text-xs text-[var(--text-primary)]"
            >
              <option value={1}>Sequential (1 job)</option>
              <option value={2}>Parallel (2 jobs)</option>
            </select>

            <Button
              variant="secondary"
              size="sm"
              leftIcon={
                queuePaused ? (
                  <Play className="h-3.5 w-3.5" />
                ) : (
                  <Pause className="h-3.5 w-3.5" />
                )
              }
              onClick={() => setQueuePaused(!queuePaused)}
              className="whitespace-nowrap shrink-0"
            >
              {queuePaused ? 'Resume Queue' : 'Pause Queue'}
            </Button>

            {finishedJobs.length > 0 ? (
              <Button
                variant="ghost"
                size="sm"
                leftIcon={<Trash2 className="h-3.5 w-3.5" />}
                onClick={clearCompletedJobs}
                className="whitespace-nowrap shrink-0"
              >
                Clear Completed
              </Button>
            ) : null}

            <button
              type="button"
              onClick={() => setManagerOpen(false)}
              aria-label="Close export manager"
              className="flex h-8 w-8 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
          {/* Active Jobs */}
          {activeJobs.length > 0 ? (
            <section className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
                  Active Export{activeJobs.length > 1 ? 's' : ''}
                </h3>
                {pendingJobs.length > 0 ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={cancelAllPendingJobs}
                  >
                    Cancel All Active & Queued
                  </Button>
                ) : null}
              </div>

              {activeJobs.map((job) => (
                <div
                  key={job.id}
                  className="rounded-[var(--radius-md)] border border-[var(--accent-primary)]/40 bg-[var(--bg-elevated)]/60 p-4 space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-xs font-semibold text-[var(--text-primary)]">
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--accent-primary)]" />
                        <span>{job.operationLabel}</span>
                        <span className="font-mono-tabular font-normal text-[var(--text-muted)]">
                          · {formatElapsed(job.startedAt, null)}
                        </span>
                      </div>
                      <p className="mt-0.5 truncate font-mono-tabular text-xs text-[var(--text-secondary)]">
                        {job.outputFileName}
                      </p>
                    </div>
                    <Button
                      variant="secondary"
                      size="sm"
                      leftIcon={<XCircle className="h-3.5 w-3.5" />}
                      onClick={() => cancelExportJob(job.id)}
                      className="whitespace-nowrap shrink-0"
                    >
                      Cancel
                    </Button>
                  </div>

                  <div className="flex items-center justify-between text-[11px] text-[var(--text-secondary)]">
                    <span>{job.progressMessage}</span>
                    <span className="font-mono-tabular">
                      {job.indeterminate ? 'Processing...' : `${job.progressPercent}%`}
                    </span>
                  </div>

                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-card)]">
                    <div
                      className={`h-full bg-[var(--accent-primary)] transition-all duration-200 ${
                        job.indeterminate ? 'w-1/2 opacity-80' : ''
                      }`}
                      style={
                        job.indeterminate
                          ? undefined
                          : { width: `${job.progressPercent}%` }
                      }
                    />
                  </div>
                </div>
              ))}
            </section>
          ) : null}

          {/* Pending Queue */}
          {pendingJobs.length > 0 ? (
            <section className="space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
                  Waiting in Queue ({pendingJobs.length})
                </h3>
                <span className="text-[11px] text-[var(--text-muted)]">
                  {queuePaused
                    ? 'Queue paused — click Resume Queue to process'
                    : 'Waiting for worker slot'}
                </span>
              </div>

              <div className="divide-y divide-[var(--border-subtle)] rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-card)]">
                {pendingJobs.map((job, idx) => (
                  <div
                    key={job.id}
                    className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <Clock className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                        <span className="font-medium text-[var(--text-primary)]">
                          #{idx + 1} · {job.operationLabel}
                        </span>
                      </div>
                      <p className="mt-0.5 truncate font-mono-tabular text-[11px] text-[var(--text-secondary)]">
                        {job.outputFileName} ← {job.sourceNames.join(', ')}
                      </p>
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => moveJobInQueue(job.id, 'up')}
                        aria-label="Move job up"
                        className="rounded p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveJobInQueue(job.id, 'down')}
                        aria-label="Move job down"
                        className="rounded p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => cancelExportJob(job.id)}
                      >
                        Cancel
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ) : null}

          {/* Completed & Failed History */}
          <section className="space-y-2">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
              Recent Queue Activity ({finishedJobs.length})
            </h3>

            {finishedJobs.length === 0 && activeJobs.length === 0 && pendingJobs.length === 0 ? (
              <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/40 p-8 text-center">
                <p className="text-sm font-medium text-[var(--text-primary)]">
                  Export queue is empty
                </p>
                <p className="mt-1 text-xs text-[var(--text-secondary)]">
                  Exports from Merge, Split, Organize, Redact, Compress, Metadata, or Workspace appear here with live progress and structural PDF verification.
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                {finishedJobs.map((job) => {
                  const isOk = job.status === 'completed';
                  const isFailed = job.status === 'failed';
                  const report = job.outputInfo?.validationReport;
                  const reportExpanded = expandedReportId === job.id;

                  return (
                    <div
                      key={job.id}
                      className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-card)] p-3.5 text-xs space-y-2"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2">
                            {isOk ? (
                              <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--success-fg)]" />
                            ) : isFailed ? (
                              <AlertCircle className="h-4 w-4 shrink-0 text-[var(--danger-fg)]" />
                            ) : (
                              <XCircle className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />
                            )}
                            <span className="font-semibold text-[var(--text-primary)]">
                              {job.operationLabel}
                            </span>
                            <span className="font-mono-tabular text-[var(--text-secondary)]">
                              {job.outputFileName}
                            </span>
                            <span className="font-mono-tabular text-[11px] text-[var(--text-muted)]">
                              · {formatElapsed(job.startedAt, job.completedAt)}
                            </span>
                          </div>

                          {job.outputInfo ? (
                            <p className="font-mono-tabular text-[11px] text-[var(--text-secondary)] tabular-nums">
                              {job.outputInfo.pageCount ??
                                job.outputInfo.totalPages ??
                                0}{' '}
                              page
                              {(job.outputInfo.pageCount ??
                                job.outputInfo.totalPages ??
                                0) === 1
                                ? ''
                                : 's'}{' '}
                              ·{' '}
                              {formatFileSize(
                                job.outputInfo.fileSizeBytes ??
                                  job.outputInfo.totalSizeBytes ??
                                  0
                              )}{' '}
                              ·{' '}
                              {job.outputInfo.verified
                                ? 'Verified PDF output'
                                : 'Verification incomplete'}
                            </p>
                          ) : job.error ? (
                            <p className="text-[11px] text-[var(--danger-fg)]">
                              {job.error.userMessage}
                            </p>
                          ) : (
                            <p className="text-[11px] text-[var(--text-muted)]">
                              {job.progressMessage}
                            </p>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          {report ? (
                            <Button
                              variant="ghost"
                              size="sm"
                              leftIcon={<ShieldCheck className="h-3.5 w-3.5" />}
                              onClick={() =>
                                setExpandedReportId(reportExpanded ? null : job.id)
                              }
                            >
                              {reportExpanded ? 'Hide Checks' : 'Validation'}
                            </Button>
                          ) : null}

                          {isOk ? (
                            <>
                              <Button
                                variant="secondary"
                                size="sm"
                                leftIcon={<FolderSearch className="h-3.5 w-3.5" />}
                                onClick={() => void handleRevealInFolder(job)}
                              >
                                Folder
                              </Button>
                              <Button
                                variant="primary"
                                size="sm"
                                leftIcon={<ExternalLink className="h-3.5 w-3.5" />}
                                onClick={() => void handleOpenOutputPdf(job)}
                              >
                                Open
                              </Button>
                            </>
                          ) : (
                            <Button
                              variant="secondary"
                              size="sm"
                              leftIcon={<RotateCcw className="h-3.5 w-3.5" />}
                              onClick={() => retryFailedJob(job.id)}
                            >
                              Retry
                            </Button>
                          )}

                          <button
                            type="button"
                            onClick={() => removeExportJob(job.id)}
                            aria-label="Remove queue item"
                            className="rounded p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      {report && reportExpanded ? (
                        <div className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 p-2.5 space-y-1.5 text-[11px]">
                          <div className="grid gap-1.5 sm:grid-cols-2">
                            {report.checks.map((chk) => (
                              <div
                                key={chk.name}
                                className="flex items-center justify-between gap-2 rounded bg-[var(--bg-card)] px-2 py-1"
                              >
                                <span className="text-[var(--text-secondary)]">
                                  {chk.name}
                                </span>
                                <span
                                  className={
                                    chk.passed
                                      ? 'font-medium text-[var(--success-fg)]'
                                      : 'font-medium text-[var(--danger-fg)]'
                                  }
                                >
                                  {chk.passed ? 'Passed' : 'Failed'}
                                </span>
                              </div>
                            ))}
                          </div>
                          {report.warnings.map((w, idx) => (
                            <p key={idx} className="text-[var(--warning-fg)]">
                              · {w}
                            </p>
                          ))}
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};
