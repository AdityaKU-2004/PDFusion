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
import { revealFileInFolder } from '@/src/services/pdf/mergeService';
import {
  cancelRustOrganize,
  executeRustOrganize,
  pickOrganizeSaveFile,
} from '@/src/services/pdf/organizeService';
import { isTauriRuntime } from '@/src/services/tauriBridge';
import {
  sanitizeOutputFileName,
  useDocumentsStore,
  useExportStore,
  useNotificationStore,
  useOrganizeStore,
  usePreferencesStore,
  useUIStore,
} from '@/src/stores';
import { formatFileSize } from '@/src/utils/format';

interface OrganizeExportDialogProps {
  open: boolean;
  onClose: () => void;
  onOpenOrganizedPdf: (outputPath: string) => Promise<void>;
  onOrganizeAnother: () => void;
}

export const OrganizeExportDialog: React.FC<OrganizeExportDialogProps> = ({
  open,
  onClose,
  onOpenOrganizedPdf,
  onOrganizeAnother,
}) => {
  const sourceDocument = useOrganizeStore((s) => s.sourceDocument);
  const orderedPages = useOrganizeStore((s) => s.orderedPages);
  const deletedPages = useOrganizeStore((s) => s.deletedPages);
  const exportSettings = useOrganizeStore((s) => s.exportSettings);
  const processingStatus = useOrganizeStore((s) => s.processingStatus);
  const processingProgress = useOrganizeStore((s) => s.processingProgress);
  const processingError = useOrganizeStore((s) => s.processingError);
  const lastOrganizeResult = useOrganizeStore((s) => s.lastOrganizeResult);

  const setExportSettings = useOrganizeStore((s) => s.setExportSettings);
  const startOrganize = useOrganizeStore((s) => s.startOrganize);
  const updateOrganizeProgress = useOrganizeStore(
    (s) => s.updateOrganizeProgress
  );
  const completeOrganize = useOrganizeStore((s) => s.completeOrganize);
  const failOrganize = useOrganizeStore((s) => s.failOrganize);
  const resetOrganizeStatus = useOrganizeStore((s) => s.resetOrganizeStatus);

  const defaultExportDirectory = usePreferencesStore(
    (s) => s.defaultExportDirectory
  );
  const addHistoryEntry = useDocumentsStore((s) => s.addHistoryEntry);
  const enqueueExportJob = useExportStore((s) => s.enqueueExportJob);
  const setManagerOpen = useExportStore((s) => s.setManagerOpen);
  const notify = useNotificationStore((s) => s.notify);
  const showToast = useUIStore((s) => s.showToast);

  const [isCancelling, setIsCancelling] = useState(false);

  const runningTauri = isTauriRuntime();

  useEffect(() => {
    if (open && !exportSettings.outputDirectory) {
      setExportSettings({ outputDirectory: defaultExportDirectory });
    }
  }, [
    defaultExportDirectory,
    exportSettings.outputDirectory,
    open,
    setExportSettings,
  ]);

  if (!open || !sourceDocument) return null;

  const isProcessing =
    processingStatus === 'reading' ||
    processingStatus === 'preparing' ||
    processingStatus === 'extracting' ||
    processingStatus === 'transforming' ||
    processingStatus === 'writing' ||
    processingStatus === 'validating';

  const resolvedTargetPath = (() => {
    if (exportSettings.outputPath.trim()) {
      return exportSettings.outputPath.trim();
    }
    const cleanDir = (
      exportSettings.outputDirectory || defaultExportDirectory
    ).replace(/\/+$/, '');
    const cleanName = (
      exportSettings.fileName || 'PDFusion_Organized.pdf'
    ).trim();
    const withExt = cleanName.toLowerCase().endsWith('.pdf')
      ? cleanName
      : `${cleanName}.pdf`;
    return cleanDir ? `${cleanDir}/${withExt}` : withExt;
  })();

  const rotatedCount = orderedPages.filter((p) => p.rotationDelta !== 0).length;
  const duplicatedCount = orderedPages.filter((p) => p.isDuplicate).length;

  const handleBrowseSave = async () => {
    const picked = await pickOrganizeSaveFile(
      exportSettings.fileName || 'PDFusion_Organized.pdf',
      exportSettings.outputDirectory || defaultExportDirectory
    );
    if (!picked) {
      if (!runningTauri) {
        showToast(
          'Native OS save dialog runs inside the Tauri desktop app.',
          'info'
        );
      }
      return;
    }

    const normalized = picked.replace(/\\/g, '/');
    const idx = normalized.lastIndexOf('/');
    setExportSettings({
      outputPath: picked,
      fileName: idx >= 0 ? normalized.slice(idx + 1) : normalized,
      outputDirectory:
        idx >= 0 ? picked.slice(0, idx) : exportSettings.outputDirectory,
      overwriteConfirmed: true,
    });
  };

  const handleStartOrganize = async () => {
    if (orderedPages.length === 0) {
      failOrganize('error', 'Cannot export an empty PDF.');
      return;
    }

    let finalPath = resolvedTargetPath;
    if (runningTauri && !exportSettings.outputPath.trim()) {
      const picked = await pickOrganizeSaveFile(
        exportSettings.fileName || 'PDFusion_Organized.pdf',
        exportSettings.outputDirectory || defaultExportDirectory
      );
      if (!picked) return;
      finalPath = picked;
      const normalized = picked.replace(/\\/g, '/');
      const idx = normalized.lastIndexOf('/');
      setExportSettings({
        outputPath: picked,
        fileName: idx >= 0 ? normalized.slice(idx + 1) : normalized,
        outputDirectory:
          idx >= 0 ? picked.slice(0, idx) : exportSettings.outputDirectory,
        overwriteConfirmed: true,
      });
    }

    setIsCancelling(false);
    startOrganize();

    try {
      const summary = await executeRustOrganize(
        {
          sourcePath: sourceDocument.filePath,
          outputPath: finalPath,
          overwrite: exportSettings.overwriteConfirmed,
          password: sourceDocument.sessionPassword,
          pages: orderedPages.map((p) => ({
            originalPageNumber: p.originalPageNumber,
            rotationDelta: p.rotationDelta,
          })),
        },
        (evt) => updateOrganizeProgress(evt)
      );

      const report = await validatePdfOutputBackend({
        outputPath: summary.outputPath,
        operationType: 'organize',
        expectedPageCount: summary.totalPages,
      });

      completeOrganize(summary);

      addHistoryEntry({
        id: `organize-${Date.now()}`,
        operation: 'Organize Pages',
        sourceNames: [sourceDocument.name],
        outputName: summary.outputFileName,
        outputPath: summary.outputPath,
        outputDirectory: summary.outputDirectory,
        outputPaths: [summary.outputPath],
        generatedFileCount: 1,
        sourceCount: 1,
        outputPageCount: summary.totalPages,
        outputSizeBytes: summary.outputSizeBytes,
        verificationPassed: summary.validated && report.valid,
        timestamp: new Date().toISOString(),
        status: 'Completed',
        sizeDeltaLabel: `${summary.totalPages} pages · ${formatFileSize(
          summary.outputSizeBytes
        )}`,
        isDemoData: false,
      });

      recordDirectToolExportSuccess({
        operation: 'organize',
        sourceNames: [sourceDocument.name],
        sourcePaths: [sourceDocument.filePath],
        outputFileName: summary.outputFileName,
        outputDirectory: summary.outputDirectory,
        outputPath: summary.outputPath,
        pageCount: summary.totalPages,
        sizeBytes: summary.outputSizeBytes,
        verified: summary.validated && report.valid,
        warnings: [...summary.warnings, ...report.warnings],
        validationReport: report,
      });

      showToast(
        `Saved ${summary.totalPages} organized pages to ${summary.outputFileName}.`,
        'success'
      );

      if (exportSettings.openAfterCompletion) {
        await onOpenOrganizedPdf(summary.outputPath);
        onClose();
      }
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'PDF organization failed.';
      const isCancelled = msg.toLowerCase().includes('cancel');
      failOrganize(isCancelled ? 'cancelled' : 'error', msg);
      recordDirectToolExportFailure({
        operation: 'organize',
        sourceNames: [sourceDocument.name],
        sourcePaths: [sourceDocument.filePath],
        outputFileName: exportSettings.fileName || 'PDFusion_Organized.pdf',
        outputDirectory: exportSettings.outputDirectory || defaultExportDirectory,
        outputPath: finalPath,
        error: err,
      });
    }
  };

  const handleQueueOrganize = () => {
    if (orderedPages.length === 0) return;
    const cleanName = sanitizeOutputFileName(
      exportSettings.fileName || 'PDFusion_Organized.pdf'
    );
    const dir = (
      exportSettings.outputDirectory || defaultExportDirectory
    ).replace(/\/+$/, '');
    const queuedPath = exportSettings.outputPath.trim() || `${dir}/${cleanName}`;
    const docSnap = { ...sourceDocument };
    const pagesSnap = orderedPages.map((p) => ({
      originalPageNumber: p.originalPageNumber,
      rotationDelta: p.rotationDelta,
    }));
    const overwrite = exportSettings.overwriteConfirmed;

    enqueueExportJob({
      operation: 'organize',
      sourceNames: [docSnap.name],
      sourcePaths: [docSnap.filePath],
      outputFileName: cleanName,
      outputDirectory: dir,
      outputPath: queuedPath,
      executor: async (job, { reportProgress }) => {
        const summary = await executeRustOrganize(
          {
            sourcePath: docSnap.filePath,
            outputPath: job.outputPath,
            overwrite,
            password: docSnap.sessionPassword,
            pages: pagesSnap,
          },
          (evt) =>
            reportProgress({
              stage: evt.stage,
              percent: evt.percent,
              indeterminate: false,
              message: evt.message,
            })
        );
        const report = await validatePdfOutputBackend({
          outputPath: summary.outputPath,
          operationType: 'organize',
          expectedPageCount: summary.totalPages,
        });
        addHistoryEntry({
          id: `organize-q-${Date.now()}`,
          operation: 'Organize Pages',
          sourceNames: [docSnap.name],
          outputName: summary.outputFileName,
          outputPath: summary.outputPath,
          outputDirectory: summary.outputDirectory,
          outputPaths: [summary.outputPath],
          generatedFileCount: 1,
          sourceCount: 1,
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
          outputDirectory: summary.outputDirectory,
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
      title: 'Added Organize to Queue',
      message: `${cleanName} queued in Export Manager.`,
    });
    onClose();
    setManagerOpen(true);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="organize-export-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]"
    >
      <div className="w-full max-w-lg rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-card)] p-6 shadow-[var(--shadow-elevated)]">
        <div className="flex items-start justify-between gap-3 border-b border-[var(--border-subtle)] pb-4">
          <div>
            <h2
              id="organize-export-title"
              className="text-base font-semibold text-[var(--text-primary)]"
            >
              {processingStatus === 'completed'
                ? 'Organized PDF Saved'
                : isProcessing
                  ? 'Applying Page Transformations'
                  : 'Export Organized PDF'}
            </h2>
            <p className="mt-1 text-xs text-[var(--text-secondary)] tabular-nums">
              {orderedPages.length} output pages · {rotatedCount} rotated ·{' '}
              {deletedPages.length} deleted · {duplicatedCount} duplicated
            </p>
          </div>

          {!isProcessing ? (
            <button
              type="button"
              onClick={() => {
                resetOrganizeStatus();
                onClose();
              }}
              aria-label="Close organize export dialog"
              className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
            >
              <X className="h-4 w-4" />
            </button>
          ) : null}
        </div>

        {isProcessing ? (
          <div className="space-y-4 py-6">
            <div className="flex items-center justify-between text-xs">
              <div className="flex items-center gap-2 font-medium text-[var(--text-primary)]">
                <Loader2 className="h-4 w-4 animate-spin text-[var(--accent-primary)]" />
                <span>{processingProgress.message}</span>
              </div>
              <span className="font-mono-tabular font-semibold text-[var(--accent-primary)]">
                {processingProgress.percent}%
              </span>
            </div>

            <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--bg-elevated)]">
              <div
                className="h-full rounded-full bg-[var(--accent-primary)] transition-all duration-200"
                style={{ width: `${processingProgress.percent}%` }}
              />
            </div>

            <div className="flex justify-end pt-2">
              <Button
                variant="secondary"
                size="sm"
                disabled={isCancelling}
                onClick={() => {
                  setIsCancelling(true);
                  void cancelRustOrganize();
                }}
              >
                {isCancelling ? 'Cancelling...' : 'Cancel Export'}
              </Button>
            </div>
          </div>
        ) : processingStatus === 'completed' && lastOrganizeResult ? (
          <div className="space-y-5 py-5">
            <div className="flex items-start gap-3 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--success-bg)]/60 p-4">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[var(--success-fg)]" />
              <div className="min-w-0 space-y-1 text-xs">
                <p className="font-semibold text-[var(--text-primary)]">
                  Organized PDF written and verified
                </p>
                <p className="break-all font-mono-tabular text-[var(--text-secondary)]">
                  {lastOrganizeResult.outputPath}
                </p>
                <p className="text-[var(--text-secondary)] tabular-nums">
                  {lastOrganizeResult.totalPages} pages ·{' '}
                  {formatFileSize(lastOrganizeResult.outputSizeBytes)}
                </p>
              </div>
            </div>

            {lastOrganizeResult.warnings.length > 0 ? (
              <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 p-3 text-xs text-[var(--text-secondary)]">
                {lastOrganizeResult.warnings.map((w) => (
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
                  void revealFileInFolder(lastOrganizeResult.outputPath).catch(
                    (e) =>
                      showToast(
                        e instanceof Error ? e.message : 'Folder unavailable.',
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
                  resetOrganizeStatus();
                  onOrganizeAnother();
                }}
              >
                Organize another
              </Button>
              <Button
                variant="primary"
                size="sm"
                leftIcon={<ExternalLink className="h-3.5 w-3.5" />}
                onClick={() => {
                  void onOpenOrganizedPdf(lastOrganizeResult.outputPath);
                  resetOrganizeStatus();
                  onClose();
                }}
              >
                Open PDF
              </Button>
            </div>
          </div>
        ) : (
          <div className="space-y-4 pt-5">
            {processingError ? (
              <div className="flex items-start gap-2.5 rounded-[var(--radius-md)] border border-red-500/30 bg-red-500/10 p-3 text-xs text-[var(--danger-fg)]">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{processingError}</span>
              </div>
            ) : null}

            {!runningTauri ? (
              <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 p-3 text-xs leading-relaxed text-[var(--text-secondary)]">
                Browser preview active. Applying real page reordering and PDF{' '}
                <span className="font-mono-tabular font-medium text-[var(--text-primary)]">
                  /Rotate
                </span>{' '}
                transformations with <span className="font-mono-tabular">lopdf</span>{' '}
                requires the Tauri desktop runtime.
              </div>
            ) : null}

            <div className="space-y-1.5">
              <label
                htmlFor="organize-filename-input"
                className="block text-xs font-medium text-[var(--text-secondary)]"
              >
                Output filename
              </label>
              <input
                id="organize-filename-input"
                type="text"
                value={exportSettings.fileName}
                onChange={(e) =>
                  setExportSettings({
                    fileName: e.target.value,
                    outputPath: '',
                  })
                }
                placeholder="PDFusion_Organized.pdf"
                className="h-9 w-full rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 font-mono-tabular text-xs text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="organize-destination-input"
                className="block text-xs font-medium text-[var(--text-secondary)]"
              >
                Save destination
              </label>
              <div className="flex items-center gap-2">
                <input
                  id="organize-destination-input"
                  type="text"
                  value={exportSettings.outputPath || resolvedTargetPath}
                  onChange={(e) =>
                    setExportSettings({ outputPath: e.target.value })
                  }
                  className="h-9 min-w-0 flex-1 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 font-mono-tabular text-xs text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
                />
                <Button
                  variant="secondary"
                  size="sm"
                  leftIcon={<FolderOpen className="h-3.5 w-3.5" />}
                  onClick={() => void handleBrowseSave()}
                >
                  Choose...
                </Button>
              </div>
            </div>

            <div className="space-y-3 border-t border-[var(--border-subtle)] pt-4">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <label
                    htmlFor="organize-overwrite-switch"
                    className="text-xs font-medium text-[var(--text-primary)]"
                  >
                    Allow overwriting existing file
                  </label>
                  <p className="text-[11px] text-[var(--text-muted)]">
                    Original source PDF is never overwritten.
                  </p>
                </div>
                <Switch
                  id="organize-overwrite-switch"
                  label="Allow overwriting existing file"
                  checked={exportSettings.overwriteConfirmed}
                  onChange={(checked) =>
                    setExportSettings({ overwriteConfirmed: checked })
                  }
                />
              </div>

              <div className="flex items-center justify-between gap-4">
                <div>
                  <label
                    htmlFor="organize-open-after-switch"
                    className="text-xs font-medium text-[var(--text-primary)]"
                  >
                    Open output in viewer after completion
                  </label>
                  <p className="text-[11px] text-[var(--text-muted)]">
                    Automatically inspect the organized PDF in PDFusion.
                  </p>
                </div>
                <Switch
                  id="organize-open-after-switch"
                  label="Open output in viewer after completion"
                  checked={exportSettings.openAfterCompletion}
                  onChange={(checked) =>
                    setExportSettings({ openAfterCompletion: checked })
                  }
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-3">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  resetOrganizeStatus();
                  onClose();
                }}
              >
                Cancel
              </Button>
              {runningTauri ? (
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={orderedPages.length === 0}
                  onClick={handleQueueOrganize}
                >
                  Add to Queue
                </Button>
              ) : null}
              <Button
                variant="primary"
                size="sm"
                disabled={orderedPages.length === 0}
                onClick={() => void handleStartOrganize()}
              >
                Export Organized PDF
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
