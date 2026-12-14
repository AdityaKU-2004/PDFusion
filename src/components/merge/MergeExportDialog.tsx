import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  FolderOpen,
  FolderSearch,
  Loader2,
  X,
} from 'lucide-react';
import { Button } from '@/src/components/ui/Button';
import { Switch } from '@/src/components/ui/Switch';
import {
  recordDirectToolExportFailure,
  recordDirectToolExportSuccess,
  validatePdfOutputBackend,
} from '@/src/services/pdf/exportManagerService';
import {
  buildMergeRequestPayload,
  cancelRustMerge,
  executeRustMerge,
  pickMergeSavePath,
  revealFileInFolder,
  validateMergeSourcesBackend,
} from '@/src/services/pdf/mergeService';
import { isTauriRuntime } from '@/src/services/tauriBridge';
import {
  sanitizeOutputFileName,
  useDocumentsStore,
  useExportStore,
  useMergeStore,
  useNotificationStore,
  usePreferencesStore,
  useUIStore,
} from '@/src/stores';
import { formatFileSize } from '@/src/utils/format';

interface MergeExportDialogProps {
  open: boolean;
  onClose: () => void;
  onOpenMergedPdf: (outputPath: string) => Promise<void>;
  onMergeAnother: () => void;
}

export const MergeExportDialog: React.FC<MergeExportDialogProps> = ({
  open,
  onClose,
  onOpenMergedPdf,
  onMergeAnother,
}) => {
  const sourceDocuments = useMergeStore((s) => s.sourceDocuments);
  const orderedPages = useMergeStore((s) => s.orderedPages);
  const mergeStatus = useMergeStore((s) => s.mergeStatus);
  const mergeProgress = useMergeStore((s) => s.mergeProgress);
  const mergeError = useMergeStore((s) => s.mergeError);
  const lastMergeResult = useMergeStore((s) => s.lastMergeResult);
  const outputSettings = useMergeStore((s) => s.outputSettings);

  const setOutputSettings = useMergeStore((s) => s.setOutputSettings);
  const startMerge = useMergeStore((s) => s.startMerge);
  const updateMergeProgress = useMergeStore((s) => s.updateMergeProgress);
  const completeMerge = useMergeStore((s) => s.completeMerge);
  const failMerge = useMergeStore((s) => s.failMerge);
  const resetMergeState = useMergeStore((s) => s.resetMergeState);

  const defaultExportDirectory = usePreferencesStore(
    (s) => s.defaultExportDirectory
  );
  const addHistoryEntry = useDocumentsStore((s) => s.addHistoryEntry);
  const enqueueExportJob = useExportStore((s) => s.enqueueExportJob);
  const setManagerOpen = useExportStore((s) => s.setManagerOpen);
  const notify = useNotificationStore((s) => s.notify);
  const showToast = useUIStore((s) => s.showToast);

  const [isCancelling, setIsCancelling] = useState(false);

  const selectedPages = orderedPages.filter((p) => p.selected);
  const uniqueDocIds = new Set(selectedPages.map((p) => p.sourceDocumentId));
  const runningTauri = isTauriRuntime();

  useEffect(() => {
    if (open && !outputSettings.outputDirectory) {
      setOutputSettings({ outputDirectory: defaultExportDirectory });
    }
  }, [defaultExportDirectory, open, outputSettings.outputDirectory, setOutputSettings]);

  if (!open) return null;

  const isProcessing =
    mergeStatus === 'preparing' ||
    mergeStatus === 'loading' ||
    mergeStatus === 'processing' ||
    mergeStatus === 'writing' ||
    mergeStatus === 'validating';

  const resolvedTargetPath = (() => {
    if (outputSettings.outputPath.trim()) {
      return outputSettings.outputPath.trim();
    }
    const cleanDir = (
      outputSettings.outputDirectory || defaultExportDirectory
    ).replace(/\/+$/, '');
    const cleanName = (outputSettings.fileName || 'PDFusion_Merged.pdf').trim();
    const withExt = cleanName.toLowerCase().endsWith('.pdf')
      ? cleanName
      : `${cleanName}.pdf`;
    return cleanDir ? `${cleanDir}/${withExt}` : withExt;
  })();

  const handleBrowseSaveLocation = async () => {
    const picked = await pickMergeSavePath(
      outputSettings.fileName || 'PDFusion_Merged.pdf',
      outputSettings.outputDirectory || defaultExportDirectory
    );
    if (!picked) {
      if (!runningTauri) {
        showToast(
          'Native OS save picker runs inside Tauri desktop mode.',
          'info'
        );
      }
      return;
    }

    const normalized = picked.replace(/\\/g, '/');
    const lastSlash = normalized.lastIndexOf('/');
    const fileName =
      lastSlash >= 0 ? normalized.slice(lastSlash + 1) : normalized;
    const outputDirectory =
      lastSlash >= 0 ? picked.slice(0, lastSlash) : outputSettings.outputDirectory;

    setOutputSettings({
      outputPath: picked,
      fileName,
      outputDirectory,
      // Native OS Save dialog already asks user for overwrite confirmation
      overwriteConfirmed: true,
    });
  };

  const handleStartMerge = async () => {
    if (selectedPages.length === 0) {
      failMerge('error', 'Select at least one page before merging.');
      return;
    }

    let targetPath = resolvedTargetPath;
    if (runningTauri && !outputSettings.outputPath.trim()) {
      const picked = await pickMergeSavePath(
        outputSettings.fileName || 'PDFusion_Merged.pdf',
        outputSettings.outputDirectory || defaultExportDirectory
      );
      if (!picked) return;
      targetPath = picked;
      const normalized = picked.replace(/\\/g, '/');
      const lastSlash = normalized.lastIndexOf('/');
      setOutputSettings({
        outputPath: picked,
        fileName: lastSlash >= 0 ? normalized.slice(lastSlash + 1) : normalized,
        outputDirectory:
          lastSlash >= 0 ? picked.slice(0, lastSlash) : outputSettings.outputDirectory,
        overwriteConfirmed: true,
      });
    }

    setIsCancelling(false);
    startMerge();

    const request = buildMergeRequestPayload(
      selectedPages,
      sourceDocuments,
      targetPath,
      outputSettings.overwriteConfirmed
    );

    try {
      const validation = await validateMergeSourcesBackend(request);
      if (!validation.valid) {
        const msg =
          validation.errors[0]?.message ??
          'One or more source PDFs failed validation.';
        failMerge('error', msg);
        return;
      }

      const summary = await executeRustMerge(request, (progressEvt) => {
        updateMergeProgress(progressEvt);
      });

      const validationReport = await validatePdfOutputBackend({
        outputPath: summary.outputPath,
        operationType: 'merge',
        expectedPageCount: summary.totalPages,
      });

      completeMerge(summary);

      const usedSourceNames = Array.from(
        new Set(selectedPages.map((p) => p.sourceDocumentName))
      );
      const usedSourcePaths = Array.from(
        new Set(
          sourceDocuments
            .filter((d) => usedSourceNames.includes(d.name))
            .map((d) => d.filePath)
        )
      );

      addHistoryEntry({
        id: `merge-${Date.now()}`,
        operation: 'Merge PDF',
        sourceNames: usedSourceNames,
        outputName: summary.outputFileName,
        outputPath: summary.outputPath,
        outputDirectory: outputSettings.outputDirectory,
        sourceCount: summary.sourceDocumentCount,
        outputPageCount: summary.totalPages,
        outputSizeBytes: summary.outputSizeBytes,
        verificationPassed: summary.validated && validationReport.valid,
        timestamp: new Date().toISOString(),
        status: 'Completed',
        sizeDeltaLabel: `${summary.totalPages} pages · ${formatFileSize(summary.outputSizeBytes)}`,
        isDemoData: false,
      });

      recordDirectToolExportSuccess({
        operation: 'merge',
        sourceNames: usedSourceNames,
        sourcePaths: usedSourcePaths,
        outputFileName: summary.outputFileName,
        outputDirectory: outputSettings.outputDirectory || defaultExportDirectory,
        outputPath: summary.outputPath,
        pageCount: summary.totalPages,
        sizeBytes: summary.outputSizeBytes,
        verified: summary.validated && validationReport.valid,
        warnings: [...summary.warnings, ...validationReport.warnings],
        validationReport,
      });

      showToast(
        `Merged ${summary.totalPages} pages into ${summary.outputFileName}.`,
        'success'
      );

      if (outputSettings.openAfterCompletion) {
        await onOpenMergedPdf(summary.outputPath);
        onClose();
      }
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'PDF merge failed unexpectedly.';
      const isCancelled = message.toLowerCase().includes('cancel');
      failMerge(isCancelled ? 'cancelled' : 'error', message);
      recordDirectToolExportFailure({
        operation: 'merge',
        sourceNames: Array.from(
          new Set(selectedPages.map((p) => p.sourceDocumentName))
        ),
        sourcePaths: sourceDocuments.map((d) => d.filePath),
        outputFileName: outputSettings.fileName || 'PDFusion_Merged.pdf',
        outputDirectory: outputSettings.outputDirectory || defaultExportDirectory,
        outputPath: targetPath,
        error: err,
      });
    }
  };

  const handleQueueMerge = () => {
    if (selectedPages.length === 0) return;
    const cleanFileName = sanitizeOutputFileName(
      outputSettings.fileName || 'PDFusion_Merged.pdf'
    );
    const dir = (
      outputSettings.outputDirectory || defaultExportDirectory
    ).replace(/\/+$/, '');
    const queuedPath = outputSettings.outputPath.trim() || `${dir}/${cleanFileName}`;
    const usedSourceNames = Array.from(
      new Set(selectedPages.map((p) => p.sourceDocumentName))
    );
    const snapshotPages = [...selectedPages];
    const snapshotDocs = [...sourceDocuments];
    const overwrite = outputSettings.overwriteConfirmed;

    enqueueExportJob({
      operation: 'merge',
      sourceNames: usedSourceNames,
      sourcePaths: snapshotDocs.map((d) => d.filePath),
      outputFileName: cleanFileName,
      outputDirectory: dir,
      outputPath: queuedPath,
      executor: async (job, { reportProgress, signal }) => {
        const req = buildMergeRequestPayload(
          snapshotPages,
          snapshotDocs,
          job.outputPath,
          overwrite
        );
        const validation = await validateMergeSourcesBackend(req);
        if (!validation.valid) {
          throw new Error(
            validation.errors[0]?.message ?? 'Source validation failed.'
          );
        }
        if (signal.aborted) throw new Error('Merge cancelled.');
        const summary = await executeRustMerge(req, (evt) => {
          reportProgress({
            stage: evt.stage,
            percent: evt.percent,
            indeterminate: false,
            message: evt.message,
          });
        });
        reportProgress({
          stage: 'verifying',
          percent: 96,
          indeterminate: false,
          message: 'Verifying merged PDF structure...',
        });
        const report = await validatePdfOutputBackend({
          outputPath: summary.outputPath,
          operationType: 'merge',
          expectedPageCount: summary.totalPages,
        });
        addHistoryEntry({
          id: `merge-q-${Date.now()}`,
          operation: 'Merge PDF',
          sourceNames: usedSourceNames,
          outputName: summary.outputFileName,
          outputPath: summary.outputPath,
          outputDirectory: dir,
          sourceCount: summary.sourceDocumentCount,
          outputPageCount: summary.totalPages,
          outputSizeBytes: summary.outputSizeBytes,
          verificationPassed: summary.validated && report.valid,
          timestamp: new Date().toISOString(),
          status: 'Completed',
          sizeDeltaLabel: `${summary.totalPages} pages · ${formatFileSize(summary.outputSizeBytes)}`,
          isDemoData: false,
        });
        return {
          outputPath: summary.outputPath,
          outputPaths: [summary.outputPath],
          outputDirectory: dir,
          outputFileName: summary.outputFileName,
          fileSizeBytes: summary.outputSizeBytes,
          pageCount: summary.totalPages,
          verified: summary.validated && report.valid,
          validationReport: report,
          warnings: [...summary.warnings, ...report.warnings],
        };
      },
    });

    notify({
      tone: 'info',
      title: 'Added Merge to Queue',
      message: `${cleanFileName} queued in Export Manager.`,
    });
    onClose();
    setManagerOpen(true);
  };

  const handleCancelMerge = async () => {
    setIsCancelling(true);
    await cancelRustMerge();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="merge-export-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]"
    >
      <div className="w-full max-w-lg rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-card)] p-6 shadow-[var(--shadow-elevated)]">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[var(--border-subtle)] pb-4">
          <div>
            <h2
              id="merge-export-title"
              className="text-base font-semibold text-[var(--text-primary)]"
            >
              {mergeStatus === 'completed'
                ? 'Merge Completed'
                : isProcessing
                  ? 'Merging PDF Documents'
                  : 'Export Merged PDF'}
            </h2>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              {selectedPages.length} selected{' '}
              {selectedPages.length === 1 ? 'page' : 'pages'} from{' '}
              {uniqueDocIds.size}{' '}
              {uniqueDocIds.size === 1 ? 'document' : 'documents'}
            </p>
          </div>

          {!isProcessing ? (
            <button
              type="button"
              onClick={() => {
                resetMergeState();
                onClose();
              }}
              aria-label="Close export dialog"
              className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
            >
              <X className="h-4 w-4" />
            </button>
          ) : null}
        </div>

        {/* Body */}
        {isProcessing ? (
          <div className="space-y-4 py-6">
            <div className="flex items-center justify-between text-xs">
              <div className="flex items-center gap-2 font-medium text-[var(--text-primary)]">
                <Loader2 className="h-4 w-4 animate-spin text-[var(--accent-primary)]" />
                <span>{mergeProgress.message}</span>
              </div>
              <span className="font-mono-tabular font-semibold text-[var(--accent-primary)]">
                {mergeProgress.percent}%
              </span>
            </div>

            <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--bg-elevated)]">
              <div
                className="h-full rounded-full bg-[var(--accent-primary)] transition-all duration-200"
                style={{ width: `${mergeProgress.percent}%` }}
              />
            </div>

            {mergeProgress.totalPages ? (
              <p className="font-mono-tabular text-xs text-[var(--text-muted)]">
                Page {mergeProgress.currentPage ?? 0} of {mergeProgress.totalPages}
              </p>
            ) : null}

            <div className="flex justify-end pt-2">
              <Button
                variant="secondary"
                size="sm"
                disabled={isCancelling}
                onClick={() => void handleCancelMerge()}
              >
                {isCancelling ? 'Cancelling...' : 'Cancel Merge'}
              </Button>
            </div>
          </div>
        ) : mergeStatus === 'completed' && lastMergeResult ? (
          <div className="space-y-5 py-5">
            <div className="flex items-start gap-3 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--success-bg)]/60 p-4">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[var(--success-fg)]" />
              <div className="min-w-0 space-y-1 text-xs">
                <p className="font-semibold text-[var(--text-primary)]">
                  Merged PDF saved and verified
                </p>
                <p className="break-all font-mono-tabular text-[var(--text-secondary)]">
                  {lastMergeResult.outputPath}
                </p>
                <p className="text-[var(--text-secondary)] tabular-nums">
                  {lastMergeResult.totalPages} pages ·{' '}
                  {formatFileSize(lastMergeResult.outputSizeBytes)} ·{' '}
                  {lastMergeResult.sourceDocumentCount} source files
                </p>
              </div>
            </div>

            {lastMergeResult.warnings.length > 0 ? (
              <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 p-3 text-xs text-[var(--text-secondary)]">
                {lastMergeResult.warnings.map((w) => (
                  <p key={w}>{w}</p>
                ))}
              </div>
            ) : null}

            <div className="flex flex-wrap items-center justify-end gap-2">
              <Button
                variant="secondary"
                size="sm"
                leftIcon={<FolderSearch className="h-3.5 w-3.5" />}
                onClick={() =>
                  void revealFileInFolder(lastMergeResult.outputPath).catch(
                    (e) =>
                      showToast(
                        e instanceof Error ? e.message : 'Could not open folder.',
                        'info'
                      )
                  )
                }
              >
                Show in folder
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  resetMergeState();
                  onMergeAnother();
                }}
              >
                Merge another document
              </Button>
              <Button
                variant="primary"
                size="sm"
                leftIcon={<ExternalLink className="h-3.5 w-3.5" />}
                onClick={() => {
                  void onOpenMergedPdf(lastMergeResult.outputPath);
                  resetMergeState();
                  onClose();
                }}
              >
                Open PDF
              </Button>
            </div>
          </div>
        ) : (
          <div className="space-y-4 pt-5">
            {mergeError ? (
              <div className="flex items-start gap-2.5 rounded-[var(--radius-md)] border border-red-500/30 bg-red-500/10 p-3 text-xs text-[var(--danger-fg)]">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span className="leading-relaxed">{mergeError}</span>
              </div>
            ) : null}

            {!runningTauri ? (
              <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 p-3 text-xs leading-relaxed text-[var(--text-secondary)]">
                You are viewing PDFusion in browser preview. Executing the native{' '}
                <span className="font-mono-tabular font-medium text-[var(--text-primary)]">
                  lopdf
                </span>{' '}
                merge engine requires launching the Tauri desktop app.
              </div>
            ) : null}

            <div className="space-y-1.5">
              <label
                htmlFor="merge-output-filename"
                className="block text-xs font-medium text-[var(--text-secondary)]"
              >
                Output filename
              </label>
              <input
                id="merge-output-filename"
                type="text"
                value={outputSettings.fileName}
                onChange={(e) =>
                  setOutputSettings({
                    fileName: e.target.value,
                    outputPath: '',
                  })
                }
                placeholder="PDFusion_Merged.pdf"
                className="h-9 w-full rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 font-mono-tabular text-xs text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="merge-output-directory"
                className="block text-xs font-medium text-[var(--text-secondary)]"
              >
                Save destination
              </label>
              <div className="flex items-center gap-2">
                <input
                  id="merge-output-directory"
                  type="text"
                  value={outputSettings.outputPath || resolvedTargetPath}
                  onChange={(e) =>
                    setOutputSettings({ outputPath: e.target.value })
                  }
                  className="h-9 min-w-0 flex-1 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 font-mono-tabular text-xs text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
                />
                <Button
                  variant="secondary"
                  size="sm"
                  leftIcon={<FolderOpen className="h-3.5 w-3.5" />}
                  onClick={() => void handleBrowseSaveLocation()}
                >
                  Choose...
                </Button>
              </div>
            </div>

            <div className="space-y-3 border-t border-[var(--border-subtle)] pt-4">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <label
                    htmlFor="merge-overwrite-switch"
                    className="text-xs font-medium text-[var(--text-primary)]"
                  >
                    Allow overwriting existing file
                  </label>
                  <p className="text-[11px] text-[var(--text-muted)]">
                    Never overwrites source PDFs; protects destination unless enabled.
                  </p>
                </div>
                <Switch
                  id="merge-overwrite-switch"
                  label="Allow overwriting existing file"
                  checked={outputSettings.overwriteConfirmed}
                  onChange={(checked) =>
                    setOutputSettings({ overwriteConfirmed: checked })
                  }
                />
              </div>

              <div className="flex items-center justify-between gap-4">
                <div>
                  <label
                    htmlFor="merge-open-after-switch"
                    className="text-xs font-medium text-[var(--text-primary)]"
                  >
                    Open output in viewer after completion
                  </label>
                  <p className="text-[11px] text-[var(--text-muted)]">
                    Automatically inspect the verified merged PDF in PDFusion.
                  </p>
                </div>
                <Switch
                  id="merge-open-after-switch"
                  label="Open output in viewer after completion"
                  checked={outputSettings.openAfterCompletion}
                  onChange={(checked) =>
                    setOutputSettings({ openAfterCompletion: checked })
                  }
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-3">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  resetMergeState();
                  onClose();
                }}
              >
                Cancel
              </Button>
              {runningTauri ? (
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={selectedPages.length === 0}
                  onClick={handleQueueMerge}
                >
                  Add to Queue
                </Button>
              ) : null}
              <Button
                variant="primary"
                size="sm"
                disabled={selectedPages.length === 0}
                onClick={() => void handleStartMerge()}
              >
                Merge & Export ({selectedPages.length} pages)
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
