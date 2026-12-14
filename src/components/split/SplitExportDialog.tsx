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
  cancelRustSplit,
  executeRustSplit,
  pickSplitOutputDirectory,
  pickSplitSaveFile,
  validateSplitConfigurationBackend,
} from '@/src/services/pdf/splitService';
import { isTauriRuntime } from '@/src/services/tauriBridge';
import {
  useDocumentsStore,
  useExportStore,
  useNotificationStore,
  usePreferencesStore,
  useSplitStore,
  useUIStore,
} from '@/src/stores';
import { formatFileSize } from '@/src/utils/format';

interface SplitExportDialogProps {
  open: boolean;
  onClose: () => void;
  onOpenGeneratedPdf: (filePath: string) => Promise<void>;
  onSplitAnother: () => void;
}

export const SplitExportDialog: React.FC<SplitExportDialogProps> = ({
  open,
  onClose,
  onOpenGeneratedPdf,
  onSplitAnother,
}) => {
  const sourceDocument = useSplitStore((s) => s.sourceDocument);
  const splitMode = useSplitStore((s) => s.splitMode);
  const selectedPages = useSplitStore((s) => s.selectedPages);
  const pageRangesInput = useSplitStore((s) => s.pageRangesInput);
  const preserveRangeOrder = useSplitStore((s) => s.preserveRangeOrder);
  const splitInterval = useSplitStore((s) => s.splitInterval);
  const groupCount = useSplitStore((s) => s.groupCount);
  const outputGroups = useSplitStore((s) => s.outputGroups);
  const exportSettings = useSplitStore((s) => s.exportSettings);
  const processingStatus = useSplitStore((s) => s.processingStatus);
  const processingProgress = useSplitStore((s) => s.processingProgress);
  const processingError = useSplitStore((s) => s.processingError);
  const lastSplitResult = useSplitStore((s) => s.lastSplitResult);

  const setExportSettings = useSplitStore((s) => s.setExportSettings);
  const startSplit = useSplitStore((s) => s.startSplit);
  const updateSplitProgress = useSplitStore((s) => s.updateSplitProgress);
  const completeSplit = useSplitStore((s) => s.completeSplit);
  const failSplit = useSplitStore((s) => s.failSplit);
  const resetSplitStatus = useSplitStore((s) => s.resetSplitStatus);

  const defaultExportDirectory = usePreferencesStore(
    (s) => s.defaultExportDirectory
  );
  const addHistoryEntry = useDocumentsStore((s) => s.addHistoryEntry);
  const enqueueExportJob = useExportStore((s) => s.enqueueExportJob);
  const setManagerOpen = useExportStore((s) => s.setManagerOpen);
  const notify = useNotificationStore((s) => s.notify);
  const showToast = useUIStore((s) => s.showToast);

  const [singleFileSavePath, setSingleFileSavePath] = useState('');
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

  const isSingleExtraction =
    splitMode === 'selected' && outputGroups.length === 1;
  const activeGroups =
    exportSettings.exportScope === 'selected' && !isSingleExtraction
      ? outputGroups.filter((g) => g.selected)
      : outputGroups;

  const isProcessing =
    processingStatus === 'reading' ||
    processingStatus === 'preparing' ||
    processingStatus === 'extracting' ||
    processingStatus === 'writing' ||
    processingStatus === 'validating';

  const resolvedDirectory =
    exportSettings.outputDirectory || defaultExportDirectory;

  const handleChooseLocation = async () => {
    if (isSingleExtraction) {
      const picked = await pickSplitSaveFile(
        outputGroups[0]?.name || exportSettings.customFilename,
        resolvedDirectory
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
      setSingleFileSavePath(picked);
      const normalized = picked.replace(/\\/g, '/');
      const idx = normalized.lastIndexOf('/');
      setExportSettings({
        customFilename: idx >= 0 ? normalized.slice(idx + 1) : normalized,
        outputDirectory: idx >= 0 ? picked.slice(0, idx) : resolvedDirectory,
        overwriteConfirmed: true,
      });
    } else {
      const pickedDir = await pickSplitOutputDirectory(resolvedDirectory);
      if (!pickedDir) {
        if (!runningTauri) {
          showToast(
            'Native OS folder picker runs inside the Tauri desktop app.',
            'info'
          );
        }
        return;
      }
      setExportSettings({ outputDirectory: pickedDir });
    }
  };

  const handleStartSplit = async () => {
    if (activeGroups.length === 0) {
      failSplit('error', 'Select at least one output group to export.');
      return;
    }

    let finalSingleFilePath = singleFileSavePath;
    let finalOutputDir = resolvedDirectory;

    if (runningTauri) {
      if (isSingleExtraction && !finalSingleFilePath.trim()) {
        const picked = await pickSplitSaveFile(
          activeGroups[0].name,
          resolvedDirectory
        );
        if (!picked) return;
        finalSingleFilePath = picked;
        setSingleFileSavePath(picked);
        setExportSettings({ overwriteConfirmed: true });
      } else if (!isSingleExtraction && resolvedDirectory.startsWith('~')) {
        const pickedDir = await pickSplitOutputDirectory(undefined);
        if (!pickedDir) return;
        finalOutputDir = pickedDir;
        setExportSettings({ outputDirectory: pickedDir });
      }
    }

    setIsCancelling(false);
    startSplit();

    try {
      const validation = await validateSplitConfigurationBackend({
        sourcePath: sourceDocument.filePath,
        password: sourceDocument.sessionPassword,
        mode: splitMode,
        selectedPages,
        rangeExpression: pageRangesInput,
        preserveRangeOrder,
        interval: splitInterval,
        groupCount,
        filenamePrefix: exportSettings.filenamePrefix,
      });

      if (!validation.valid) {
        failSplit(
          'error',
          validation.errors[0]?.message ?? 'Split configuration is invalid.'
        );
        return;
      }

      const summary = await executeRustSplit(
        {
          mode: splitMode,
          sourcePath: sourceDocument.filePath,
          password: sourceDocument.sessionPassword,
          outputFilePath: finalSingleFilePath || undefined,
          outputDirectory: finalOutputDir,
          filenamePrefix: exportSettings.filenamePrefix,
          rangeExpression: pageRangesInput,
          preserveRangeOrder,
          interval: splitInterval,
          groupCount,
          overwrite: exportSettings.overwriteConfirmed,
          groups: activeGroups,
        },
        (evt) => updateSplitProgress(evt)
      );

      const firstFile = summary.generatedFiles[0];
      const report = firstFile
        ? await validatePdfOutputBackend({
            outputPath: firstFile.filePath,
            operationType: isSingleExtraction ? 'extract' : 'split',
            expectedPageCount: firstFile.pageCount,
          })
        : null;

      completeSplit(summary);

      const generatedNames = summary.generatedFiles.map((f) => f.fileName);
      addHistoryEntry({
        id: `split-${Date.now()}`,
        operation: 'Split PDF',
        sourceNames: [sourceDocument.name],
        outputName:
          generatedNames.length === 1
            ? generatedNames[0]
            : `${generatedNames.length} PDF files (${generatedNames[0]}...)`,
        outputPath: firstFile?.filePath,
        outputDirectory: summary.outputDirectory,
        outputPaths: summary.generatedFiles.map((f) => f.filePath),
        generatedFileCount: summary.totalOutputFiles,
        sourceCount: 1,
        outputPageCount: summary.totalPagesProcessed,
        outputSizeBytes: summary.totalOutputBytes,
        verificationPassed: summary.validated && (report ? report.valid : true),
        timestamp: new Date().toISOString(),
        status: 'Completed',
        sizeDeltaLabel: `${summary.totalOutputFiles} ${
          summary.totalOutputFiles === 1 ? 'file' : 'files'
        } · ${summary.totalPagesProcessed} pages · ${formatFileSize(
          summary.totalOutputBytes
        )}`,
        isDemoData: false,
      });

      recordDirectToolExportSuccess({
        operation: isSingleExtraction ? 'extract' : 'split',
        sourceNames: [sourceDocument.name],
        sourcePaths: [sourceDocument.filePath],
        outputFileName:
          generatedNames.length === 1
            ? generatedNames[0]
            : `${generatedNames.length} split PDFs`,
        outputDirectory: summary.outputDirectory,
        outputPath: firstFile?.filePath ?? summary.outputDirectory,
        outputPaths: summary.generatedFiles.map((f) => f.filePath),
        pageCount: summary.totalPagesProcessed,
        sizeBytes: summary.totalOutputBytes,
        verified: summary.validated && (report ? report.valid : true),
        warnings: [...summary.warnings, ...(report?.warnings ?? [])],
        validationReport: report,
      });

      showToast(
        `Created ${summary.totalOutputFiles} verified PDF ${
          summary.totalOutputFiles === 1 ? 'file' : 'files'
        }.`,
        'success'
      );

      if (
        exportSettings.openAfterCompletion &&
        summary.generatedFiles.length > 0
      ) {
        await onOpenGeneratedPdf(summary.generatedFiles[0].filePath);
        onClose();
      }
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'PDF split operation failed.';
      const isCancelled = msg.toLowerCase().includes('cancel');
      failSplit(isCancelled ? 'cancelled' : 'error', msg);
      recordDirectToolExportFailure({
        operation: isSingleExtraction ? 'extract' : 'split',
        sourceNames: [sourceDocument.name],
        sourcePaths: [sourceDocument.filePath],
        outputFileName: activeGroups[0]?.name ?? 'PDFusion_Split.pdf',
        outputDirectory: finalOutputDir,
        outputPath: finalSingleFilePath || finalOutputDir,
        error: err,
      });
    }
  };

  const handleQueueSplit = () => {
    if (activeGroups.length === 0) return;
    const op = isSingleExtraction ? 'extract' : 'split';
    const docSnap = { ...sourceDocument };
    const groupsSnap = [...activeGroups];
    const dirSnap = resolvedDirectory;
    const outFileSnap = singleFileSavePath;
    const settingsSnap = { ...exportSettings };
    const modeSnap = splitMode;
    const rangesSnap = pageRangesInput;
    const preserveSnap = preserveRangeOrder;
    const intervalSnap = splitInterval;
    const countSnap = groupCount;

    enqueueExportJob({
      operation: op,
      sourceNames: [docSnap.name],
      sourcePaths: [docSnap.filePath],
      outputFileName:
        groupsSnap.length === 1
          ? groupsSnap[0].name
          : `${groupsSnap.length} split PDFs`,
      outputDirectory: dirSnap,
      outputPath: outFileSnap || `${dirSnap.replace(/\/+$/, '')}/${groupsSnap[0]?.name ?? 'split.pdf'}`,
      executor: async (_job, { reportProgress }) => {
        const summary = await executeRustSplit(
          {
            mode: modeSnap,
            sourcePath: docSnap.filePath,
            password: docSnap.sessionPassword,
            outputFilePath: outFileSnap || undefined,
            outputDirectory: dirSnap,
            filenamePrefix: settingsSnap.filenamePrefix,
            rangeExpression: rangesSnap,
            preserveRangeOrder: preserveSnap,
            interval: intervalSnap,
            groupCount: countSnap,
            overwrite: settingsSnap.overwriteConfirmed,
            groups: groupsSnap,
          },
          (evt) =>
            reportProgress({
              stage: evt.stage,
              percent: evt.percent,
              indeterminate: false,
              message: evt.message,
            })
        );
        const first = summary.generatedFiles[0];
        const report = first
          ? await validatePdfOutputBackend({
              outputPath: first.filePath,
              operationType: op,
              expectedPageCount: first.pageCount,
            })
          : undefined;
        addHistoryEntry({
          id: `split-q-${Date.now()}`,
          operation: 'Split PDF',
          sourceNames: [docSnap.name],
          outputName:
            summary.generatedFiles.length === 1
              ? summary.generatedFiles[0].fileName
              : `${summary.totalOutputFiles} PDF files`,
          outputPath: first?.filePath,
          outputDirectory: summary.outputDirectory,
          outputPaths: summary.generatedFiles.map((f) => f.filePath),
          generatedFileCount: summary.totalOutputFiles,
          sourceCount: 1,
          outputPageCount: summary.totalPagesProcessed,
          outputSizeBytes: summary.totalOutputBytes,
          verificationPassed: summary.validated && (report ? report.valid : true),
          timestamp: new Date().toISOString(),
          status: 'Completed',
          sizeDeltaLabel: `${summary.totalOutputFiles} files · ${summary.totalPagesProcessed} pages`,
          isDemoData: false,
        });
        return {
          outputPath: first?.filePath ?? summary.outputDirectory,
          outputPaths: summary.generatedFiles.map((f) => f.filePath),
          outputDirectory: summary.outputDirectory,
          outputFileName: first?.fileName ?? 'Split PDFs',
          fileSizeBytes: summary.totalOutputBytes,
          pageCount: summary.totalPagesProcessed,
          verified: summary.validated && (report ? report.valid : true),
          validationReport: report,
          warnings: [...summary.warnings, ...(report?.warnings ?? [])],
        };
      },
    });
    notify({
      tone: 'info',
      title: 'Added Split to Queue',
      message: `${groupsSnap.length} split output(s) queued in Export Manager.`,
    });
    onClose();
    setManagerOpen(true);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="split-export-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]"
    >
      <div className="w-full max-w-lg rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-card)] p-6 shadow-[var(--shadow-elevated)]">
        <div className="flex items-start justify-between gap-3 border-b border-[var(--border-subtle)] pb-4">
          <div>
            <h2
              id="split-export-title"
              className="text-base font-semibold text-[var(--text-primary)]"
            >
              {processingStatus === 'completed'
                ? 'Split Export Completed'
                : isProcessing
                  ? 'Splitting PDF Document'
                  : 'Export Split PDFs'}
            </h2>
            <p className="mt-1 text-xs text-[var(--text-secondary)] tabular-nums">
              {activeGroups.length} output{' '}
              {activeGroups.length === 1 ? 'PDF' : 'PDFs'} from{' '}
              {sourceDocument.name}
            </p>
          </div>

          {!isProcessing ? (
            <button
              type="button"
              onClick={() => {
                resetSplitStatus();
                onClose();
              }}
              aria-label="Close split export dialog"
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

            {processingProgress.totalDocuments ? (
              <p className="font-mono-tabular text-xs text-[var(--text-muted)]">
                Document {processingProgress.currentDocumentIndex ?? 0} of{' '}
                {processingProgress.totalDocuments}
                {processingProgress.currentOutputName
                  ? ` · ${processingProgress.currentOutputName}`
                  : ''}
              </p>
            ) : null}

            <div className="flex justify-end pt-2">
              <Button
                variant="secondary"
                size="sm"
                disabled={isCancelling}
                onClick={() => {
                  setIsCancelling(true);
                  void cancelRustSplit();
                }}
              >
                {isCancelling ? 'Cancelling...' : 'Cancel Split'}
              </Button>
            </div>
          </div>
        ) : processingStatus === 'completed' && lastSplitResult ? (
          <div className="space-y-4 py-5">
            <div className="flex items-start gap-3 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--success-bg)]/60 p-4">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[var(--success-fg)]" />
              <div className="min-w-0 space-y-1 text-xs">
                <p className="font-semibold text-[var(--text-primary)]">
                  Generated {lastSplitResult.totalOutputFiles} verified PDF{' '}
                  {lastSplitResult.totalOutputFiles === 1 ? 'file' : 'files'}
                </p>
                <p className="break-all font-mono-tabular text-[var(--text-secondary)]">
                  {lastSplitResult.outputDirectory}
                </p>
                <p className="text-[var(--text-secondary)] tabular-nums">
                  {lastSplitResult.totalPagesProcessed} pages written ·{' '}
                  {formatFileSize(lastSplitResult.totalOutputBytes)} total
                </p>
              </div>
            </div>

            <div className="max-h-40 space-y-1.5 overflow-y-auto">
              {lastSplitResult.generatedFiles.map((file) => (
                <div
                  key={file.filePath}
                  className="flex items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/40 px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <p className="truncate font-mono-tabular font-medium text-[var(--text-primary)]">
                      {file.fileName}
                    </p>
                    <p className="text-[11px] text-[var(--text-muted)] tabular-nums">
                      {file.pageCount} pages · {formatFileSize(file.sizeBytes)}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <Button
                      variant="ghost"
                      size="sm"
                      leftIcon={<FolderSearch className="h-3.5 w-3.5" />}
                      onClick={() =>
                        void revealFileInFolder(file.filePath).catch((e) =>
                          showToast(
                            e instanceof Error ? e.message : 'Folder unavailable.',
                            'info'
                          )
                        )
                      }
                    >
                      Folder
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      leftIcon={<ExternalLink className="h-3.5 w-3.5" />}
                      onClick={() => {
                        void onOpenGeneratedPdf(file.filePath);
                        onClose();
                      }}
                    >
                      Open
                    </Button>
                  </div>
                </div>
              ))}
            </div>

            {lastSplitResult.warnings.length > 0 ? (
              <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 p-3 text-xs text-[var(--text-secondary)]">
                {lastSplitResult.warnings.map((w) => (
                  <p key={w}>{w}</p>
                ))}
              </div>
            ) : null}

            <div className="flex items-center justify-end gap-2 pt-2">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  resetSplitStatus();
                  onSplitAnother();
                }}
              >
                Split another document
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={() => {
                  resetSplitStatus();
                  onClose();
                }}
              >
                Done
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
                Browser preview active. Running the native{' '}
                <span className="font-mono-tabular font-medium text-[var(--text-primary)]">
                  lopdf
                </span>{' '}
                splitter requires launching the Tauri desktop app.
              </div>
            ) : null}

            <div className="space-y-1.5">
              <label
                htmlFor="split-export-destination"
                className="block text-xs font-medium text-[var(--text-secondary)]"
              >
                {isSingleExtraction ? 'Save file destination' : 'Output folder'}
              </label>
              <div className="flex items-center gap-2">
                <input
                  id="split-export-destination"
                  type="text"
                  value={
                    isSingleExtraction
                      ? singleFileSavePath ||
                        `${resolvedDirectory.replace(/\/+$/, '')}/${
                          activeGroups[0]?.name || 'PDFusion_Extracted.pdf'
                        }`
                      : resolvedDirectory
                  }
                  onChange={(e) =>
                    isSingleExtraction
                      ? setSingleFileSavePath(e.target.value)
                      : setExportSettings({ outputDirectory: e.target.value })
                  }
                  className="h-9 min-w-0 flex-1 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 font-mono-tabular text-xs text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
                />
                <Button
                  variant="secondary"
                  size="sm"
                  leftIcon={<FolderOpen className="h-3.5 w-3.5" />}
                  onClick={() => void handleChooseLocation()}
                >
                  Choose...
                </Button>
              </div>
            </div>

            {outputGroups.length > 1 ? (
              <div className="flex items-center justify-between gap-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/40 p-2.5 text-xs">
                <span className="font-medium text-[var(--text-secondary)]">
                  Export scope
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setExportSettings({ exportScope: 'all' })}
                    className={`rounded-[var(--radius-sm)] px-2.5 py-1 text-xs font-medium ${
                      exportSettings.exportScope === 'all'
                        ? 'bg-[var(--accent-primary)] text-white'
                        : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]'
                    }`}
                  >
                    All ({outputGroups.length})
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setExportSettings({ exportScope: 'selected' })
                    }
                    className={`rounded-[var(--radius-sm)] px-2.5 py-1 text-xs font-medium ${
                      exportSettings.exportScope === 'selected'
                        ? 'bg-[var(--accent-primary)] text-white'
                        : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]'
                    }`}
                  >
                    Selected ({outputGroups.filter((g) => g.selected).length})
                  </button>
                </div>
              </div>
            ) : null}

            <div className="space-y-3 border-t border-[var(--border-subtle)] pt-4">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <label
                    htmlFor="split-overwrite-switch"
                    className="text-xs font-medium text-[var(--text-primary)]"
                  >
                    Allow overwriting existing files
                  </label>
                  <p className="text-[11px] text-[var(--text-muted)]">
                    Original source PDF is always protected and never modified.
                  </p>
                </div>
                <Switch
                  id="split-overwrite-switch"
                  label="Allow overwriting existing files"
                  checked={exportSettings.overwriteConfirmed}
                  onChange={(checked) =>
                    setExportSettings({ overwriteConfirmed: checked })
                  }
                />
              </div>

              <div className="flex items-center justify-between gap-4">
                <div>
                  <label
                    htmlFor="split-open-after-switch"
                    className="text-xs font-medium text-[var(--text-primary)]"
                  >
                    Open first generated PDF after completion
                  </label>
                  <p className="text-[11px] text-[var(--text-muted)]">
                    Opens in PDFusion’s built-in document viewer immediately.
                  </p>
                </div>
                <Switch
                  id="split-open-after-switch"
                  label="Open first generated PDF after completion"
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
                  resetSplitStatus();
                  onClose();
                }}
              >
                Cancel
              </Button>
              {runningTauri ? (
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={activeGroups.length === 0}
                  onClick={handleQueueSplit}
                >
                  Add to Queue
                </Button>
              ) : null}
              <Button
                variant="primary"
                size="sm"
                disabled={activeGroups.length === 0}
                onClick={() => void handleStartSplit()}
              >
                Export {activeGroups.length}{' '}
                {activeGroups.length === 1 ? 'PDF' : 'PDFs'}
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
