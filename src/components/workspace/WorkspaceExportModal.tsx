import React, { useEffect, useMemo, useState } from 'react';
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
  buildBackendPageInputs,
  cancelRustWorkspaceOperation,
  executeApplyWorkspaceOperations,
  executeBulkWorkspaceExport,
  executeExportWorkspacePages,
  pickWorkspaceOutputDirectory,
  pickWorkspaceSaveFile,
  validateWorkspaceExportBackend,
} from '@/src/services/pdf/workspaceService';
import { isTauriRuntime } from '@/src/services/tauriBridge';
import {
  sanitizeOutputFileName,
  useDocumentsStore,
  useExportStore,
  useNotificationStore,
  usePreferencesStore,
  useUIStore,
  useWorkspaceStore,
} from '@/src/stores';
import type { WorkspaceDocumentEntry, WorkspacePageReference } from '@/src/types';
import { formatFileSize } from '@/src/utils/format';
import { buildDefaultWorkspaceExportName } from '@/src/utils/workspaceIndexing';

interface WorkspaceExportModalProps {
  open: boolean;
  initialScope: 'full-document' | 'selected-pages' | 'extract-pages';
  activeDoc: WorkspaceDocumentEntry | null;
  allDocs: WorkspaceDocumentEntry[];
  selectedPages: WorkspacePageReference[];
  onClose: () => void;
  onOpenExportedPdf: (outputPath: string) => Promise<void>;
}

export const WorkspaceExportModal: React.FC<WorkspaceExportModalProps> = ({
  open,
  initialScope,
  activeDoc,
  allDocs,
  selectedPages,
  onClose,
  onOpenExportedPdf,
}) => {
  const defaultExportDirectory = usePreferencesStore(
    (s) => s.defaultExportDirectory
  );
  const addHistoryEntry = useDocumentsStore((s) => s.addHistoryEntry);
  const enqueueExportJob = useExportStore((s) => s.enqueueExportJob);
  const setManagerOpen = useExportStore((s) => s.setManagerOpen);
  const notify = useNotificationStore((s) => s.notify);
  const showToast = useUIStore((s) => s.showToast);

  const processingStatus = useWorkspaceStore((s) => s.processingStatus);
  const processingProgress = useWorkspaceStore((s) => s.processingProgress);
  const processingError = useWorkspaceStore((s) => s.processingError);
  const lastExportResult = useWorkspaceStore((s) => s.lastExportResult);
  const startWorkspaceExport = useWorkspaceStore((s) => s.startWorkspaceExport);
  const updateWorkspaceProgress = useWorkspaceStore(
    (s) => s.updateWorkspaceProgress
  );
  const completeWorkspaceExport = useWorkspaceStore(
    (s) => s.completeWorkspaceExport
  );
  const failWorkspaceExport = useWorkspaceStore((s) => s.failWorkspaceExport);
  const resetWorkspaceExportStatus = useWorkspaceStore(
    (s) => s.resetWorkspaceExportStatus
  );

  const [scope, setScope] = useState<
    'full-document' | 'selected-pages' | 'extract-pages' | 'all-modified'
  >(initialScope);
  const [fileName, setFileName] = useState('');
  const [outputPath, setOutputPath] = useState('');
  const [outputDirectory, setOutputDirectory] = useState(defaultExportDirectory);
  const [overwrite, setOverwrite] = useState(false);
  const [openAfter, setOpenAfter] = useState(false);
  const [isCancelling, setIsCancelling] = useState(false);
  const [validationWarnings, setValidationWarnings] = useState<string[]>([]);

  const runningTauri = isTauriRuntime();

  const modifiedDocs = useMemo(
    () => allDocs.filter((d) => d.modified),
    [allDocs]
  );

  useEffect(() => {
    if (!open || !activeDoc) return;
    const effectiveScope =
      initialScope === 'selected-pages' && selectedPages.length === 0
        ? 'full-document'
        : initialScope;
    setScope(effectiveScope);
    setOutputDirectory(defaultExportDirectory);
    setOutputPath('');
    setValidationWarnings([]);

    const defaultMode =
      effectiveScope === 'selected-pages'
        ? 'selected'
        : effectiveScope === 'extract-pages'
          ? 'extracted'
          : 'organized';
    setFileName(
      buildDefaultWorkspaceExportName(
        activeDoc.customLabel ?? activeDoc.name,
        defaultMode
      )
    );
  }, [activeDoc, defaultExportDirectory, initialScope, open, selectedPages.length]);

  useEffect(() => {
    if (!activeDoc) return;
    const mode =
      scope === 'selected-pages'
        ? 'selected'
        : scope === 'extract-pages'
          ? 'extracted'
          : 'organized';
    setFileName(
      buildDefaultWorkspaceExportName(
        activeDoc.customLabel ?? activeDoc.name,
        mode
      )
    );
    setOutputPath('');
  }, [activeDoc, scope]);

  if (!open || !activeDoc) return null;

  const isProcessing = processingStatus === 'processing';

  const pagesToExport =
    scope === 'selected-pages' || scope === 'extract-pages'
      ? selectedPages.length > 0
        ? selectedPages
        : activeDoc.pages
      : activeDoc.pages;

  const resolvedSinglePath = (() => {
    if (outputPath.trim()) return outputPath.trim();
    const cleanDir = (outputDirectory || defaultExportDirectory).replace(
      /\/+$/,
      ''
    );
    const cleanName = (
      fileName || `${activeDoc.name.replace(/\.pdf$/i, '')}_Organized.pdf`
    ).trim();
    const withExt = cleanName.toLowerCase().endsWith('.pdf')
      ? cleanName
      : `${cleanName}.pdf`;
    return cleanDir ? `${cleanDir}/${withExt}` : withExt;
  })();

  const handleBrowse = async () => {
    if (scope === 'all-modified') {
      const pickedDir = await pickWorkspaceOutputDirectory(outputDirectory);
      if (pickedDir) {
        setOutputDirectory(pickedDir);
      } else if (!runningTauri) {
        showToast(
          'Native OS folder picker runs inside the Tauri desktop app.',
          'info'
        );
      }
      return;
    }

    const picked = await pickWorkspaceSaveFile(fileName, outputDirectory);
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
    setOutputPath(picked);
    setFileName(idx >= 0 ? normalized.slice(idx + 1) : normalized);
    if (idx >= 0) setOutputDirectory(picked.slice(0, idx));
    setOverwrite(true);
  };

  const handleStartExport = async () => {
    setIsCancelling(false);
    setValidationWarnings([]);

    if (scope === 'all-modified') {
      const targetDocs = modifiedDocs.length > 0 ? modifiedDocs : allDocs;
      if (targetDocs.length === 0) {
        failWorkspaceExport('error', 'No workspace documents to export.');
        return;
      }

      let destDir = outputDirectory;
      if (runningTauri && (!destDir || destDir.startsWith('~'))) {
        const picked = await pickWorkspaceOutputDirectory(destDir);
        if (!picked) return;
        destDir = picked;
        setOutputDirectory(picked);
      }

      startWorkspaceExport();
      try {
        const groups = targetDocs.map((doc) => ({
          outputName: buildDefaultWorkspaceExportName(
            doc.customLabel ?? doc.name,
            'organized'
          ),
          pages: buildBackendPageInputs(doc.pages, allDocs),
        }));

        const summary = await executeBulkWorkspaceExport(
          destDir,
          groups,
          overwrite,
          (evt) => updateWorkspaceProgress(evt)
        );
        const firstBulk = summary.outputs[0];
        const bulkRep = firstBulk
          ? await validatePdfOutputBackend({
              outputPath: firstBulk.outputPath,
              operationType: 'workspace_export',
              expectedPageCount: firstBulk.pageCount,
            })
          : null;

        completeWorkspaceExport(summary);

        addHistoryEntry({
          id: `ws-bulk-${Date.now()}`,
          operation: 'Workspace Export',
          sourceNames: targetDocs.map((d) => d.customLabel ?? d.name),
          outputName: `${summary.outputs.length} workspace PDFs`,
          outputDirectory: summary.outputDirectory,
          outputPaths: summary.outputPaths,
          generatedFileCount: summary.outputs.length,
          sourceCount: summary.sourceDocumentCount,
          outputPageCount: summary.totalPages,
          outputSizeBytes: summary.totalSizeBytes,
          verificationPassed: summary.verified && (bulkRep ? bulkRep.valid : true),
          timestamp: new Date().toISOString(),
          status: 'Completed',
          sizeDeltaLabel: `${summary.outputs.length} files · ${summary.totalPages} pages · ${formatFileSize(summary.totalSizeBytes)}`,
          isDemoData: false,
        });

        recordDirectToolExportSuccess({
          operation: 'workspace_export',
          sourceNames: targetDocs.map((d) => d.customLabel ?? d.name),
          sourcePaths: targetDocs.map((d) => d.filePath),
          outputFileName: `${summary.outputs.length} workspace PDFs`,
          outputDirectory: summary.outputDirectory,
          outputPath: firstBulk?.outputPath ?? summary.outputDirectory,
          outputPaths: summary.outputPaths,
          pageCount: summary.totalPages,
          sizeBytes: summary.totalSizeBytes,
          verified: summary.verified && (bulkRep ? bulkRep.valid : true),
          warnings: [...summary.warnings, ...(bulkRep?.warnings ?? [])],
          validationReport: bulkRep,
        });

        showToast(
          `Exported ${summary.outputs.length} workspace documents.`,
          'success'
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Bulk export failed.';
        failWorkspaceExport(
          msg.toLowerCase().includes('cancel') ? 'cancelled' : 'error',
          msg
        );
        recordDirectToolExportFailure({
          operation: 'workspace_export',
          sourceNames: targetDocs.map((d) => d.customLabel ?? d.name),
          sourcePaths: targetDocs.map((d) => d.filePath),
          outputFileName: 'Workspace Bulk Export',
          outputDirectory: destDir,
          outputPath: destDir,
          error: err,
        });
      }
      return;
    }

    if (pagesToExport.length === 0) {
      failWorkspaceExport('error', 'No pages selected to export.');
      return;
    }

    let finalPath = resolvedSinglePath;
    if (runningTauri && !outputPath.trim()) {
      const picked = await pickWorkspaceSaveFile(fileName, outputDirectory);
      if (!picked) return;
      finalPath = picked;
      setOutputPath(picked);
      setOverwrite(true);
    }

    const backendPages = buildBackendPageInputs(pagesToExport, allDocs);
    const check = await validateWorkspaceExportBackend(
      backendPages,
      finalPath,
      overwrite
    );
    if (!check.valid) {
      failWorkspaceExport(
        'error',
        check.reason ?? 'Export validation failed.'
      );
      return;
    }
    setValidationWarnings(check.warnings);

    startWorkspaceExport();
    try {
      const summary =
        scope === 'selected-pages' || scope === 'extract-pages'
          ? await executeExportWorkspacePages(
              backendPages,
              finalPath,
              overwrite,
              (evt) => updateWorkspaceProgress(evt)
            )
          : await executeApplyWorkspaceOperations(
              backendPages,
              finalPath,
              overwrite,
              (evt) => updateWorkspaceProgress(evt)
            );

      const firstOut = summary.outputs[0];
      const uniqueSources = Array.from(
        new Set(pagesToExport.map((p) => p.sourceFileName))
      );
      const uniqueSourcePaths = Array.from(
        new Set(
          pagesToExport
            .map((p) => allDocs.find((d) => d.id === p.sourceDocumentId)?.filePath)
            .filter((v): v is string => Boolean(v))
        )
      );

      const singleRep = firstOut
        ? await validatePdfOutputBackend({
            outputPath: firstOut.outputPath,
            operationType: 'workspace_export',
            expectedPageCount: firstOut.pageCount,
          })
        : null;

      completeWorkspaceExport(summary);

      addHistoryEntry({
        id: `ws-exp-${Date.now()}`,
        operation: 'Workspace Export',
        sourceNames: uniqueSources,
        outputName: firstOut?.outputFileName ?? fileName,
        outputPath: firstOut?.outputPath,
        outputDirectory: summary.outputDirectory,
        outputPaths: summary.outputPaths,
        generatedFileCount: summary.outputs.length,
        sourceCount: summary.sourceDocumentCount,
        outputPageCount: summary.totalPages,
        outputSizeBytes: summary.totalSizeBytes,
        verificationPassed: summary.verified && (singleRep ? singleRep.valid : true),
        timestamp: new Date().toISOString(),
        status: 'Completed',
        sizeDeltaLabel: `${summary.totalPages} pages · ${formatFileSize(summary.totalSizeBytes)}`,
        isDemoData: false,
      });

      recordDirectToolExportSuccess({
        operation: 'workspace_export',
        sourceNames: uniqueSources,
        sourcePaths: uniqueSourcePaths,
        outputFileName: firstOut?.outputFileName ?? fileName,
        outputDirectory: summary.outputDirectory,
        outputPath: firstOut?.outputPath ?? finalPath,
        outputPaths: summary.outputPaths,
        pageCount: summary.totalPages,
        sizeBytes: summary.totalSizeBytes,
        verified: summary.verified && (singleRep ? singleRep.valid : true),
        warnings: [...summary.warnings, ...(singleRep?.warnings ?? [])],
        validationReport: singleRep,
      });

      showToast(
        `Saved ${summary.totalPages} pages to ${firstOut?.outputFileName ?? fileName}.`,
        'success'
      );

      if (openAfter && firstOut?.outputPath) {
        await onOpenExportedPdf(firstOut.outputPath);
        resetWorkspaceExportStatus();
        onClose();
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Workspace export failed.';
      failWorkspaceExport(
        msg.toLowerCase().includes('cancel') ? 'cancelled' : 'error',
        msg
      );
      recordDirectToolExportFailure({
        operation: 'workspace_export',
        sourceNames: Array.from(
          new Set(pagesToExport.map((p) => p.sourceFileName))
        ),
        sourcePaths: allDocs.map((d) => d.filePath),
        outputFileName: fileName,
        outputDirectory,
        outputPath: finalPath,
        error: err,
      });
    }
  };

  const handleQueueWorkspaceExport = () => {
    if (scope === 'all-modified' || pagesToExport.length === 0) return;
    const cleanName = sanitizeOutputFileName(fileName || 'Workspace_Export.pdf');
    const dir = (outputDirectory || defaultExportDirectory).replace(/\/+$/, '');
    const queuedPath = outputPath.trim() || `${dir}/${cleanName}`;
    const pagesSnap = [...pagesToExport];
    const docsSnap = [...allDocs];
    const scopeSnap = scope;
    const overwriteSnap = overwrite;
    const uniqueSources = Array.from(
      new Set(pagesSnap.map((p) => p.sourceFileName))
    );

    enqueueExportJob({
      operation: 'workspace_export',
      sourceNames: uniqueSources,
      sourcePaths: docsSnap.map((d) => d.filePath),
      outputFileName: cleanName,
      outputDirectory: dir,
      outputPath: queuedPath,
      executor: async (job, { reportProgress }) => {
        const backendPages = buildBackendPageInputs(pagesSnap, docsSnap);
        const summary =
          scopeSnap === 'selected-pages' || scopeSnap === 'extract-pages'
            ? await executeExportWorkspacePages(
                backendPages,
                job.outputPath,
                overwriteSnap,
                (evt) =>
                  reportProgress({
                    stage: evt.stage,
                    percent: evt.percent,
                    indeterminate: false,
                    message: evt.message,
                  })
              )
            : await executeApplyWorkspaceOperations(
                backendPages,
                job.outputPath,
                overwriteSnap,
                (evt) =>
                  reportProgress({
                    stage: evt.stage,
                    percent: evt.percent,
                    indeterminate: false,
                    message: evt.message,
                  })
              );
        const firstOut = summary.outputs[0];
        const rep = firstOut
          ? await validatePdfOutputBackend({
              outputPath: firstOut.outputPath,
              operationType: 'workspace_export',
              expectedPageCount: firstOut.pageCount,
            })
          : undefined;
        addHistoryEntry({
          id: `ws-q-${Date.now()}`,
          operation: 'Workspace Export',
          sourceNames: uniqueSources,
          outputName: firstOut?.outputFileName ?? cleanName,
          outputPath: firstOut?.outputPath,
          outputDirectory: summary.outputDirectory,
          outputPaths: summary.outputPaths,
          generatedFileCount: summary.outputs.length,
          sourceCount: summary.sourceDocumentCount,
          outputPageCount: summary.totalPages,
          outputSizeBytes: summary.totalSizeBytes,
          verificationPassed: summary.verified && (rep ? rep.valid : true),
          timestamp: new Date().toISOString(),
          status: 'Completed',
          sizeDeltaLabel: `${summary.totalPages} pages · ${formatFileSize(summary.totalSizeBytes)}`,
          isDemoData: false,
        });
        return {
          outputPath: firstOut?.outputPath ?? job.outputPath,
          outputPaths: summary.outputPaths,
          outputDirectory: summary.outputDirectory,
          outputFileName: firstOut?.outputFileName ?? cleanName,
          fileSizeBytes: summary.totalSizeBytes,
          pageCount: summary.totalPages,
          verified: summary.verified && (rep ? rep.valid : true),
          validationReport: rep,
          warnings: [...summary.warnings, ...(rep?.warnings ?? [])],
        };
      },
    });
    notify({
      tone: 'info',
      title: 'Added Workspace Export to Queue',
      message: `${cleanName} queued in Export Manager.`,
    });
    resetWorkspaceExportStatus();
    onClose();
    setManagerOpen(true);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="workspace-export-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]"
    >
      <div className="w-full max-w-lg rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-card)] p-6 shadow-[var(--shadow-elevated)]">
        <div className="flex items-start justify-between gap-3 border-b border-[var(--border-subtle)] pb-4">
          <div>
            <h2
              id="workspace-export-title"
              className="text-base font-semibold text-[var(--text-primary)]"
            >
              {processingStatus === 'completed'
                ? 'Workspace Export Saved'
                : isProcessing
                  ? 'Exporting Workspace PDF'
                  : 'Export from Workspace'}
            </h2>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              Original source PDF files are never modified on disk.
            </p>
          </div>
          {!isProcessing ? (
            <button
              type="button"
              onClick={() => {
                resetWorkspaceExportStatus();
                onClose();
              }}
              aria-label="Close export modal"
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

            <div className="flex justify-end">
              <Button
                variant="secondary"
                size="sm"
                disabled={isCancelling}
                onClick={() => {
                  setIsCancelling(true);
                  void cancelRustWorkspaceOperation();
                }}
              >
                {isCancelling ? 'Cancelling...' : 'Cancel Export'}
              </Button>
            </div>
          </div>
        ) : processingStatus === 'completed' && lastExportResult ? (
          <div className="space-y-4 pt-5">
            <div className="flex items-start gap-3 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--success-bg)]/60 p-4">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[var(--success-fg)]" />
              <div className="min-w-0 space-y-1 text-xs">
                <p className="font-semibold text-[var(--text-primary)]">
                  Exported and verified {lastExportResult.outputs.length}{' '}
                  {lastExportResult.outputs.length === 1 ? 'PDF file' : 'PDF files'}
                </p>
                {lastExportResult.outputs.map((out) => (
                  <p
                    key={out.outputPath}
                    className="break-all font-mono-tabular text-[var(--text-secondary)]"
                  >
                    {out.outputPath} ({out.pageCount} pages ·{' '}
                    {formatFileSize(out.sizeBytes)})
                  </p>
                ))}
              </div>
            </div>

            {lastExportResult.warnings.length > 0 ? (
              <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 p-3 text-xs text-[var(--text-secondary)]">
                {lastExportResult.warnings.map((w) => (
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
                  void revealFileInFolder(
                    lastExportResult.outputPaths[0] ??
                      lastExportResult.outputDirectory
                  ).catch((e) =>
                    showToast(
                      e instanceof Error ? e.message : 'Folder unavailable.',
                      'info'
                    )
                  )
                }
              >
                Show in folder
              </Button>
              {lastExportResult.outputPaths[0] ? (
                <Button
                  variant="primary"
                  size="sm"
                  leftIcon={<ExternalLink className="h-3.5 w-3.5" />}
                  onClick={() => {
                    void onOpenExportedPdf(lastExportResult.outputPaths[0]);
                    resetWorkspaceExportStatus();
                    onClose();
                  }}
                >
                  Open PDF
                </Button>
              ) : null}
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
                Browser preview active. Writing verified PDF exports with{' '}
                <span className="font-mono-tabular">lopdf</span> runs inside the Tauri desktop app.
              </div>
            ) : null}

            {/* Export Scope */}
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-[var(--text-secondary)]">
                Export scope
              </p>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => setScope('full-document')}
                  className={`rounded-[var(--radius-sm)] border px-3 py-2 text-left text-xs transition-colors ${
                    scope === 'full-document'
                      ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)]/50 text-[var(--text-secondary)]'
                  }`}
                >
                  <p className="font-medium">Active Document</p>
                  <p className="font-mono-tabular text-[11px] text-[var(--text-muted)]">
                    {activeDoc.pages.length} pages
                  </p>
                </button>

                <button
                  type="button"
                  disabled={selectedPages.length === 0}
                  onClick={() => setScope('selected-pages')}
                  className={`rounded-[var(--radius-sm)] border px-3 py-2 text-left text-xs transition-colors disabled:opacity-45 ${
                    scope === 'selected-pages'
                      ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)]/50 text-[var(--text-secondary)]'
                  }`}
                >
                  <p className="font-medium">Selected Pages</p>
                  <p className="font-mono-tabular text-[11px] text-[var(--text-muted)]">
                    {selectedPages.length} selected
                  </p>
                </button>

                <button
                  type="button"
                  disabled={selectedPages.length === 0}
                  onClick={() => setScope('extract-pages')}
                  className={`rounded-[var(--radius-sm)] border px-3 py-2 text-left text-xs transition-colors disabled:opacity-45 ${
                    scope === 'extract-pages'
                      ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)]/50 text-[var(--text-secondary)]'
                  }`}
                >
                  <p className="font-medium">Extract Selection</p>
                  <p className="font-mono-tabular text-[11px] text-[var(--text-muted)]">
                    _Extracted.pdf
                  </p>
                </button>

                <button
                  type="button"
                  disabled={allDocs.length < 2}
                  onClick={() => setScope('all-modified')}
                  className={`rounded-[var(--radius-sm)] border px-3 py-2 text-left text-xs transition-colors disabled:opacity-45 ${
                    scope === 'all-modified'
                      ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)]/50 text-[var(--text-secondary)]'
                  }`}
                >
                  <p className="font-medium">
                    {modifiedDocs.length > 0
                      ? 'All Modified Docs'
                      : 'All Open Docs'}
                  </p>
                  <p className="font-mono-tabular text-[11px] text-[var(--text-muted)]">
                    {modifiedDocs.length > 0
                      ? modifiedDocs.length
                      : allDocs.length}{' '}
                    files
                  </p>
                </button>
              </div>
            </div>

            {scope !== 'all-modified' ? (
              <div className="space-y-1.5">
                <label
                  htmlFor="ws-export-filename"
                  className="block text-xs font-medium text-[var(--text-secondary)]"
                >
                  Output filename
                </label>
                <input
                  id="ws-export-filename"
                  type="text"
                  value={fileName}
                  onChange={(e) => {
                    setFileName(e.target.value);
                    setOutputPath('');
                  }}
                  className="h-9 w-full rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 font-mono-tabular text-xs text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
                />
              </div>
            ) : null}

            <div className="space-y-1.5">
              <label
                htmlFor="ws-export-dest"
                className="block text-xs font-medium text-[var(--text-secondary)]"
              >
                {scope === 'all-modified'
                  ? 'Destination folder'
                  : 'Save destination'}
              </label>
              <div className="flex items-center gap-2">
                <input
                  id="ws-export-dest"
                  type="text"
                  value={
                    scope === 'all-modified'
                      ? outputDirectory
                      : resolvedSinglePath
                  }
                  onChange={(e) => {
                    if (scope === 'all-modified') {
                      setOutputDirectory(e.target.value);
                    } else {
                      setOutputPath(e.target.value);
                    }
                  }}
                  className="h-9 min-w-0 flex-1 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 font-mono-tabular text-xs text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
                />
                <Button
                  variant="secondary"
                  size="sm"
                  leftIcon={<FolderOpen className="h-3.5 w-3.5" />}
                  onClick={() => void handleBrowse()}
                >
                  Choose...
                </Button>
              </div>
            </div>

            <div className="space-y-3 border-t border-[var(--border-subtle)] pt-3">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <label
                    htmlFor="ws-overwrite-switch"
                    className="text-xs font-medium text-[var(--text-primary)]"
                  >
                    Allow overwriting existing destination file
                  </label>
                  <p className="text-[11px] text-[var(--text-muted)]">
                    Source PDFs are protected and cannot be overwritten.
                  </p>
                </div>
                <Switch
                  id="ws-overwrite-switch"
                  label="Allow overwriting existing destination file"
                  checked={overwrite}
                  onChange={setOverwrite}
                />
              </div>

              {scope !== 'all-modified' ? (
                <div className="flex items-center justify-between gap-4">
                  <label
                    htmlFor="ws-open-after-switch"
                    className="text-xs font-medium text-[var(--text-primary)]"
                  >
                    Open output PDF in viewer after export
                  </label>
                  <Switch
                    id="ws-open-after-switch"
                    label="Open output PDF in viewer after export"
                    checked={openAfter}
                    onChange={setOpenAfter}
                  />
                </div>
              ) : null}
            </div>

            {validationWarnings.length > 0 ? (
              <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 p-3 text-xs text-[var(--text-secondary)]">
                {validationWarnings.map((w) => (
                  <p key={w}>{w}</p>
                ))}
              </div>
            ) : null}

            <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  resetWorkspaceExportStatus();
                  onClose();
                }}
              >
                Cancel
              </Button>
              {runningTauri && scope !== 'all-modified' ? (
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={pagesToExport.length === 0}
                  onClick={handleQueueWorkspaceExport}
                >
                  Add to Queue
                </Button>
              ) : null}
              <Button
                variant="primary"
                size="sm"
                onClick={() => void handleStartExport()}
              >
                Export PDF
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
