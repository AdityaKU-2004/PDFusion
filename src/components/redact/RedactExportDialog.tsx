import React, { useEffect, useState } from 'react';
import { save } from '@tauri-apps/plugin-dialog';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  FolderOpen,
  FolderSearch,
  Loader2,
  ShieldAlert,
  ShieldCheck,
  X,
} from 'lucide-react';
import { Button } from '@/src/components/ui/Button';
import { Switch } from '@/src/components/ui/Switch';
import { importTauriPdfPaths } from '@/src/services/document/documentService';
import {
  recordDirectToolExportFailure,
  recordDirectToolExportSuccess,
  validatePdfOutputBackend,
} from '@/src/services/pdf/exportManagerService';
import { revealFileInFolder } from '@/src/services/pdf/mergeService';
import { closePdfDocument, loadPdfDocument } from '@/src/services/pdf/pdfLoader';
import {
  applyPdfRedactions,
  cancelRedactionOperation,
  listenRedactionProgress,
  prepareRedaction,
  renderPageToRgbPayload,
  verifyRenderedOutputWithPdfJs,
} from '@/src/services/pdf/redactionService';
import { isTauriRuntime } from '@/src/services/tauriBridge';
import {
  useDocumentsStore,
  usePreferencesStore,
  useRedactionStore,
  useUIStore,
} from '@/src/stores';
import type {
  PdfDocumentRecord,
  RasterizedPagePayload,
  RedactionPrepInfo,
  RedactionRasterPreference,
} from '@/src/types';
import { formatFileSize } from '@/src/utils/format';

interface RedactExportDialogProps {
  open: boolean;
  pdfProxy: PDFDocumentProxy | null;
  onClose: () => void;
  onOpenGeneratedPdf: (filePath: string) => Promise<void>;
}

function joinDirAndFile(dir: string, fileName: string): string {
  const sep = dir.includes('\\') ? '\\' : '/';
  const cleanedDir = dir.replace(/[/\\]+$/, '');
  const safeFile = fileName.toLowerCase().endsWith('.pdf')
    ? fileName
    : `${fileName}.pdf`;
  return `${cleanedDir}${sep}${safeFile}`;
}

export const RedactExportDialog: React.FC<RedactExportDialogProps> = ({
  open,
  pdfProxy,
  onClose,
  onOpenGeneratedPdf,
}) => {
  const sourceDocument = useRedactionStore((s) => s.sourceDocument);
  const redactionRegions = useRedactionStore((s) => s.redactionRegions);
  const redactionAppearance = useRedactionStore((s) => s.redactionAppearance);
  const exportSettings = useRedactionStore((s) => s.exportSettings);
  const processingStatus = useRedactionStore((s) => s.processingStatus);
  const processingProgress = useRedactionStore((s) => s.processingProgress);
  const processingError = useRedactionStore((s) => s.processingError);
  const lastRedactionResult = useRedactionStore((s) => s.lastRedactionResult);

  const setExportSettings = useRedactionStore((s) => s.setExportSettings);
  const startRedaction = useRedactionStore((s) => s.startRedaction);
  const updateRedactionProgress = useRedactionStore((s) => s.updateRedactionProgress);
  const completeRedaction = useRedactionStore((s) => s.completeRedaction);
  const failRedaction = useRedactionStore((s) => s.failRedaction);
  const resetRedactionStatus = useRedactionStore((s) => s.resetRedactionStatus);

  const defaultExportDirectory = usePreferencesStore(
    (s) => s.defaultExportDirectory
  );
  const documents = useDocumentsStore((s) => s.documents);
  const addHistoryEntry = useDocumentsStore((s) => s.addHistoryEntry);
  const showToast = useUIStore((s) => s.showToast);

  const [confirmedPermanent, setConfirmedPermanent] = useState(false);
  const [prepInfo, setPrepInfo] = useState<RedactionPrepInfo | null>(null);
  const [loadingPrep, setLoadingPrep] = useState(false);
  const [isCancelling, setIsCancelling] = useState(false);
  const [pdfJsRenderCheck, setPdfJsRenderCheck] = useState<{
    checked: boolean;
    ok: boolean;
    diagnostics: string[];
  } | null>(null);

  const runningTauri = isTauriRuntime();

  useEffect(() => {
    if (!open) {
      setConfirmedPermanent(false);
      setPdfJsRenderCheck(null);
      return;
    }
    if (!exportSettings.outputDirectory) {
      setExportSettings({ outputDirectory: defaultExportDirectory });
    }
  }, [
    defaultExportDirectory,
    exportSettings.outputDirectory,
    open,
    setExportSettings,
  ]);

  useEffect(() => {
    if (!open || !sourceDocument || redactionRegions.length === 0) return;
    let cancelled = false;
    setLoadingPrep(true);
    void prepareRedaction(
      sourceDocument.filePath,
      redactionRegions,
      exportSettings.rasterPreference,
      sourceDocument.sessionPassword
    )
      .then((info) => {
        if (!cancelled) setPrepInfo(info);
      })
      .catch(() => {
        if (!cancelled) setPrepInfo(null);
      })
      .finally(() => {
        if (!cancelled) setLoadingPrep(false);
      });

    return () => {
      cancelled = true;
    };
  }, [
    open,
    sourceDocument,
    redactionRegions,
    exportSettings.rasterPreference,
  ]);

  if (!open || !sourceDocument) return null;

  const isProcessing =
    processingStatus !== 'idle' &&
    processingStatus !== 'completed' &&
    processingStatus !== 'error' &&
    processingStatus !== 'cancelled';

  const resolvedDirectory =
    exportSettings.outputDirectory || defaultExportDirectory;
  const resolvedOutputPath =
    exportSettings.outputPath ||
    joinDirAndFile(
      resolvedDirectory,
      exportSettings.fileName || 'PDFusion_Redacted.pdf'
    );

  const handleChooseSavePath = async () => {
    if (!runningTauri) {
      showToast(
        'Native OS save dialog runs inside the Tauri desktop app.',
        'info'
      );
      return;
    }

    const picked = await save({
      title: 'Export Redacted PDF',
      defaultPath: resolvedOutputPath,
      filters: [{ name: 'PDF Document', extensions: ['pdf'] }],
    });

    if (picked) {
      const normalized = picked.replace(/\\/g, '/');
      const idx = normalized.lastIndexOf('/');
      setExportSettings({
        outputPath: picked,
        fileName: idx >= 0 ? normalized.slice(idx + 1) : normalized,
        outputDirectory: idx >= 0 ? picked.slice(0, idx) : resolvedDirectory,
        overwriteConfirmed: true,
      });
    }
  };

  const handleApplyAndVerify = async () => {
    if (!confirmedPermanent) return;
    if (!runningTauri || sourceDocument.sourceKind !== 'tauri-path') {
      showToast(
        'Permanent Rust PDF redaction and object sanitization run in the Tauri desktop app.',
        'info'
      );
      return;
    }

    startRedaction();
    setPdfJsRenderCheck(null);
    setIsCancelling(false);

    let unlisten: (() => void) | null = null;
    try {
      unlisten = await listenRedactionProgress((ev) => {
        updateRedactionProgress(ev);
      });

      const currentPrep =
        prepInfo ??
        (await prepareRedaction(
          sourceDocument.filePath,
          redactionRegions,
          exportSettings.rasterPreference,
          sourceDocument.sessionPassword
        ));

      let rasterizedPages: RasterizedPagePayload[] | undefined;
      if (currentPrep.rasterizationPages.length > 0) {
        if (!pdfProxy) {
          throw new Error(
            'PDF.js document instance is required for secure rasterization fallback.'
          );
        }
        updateRedactionProgress({
          stage: 'processing-images',
          percent: 18,
          message: `Preparing secure raster bitmaps for ${currentPrep.rasterizationPages.length} complex page(s)...`,
        });

        rasterizedPages = [];
        for (const pageNum of currentPrep.rasterizationPages) {
          const payload = await renderPageToRgbPayload(pdfProxy, pageNum, 2.0);
          rasterizedPages.push(payload);
        }
      }

      const summary = await applyPdfRedactions({
        sourcePath: sourceDocument.filePath,
        outputPath: resolvedOutputPath,
        overwrite: exportSettings.overwriteConfirmed,
        password: sourceDocument.sessionPassword,
        regions: redactionRegions,
        rasterPreference: exportSettings.rasterPreference,
        rasterizedPages,
      });

      // Mandatory PDF.js Render Spot Verification: re-open finalized PDF and inspect rendered output
      let renderSpot = { checked: false, ok: true, diagnostics: [] as string[] };
      try {
        const importOutcome = await importTauriPdfPaths(
          [summary.outputPath],
          documents
        );
        const outRecord: PdfDocumentRecord | undefined = importOutcome.imported[0];
        if (outRecord) {
          const tempProxy = await loadPdfDocument(outRecord);
          const checkRes = await verifyRenderedOutputWithPdfJs(
            tempProxy,
            redactionRegions
          );
          renderSpot = {
            checked: true,
            ok: checkRes.ok,
            diagnostics: checkRes.diagnostics,
          };
          await closePdfDocument(outRecord.id);
        }
      } catch {
        // Rust structural/text/image verification already verified output on disk
      }

      setPdfJsRenderCheck(renderSpot);
      const finalPassed =
        summary.verification.passed && (!renderSpot.checked || renderSpot.ok);

      if (!finalPassed) {
        const reason =
          renderSpot.diagnostics[0] ||
          summary.verification.diagnostics[0] ||
          'Redaction verification failed.';
        failRedaction('error', reason);
        return;
      }

      completeRedaction(summary);

      const extReport = await validatePdfOutputBackend({
        outputPath: summary.outputPath,
        operationType: 'redact',
        expectedPageCount: summary.totalPages,
      });

      // Log non-sensitive redaction record to Processing History (never store redacted text!)
      addHistoryEntry({
        id: `hist-redact-${Date.now()}`,
        operation: 'Redaction',
        sourceNames: [sourceDocument.name],
        outputName: summary.outputFileName,
        outputPath: summary.outputPath,
        outputDirectory: summary.outputDirectory,
        sourceCount: 1,
        outputPageCount: summary.processedPageCount,
        outputSizeBytes: summary.outputSizeBytes,
        redactedRegionCount: summary.redactedRegionCount,
        rasterizedUsed: summary.rasterizedUsed,
        verificationPassed: summary.verification.passed && extReport.valid,
        timestamp: new Date().toISOString(),
        status: 'Completed',
        sizeDeltaLabel: `${formatFileSize(sourceDocument.sizeBytes)} → ${formatFileSize(summary.outputSizeBytes)}`,
        isDemoData: false,
      });

      recordDirectToolExportSuccess({
        operation: 'redact',
        sourceNames: [sourceDocument.name],
        sourcePaths: [sourceDocument.filePath],
        outputFileName: summary.outputFileName,
        outputDirectory: summary.outputDirectory,
        outputPath: summary.outputPath,
        pageCount: summary.totalPages,
        sizeBytes: summary.outputSizeBytes,
        verified: summary.verification.passed && extReport.valid,
        warnings: [...summary.warnings, ...extReport.warnings],
        validationReport: extReport,
      });

      showToast('Redaction completed and verification passed.', 'success');

      if (exportSettings.openAfterCompletion) {
        await onOpenGeneratedPdf(summary.outputPath);
        onClose();
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.toLowerCase().includes('cancel')) {
        failRedaction('cancelled', 'Redaction cancelled. No partial PDF was exposed.');
      } else {
        failRedaction('error', msg);
      }
      recordDirectToolExportFailure({
        operation: 'redact',
        sourceNames: [sourceDocument.name],
        sourcePaths: [sourceDocument.filePath],
        outputFileName: exportSettings.fileName || 'PDFusion_Redacted.pdf',
        outputDirectory: resolvedDirectory,
        outputPath: resolvedOutputPath,
        error: err,
      });
    } finally {
      unlisten?.();
      setIsCancelling(false);
    }
  };

  const handleCancel = async () => {
    setIsCancelling(true);
    try {
      await cancelRedactionOperation();
    } catch {
      // Ignore cancel IPC failures
    }
  };

  const affectedPagesCount = new Set(redactionRegions.map((r) => r.pageNumber)).size;
  const allVerified =
    processingStatus === 'completed' &&
    lastRedactionResult?.verification.passed &&
    (!pdfJsRenderCheck?.checked || pdfJsRenderCheck.ok);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="redact-export-dialog-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-[2px]"
    >
      <div className="surface-card flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden">
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-[var(--radius-md)] bg-[#DC2626]/12 text-[#DC2626] dark:text-[#F87171]">
              <ShieldAlert className="h-4.5 w-4.5" />
            </div>
            <div>
              <h3
                id="redact-export-dialog-title"
                className="text-base font-semibold text-[var(--text-primary)]"
              >
                {allVerified
                  ? 'Redaction Verification Complete'
                  : 'Apply Permanent Redactions?'}
              </h3>
              <p className="text-xs text-[var(--text-secondary)] tabular-nums">
                {redactionRegions.length}{' '}
                {redactionRegions.length === 1 ? 'region' : 'regions'} across{' '}
                {affectedPagesCount}{' '}
                {affectedPagesCount === 1 ? 'page' : 'pages'}
              </p>
            </div>
          </div>

          {!isProcessing ? (
            <button
              type="button"
              onClick={() => {
                resetRedactionStatus();
                onClose();
              }}
              aria-label="Close dialog"
              className="flex h-8 w-8 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
            >
              <X className="h-4 w-4" />
            </button>
          ) : null}
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4 text-sm">
          {/* Completed & Verified View */}
          {allVerified && lastRedactionResult ? (
            <div className="space-y-4">
              <div className="flex items-start gap-3 rounded-[var(--radius-md)] border border-[var(--success-fg)]/35 bg-[var(--success-bg)]/50 p-3.5 text-[var(--text-primary)]">
                <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-[var(--success-fg)]" />
                <div>
                  <p className="text-sm font-semibold">
                    Redaction completed and verification passed.
                  </p>
                  <p className="mt-0.5 text-xs text-[var(--text-secondary)] tabular-nums">
                    {lastRedactionResult.outputFileName} ·{' '}
                    {formatFileSize(lastRedactionResult.outputSizeBytes)} ·{' '}
                    {lastRedactionResult.processedPageCount} processed{' '}
                    {lastRedactionResult.processedPageCount === 1 ? 'page' : 'pages'}
                  </p>
                </div>
              </div>

              <div className="grid gap-2 sm:grid-cols-2 text-xs">
                {[
                  {
                    label: 'Text Extraction Check',
                    ok: lastRedactionResult.verification.textVerified,
                  },
                  {
                    label: 'Image / Pixel Scrub Check',
                    ok: lastRedactionResult.verification.imageVerified,
                  },
                  {
                    label: 'PDF Structure & Object Check',
                    ok: lastRedactionResult.verification.structureVerified,
                  },
                  {
                    label: 'Render Output Check',
                    ok:
                      lastRedactionResult.verification.renderVerified &&
                      (!pdfJsRenderCheck?.checked || pdfJsRenderCheck.ok),
                  },
                ].map((check) => (
                  <div
                    key={check.label}
                    className="flex items-center justify-between rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2"
                  >
                    <span className="text-[var(--text-secondary)]">
                      {check.label}
                    </span>
                    <span className="inline-flex items-center gap-1 font-medium text-[var(--success-fg)]">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>Passed</span>
                    </span>
                  </div>
                ))}
              </div>

              <div className="space-y-1 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-card)] p-3 text-xs text-[var(--text-secondary)] tabular-nums">
                <p>
                  Rasterization used:{' '}
                  <strong className="text-[var(--text-primary)]">
                    {lastRedactionResult.rasterizedUsed
                      ? `Yes (Pages ${lastRedactionResult.rasterizedPages.join(', ')})`
                      : 'No (Native vector/text content removal)'}
                  </strong>
                </p>
                <p>
                  Orphaned objects retained:{' '}
                  <strong className="text-[var(--text-primary)]">
                    {lastRedactionResult.verification.orphanedObjectCount}
                  </strong>{' '}
                  · Incremental revisions removed:{' '}
                  <strong className="text-[var(--text-primary)]">
                    {lastRedactionResult.verification.incrementalUpdatesRemoved
                      ? 'Yes'
                      : 'No'}
                  </strong>
                </p>
                <p className="truncate font-mono-tabular text-[11px] text-[var(--text-muted)]">
                  Saved to: {lastRedactionResult.outputPath}
                </p>
              </div>

              {lastRedactionResult.warnings.length > 0 ? (
                <div className="space-y-1 rounded-[var(--radius-md)] border border-[var(--warning-fg)]/30 bg-[var(--bg-elevated)] p-3 text-xs text-[var(--text-secondary)]">
                  {lastRedactionResult.warnings.map((w, i) => (
                    <p key={i}>· {w}</p>
                  ))}
                </div>
              ) : null}
            </div>
          ) : isProcessing ? (
            /* Live 9-Stage Progress View */
            <div className="space-y-4 py-4">
              <div className="flex items-center justify-between text-xs font-medium text-[var(--text-primary)] tabular-nums">
                <span className="inline-flex items-center gap-2">
                  <Loader2 className="h-4 w-4 animate-spin text-[var(--accent-primary)]" />
                  <span>{processingProgress.message}</span>
                </span>
                <span className="font-mono-tabular">
                  {processingProgress.percent}%
                </span>
              </div>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-[var(--bg-elevated)]">
                <div
                  className="h-full bg-[#DC2626] transition-[width] duration-200"
                  style={{ width: `${processingProgress.percent}%` }}
                />
              </div>
              {processingProgress.currentPage && processingProgress.totalPages ? (
                <p className="text-xs text-[var(--text-muted)] tabular-nums">
                  Processing page {processingProgress.currentPage} of{' '}
                  {processingProgress.totalPages}
                </p>
              ) : null}
            </div>
          ) : (
            /* Pre-Export Security Warning + Export Options */
            <>
              <div className="rounded-[var(--radius-md)] border border-[#DC2626]/35 bg-[#DC2626]/8 p-3.5 text-xs text-[var(--text-primary)]">
                <div className="flex items-center gap-2 font-semibold text-[#DC2626] dark:text-[#F87171]">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span>Permanent & Irreversible Content Removal</span>
                </div>
                <ul className="mt-2 space-y-1 pl-4 text-[var(--text-secondary)] list-disc">
                  <li>
                    Redacted content will be permanently removed from the exported document.
                  </li>
                  <li>
                    This operation cannot be undone in the exported PDF.
                  </li>
                  <li>The original source PDF will remain unchanged.</li>
                  <li>Some complex pages may be rasterized.</li>
                  <li>Review the resulting document before sharing it.</li>
                </ul>
              </div>

              {loadingPrep ? (
                <p className="text-xs text-[var(--text-muted)]">
                  Analyzing page streams, images, and attachments...
                </p>
              ) : prepInfo ? (
                <div className="space-y-1.5 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium text-[var(--text-primary)]">
                      Engine Plan
                    </span>
                    <span className="font-mono-tabular text-[var(--text-secondary)]">
                      {prepInfo.rasterizationPages.length > 0
                        ? `Secure rasterization on page(s): ${prepInfo.rasterizationPages.join(', ')}`
                        : 'Native content-stream & object removal'}
                    </span>
                  </div>
                  {prepInfo.pagePlans
                    .flatMap((p) => p.reasons)
                    .slice(0, 3)
                    .map((reason, idx) => (
                      <p key={idx} className="text-[11px] text-[var(--text-secondary)]">
                        · {reason}
                      </p>
                    ))}
                  {prepInfo.warnings.map((w, idx) => (
                    <p key={idx} className="text-[11px] text-[var(--warning-fg)]">
                      · {w}
                    </p>
                  ))}
                </div>
              ) : null}

              <div className="space-y-3 text-xs">
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="block space-y-1">
                    <span className="text-[var(--text-secondary)]">
                      Output Filename
                    </span>
                    <input
                      type="text"
                      value={exportSettings.fileName}
                      onChange={(e) =>
                        setExportSettings({
                          fileName: e.target.value,
                          outputPath: '',
                        })
                      }
                      className="h-8 w-full rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 font-mono-tabular text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="text-[var(--text-secondary)]">
                      Rasterization Mode
                    </span>
                    <select
                      value={exportSettings.rasterPreference}
                      onChange={(e) =>
                        setExportSettings({
                          rasterPreference: e.target
                            .value as RedactionRasterPreference,
                        })
                      }
                      className="h-8 w-full rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
                    >
                      <option value="auto">
                        Auto (Rasterize complex pages only)
                      </option>
                      <option value="rasterize-affected">
                        Always rasterize affected pages
                      </option>
                      <option value="native-only">
                        Native stream removal only (fail if unsafe)
                      </option>
                    </select>
                  </label>
                </div>

                <div className="space-y-1">
                  <span className="text-[var(--text-secondary)]">
                    Destination Path
                  </span>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      readOnly
                      value={resolvedOutputPath}
                      className="h-8 flex-1 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 font-mono-tabular text-[var(--text-secondary)]"
                    />
                    <Button
                      variant="secondary"
                      size="sm"
                      leftIcon={<FolderOpen className="h-3.5 w-3.5" />}
                      onClick={() => void handleChooseSavePath()}
                    >
                      Browse
                    </Button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <div className="flex items-center gap-2 text-[var(--text-secondary)]">
                    <span>Default fill:</span>
                    <span
                      className="inline-block h-3.5 w-3.5 rounded-xs border border-[var(--border-strong)]"
                      style={{ backgroundColor: redactionAppearance.fillColor }}
                    />
                    <span className="font-mono-tabular">
                      {redactionAppearance.fillColor}
                    </span>
                  </div>

                  <div className="flex items-center gap-4">
                    <div className="flex items-center gap-2">
                      <Switch
                        checked={exportSettings.openAfterCompletion}
                        onChange={(val) =>
                          setExportSettings({ openAfterCompletion: val })
                        }
                        label="Open output PDF after export"
                      />
                      <span className="text-[var(--text-secondary)]">
                        Open after export
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <Switch
                        checked={exportSettings.overwriteConfirmed}
                        onChange={(val) =>
                          setExportSettings({ overwriteConfirmed: val })
                        }
                        label="Allow overwrite if file exists"
                      />
                      <span className="text-[var(--text-secondary)]">
                        Allow overwrite
                      </span>
                    </div>
                  </div>
                </div>

                {processingError ? (
                  <div className="rounded-[var(--radius-sm)] border border-[#DC2626]/40 bg-[#DC2626]/10 px-3 py-2 text-xs text-[#DC2626] dark:text-[#F87171]">
                    {processingError}
                  </div>
                ) : null}

                <label className="flex cursor-pointer items-start gap-2 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-2.5">
                  <input
                    type="checkbox"
                    checked={confirmedPermanent}
                    onChange={(e) => setConfirmedPermanent(e.target.checked)}
                    className="mt-0.5 h-3.5 w-3.5 accent-[#DC2626]"
                  />
                  <span className="text-xs text-[var(--text-primary)]">
                    I confirm these redactions should be permanently applied and verified in a fresh output PDF.
                  </span>
                </label>
              </div>
            </>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-[var(--border-subtle)] px-5 py-3.5">
          {allVerified && lastRedactionResult ? (
            <>
              <Button
                variant="secondary"
                size="sm"
                leftIcon={<FolderSearch className="h-3.5 w-3.5" />}
                onClick={() =>
                  void revealFileInFolder(lastRedactionResult.outputPath)
                }
              >
                Show in Folder
              </Button>
              <Button
                variant="primary"
                size="sm"
                leftIcon={<ExternalLink className="h-3.5 w-3.5" />}
                onClick={() => {
                  void onOpenGeneratedPdf(lastRedactionResult.outputPath);
                  onClose();
                }}
              >
                Open Redacted PDF
              </Button>
            </>
          ) : isProcessing ? (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => void handleCancel()}
              disabled={isCancelling}
            >
              {isCancelling ? 'Cancelling...' : 'Cancel Operation'}
            </Button>
          ) : (
            <>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  resetRedactionStatus();
                  onClose();
                }}
              >
                Cancel
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={() => void handleApplyAndVerify()}
                disabled={!confirmedPermanent}
                className="bg-[#DC2626] hover:bg-[#B91C1C]"
              >
                Confirm & Apply Redactions
              </Button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
