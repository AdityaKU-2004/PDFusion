import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FilePlus2,
  FileText,
  FileUp,
  Minimize2,
  UploadCloud,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { PasswordDialog } from '@/src/components/dialogs/PasswordDialog';
import {
  CompressionCompareModal,
  type CompareModalMode,
} from '@/src/components/compress/CompressionCompareModal';
import { CompressionInspectorPanel } from '@/src/components/compress/CompressionInspectorPanel';
import { CompressionPresetPanel } from '@/src/components/compress/CompressionPresetPanel';
import { CompressionProgressPanel } from '@/src/components/compress/CompressionProgressPanel';
import { CompressionQueueList } from '@/src/components/compress/CompressionQueueList';
import { CompressionResultsView } from '@/src/components/compress/CompressionResultsView';
import { GhostscriptBanner } from '@/src/components/compress/GhostscriptBanner';
import { Button } from '@/src/components/ui/Button';
import {
  importBrowserPdfFiles,
  importTauriPdfPaths,
} from '@/src/services/document/documentService';
import { pickPdfFiles } from '@/src/services/document/fileService';
import {
  cancelCompressionBackend,
  checkGhostscriptBackend,
  compressMultiplePdfsBackend,
  compressPdfBackend,
  discardCompressedOutputBackend,
  exportCompressedCopyBackend,
  getCompressionInfoBackend,
  pickBatchCompressionDirectory,
  pickSingleCompressionSavePath,
} from '@/src/services/pdf/compressionService';
import {
  recordDirectToolExportFailure,
  recordDirectToolExportSuccess,
  validatePdfOutputBackend,
} from '@/src/services/pdf/exportManagerService';
import { revealFileInFolder } from '@/src/services/pdf/mergeService';
import { loadPdfDocument } from '@/src/services/pdf/pdfLoader';
import {
  getDefaultExportDirectory,
  isTauriRuntime,
} from '@/src/services/tauriBridge';
import {
  useCompressionStore,
  useDocumentsStore,
  usePreferencesStore,
  useUIStore,
  useViewerStore,
} from '@/src/stores';
import type {
  CompressionJobResult,
  CompressionQueueItem,
  PasswordPromptState,
  PdfDocumentRecord,
} from '@/src/types';
import {
  buildDefaultCompressedFileName,
  validateCompressionSettings,
} from '@/src/utils/compressionPresets';
import { formatFileSize } from '@/src/utils/format';

export const CompressPdfPage: React.FC = () => {
  const navigate = useNavigate();
  const libraryDocuments = useDocumentsStore((s) => s.documents);
  const upsertDocuments = useDocumentsStore((s) => s.upsertDocuments);
  const addHistoryEntry = useDocumentsStore((s) => s.addHistoryEntry);
  const defaultExportDirectory = usePreferencesStore(
    (s) => s.defaultExportDirectory
  );
  const openTab = useViewerStore((s) => s.openTab);
  const showToast = useUIStore((s) => s.showToast);

  const importedFiles = useCompressionStore((s) => s.importedFiles);
  const selectedFileId = useCompressionStore((s) => s.selectedFileId);
  const selectedPreset = useCompressionStore((s) => s.selectedPreset);
  const customSettings = useCompressionStore((s) => s.customSettings);
  const customPresets = useCompressionStore((s) => s.customPresets);
  const compressionResults = useCompressionStore((s) => s.compressionResults);
  const ghostscriptStatus = useCompressionStore((s) => s.ghostscriptStatus);
  const isCompressing = useCompressionStore((s) => s.isCompressing);
  const progress = useCompressionStore((s) => s.progress);
  const error = useCompressionStore((s) => s.error);

  const addFiles = useCompressionStore((s) => s.addFiles);
  const removeFile = useCompressionStore((s) => s.removeFile);
  const clearFiles = useCompressionStore((s) => s.clearFiles);
  const setSelectedFileId = useCompressionStore((s) => s.setSelectedFileId);
  const setFileInfo = useCompressionStore((s) => s.setFileInfo);
  const setFilePassword = useCompressionStore((s) => s.setFilePassword);
  const setFileStatus = useCompressionStore((s) => s.setFileStatus);
  const clearSensitivePasswords = useCompressionStore(
    (s) => s.clearSensitivePasswords
  );
  const setFileOutputName = useCompressionStore((s) => s.setFileOutputName);
  const setPreset = useCompressionStore((s) => s.setPreset);
  const updateCustomSettings = useCompressionStore(
    (s) => s.updateCustomSettings
  );
  const restoreDefaultSettings = useCompressionStore(
    (s) => s.restoreDefaultSettings
  );
  const resetSettings = useCompressionStore((s) => s.resetSettings);
  const saveCustomPreset = useCompressionStore((s) => s.saveCustomPreset);
  const applyCustomPreset = useCompressionStore((s) => s.applyCustomPreset);
  const deleteCustomPreset = useCompressionStore((s) => s.deleteCustomPreset);
  const setGhostscriptStatus = useCompressionStore(
    (s) => s.setGhostscriptStatus
  );
  const startCompression = useCompressionStore((s) => s.startCompression);
  const updateProgress = useCompressionStore((s) => s.updateProgress);
  const completeCompression = useCompressionStore((s) => s.completeCompression);
  const failCompression = useCompressionStore((s) => s.failCompression);
  const cancelCompression = useCompressionStore((s) => s.cancelCompression);
  const markResultDiscarded = useCompressionStore((s) => s.markResultDiscarded);
  const markResultKept = useCompressionStore((s) => s.markResultKept);
  const setResultOutputPath = useCompressionStore((s) => s.setResultOutputPath);
  const clearResults = useCompressionStore((s) => s.clearResults);

  const [checkingGs, setCheckingGs] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [overwriteConfirmed, setOverwriteConfirmed] = useState(false);
  const [osDropActive, setOsDropActive] = useState(false);
  const osDropCounterRef = useRef(0);

  const [passwordTargetItem, setPasswordTargetItem] =
    useState<CompressionQueueItem | null>(null);
  const [passwordPendingDoc, setPasswordPendingDoc] =
    useState<PdfDocumentRecord | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  const [compareModal, setCompareModal] = useState<{
    open: boolean;
    mode: CompareModalMode;
    result: CompressionJobResult | null;
  }>({
    open: false,
    mode: 'compressed',
    result: null,
  });

  const selectedItem = useMemo(
    () =>
      importedFiles.find((item) => item.id === selectedFileId) ??
      importedFiles[0] ??
      null,
    [importedFiles, selectedFileId]
  );

  const readyLibraryDocs = useMemo(
    () =>
      libraryDocuments.filter(
        (d) =>
          d.validationStatus === 'valid' &&
          d.sourceKind === 'tauri-path' &&
          !importedFiles.some((item) => item.documentId === d.id)
      ),
    [importedFiles, libraryDocuments]
  );

  const settingsValidation = useMemo(
    () => validateCompressionSettings(customSettings),
    [customSettings]
  );

  const gsReady = Boolean(
    ghostscriptStatus?.installed && ghostscriptStatus?.supported
  );

  const runGhostscriptCheck = useCallback(async () => {
    setCheckingGs(true);
    try {
      const status = await checkGhostscriptBackend();
      setGhostscriptStatus(status);
    } catch (err) {
      setGhostscriptStatus({
        installed: false,
        supported: false,
        version: null,
        executablePath: null,
        message:
          err instanceof Error
            ? err.message
            : 'Unable to check Ghostscript status.',
        installInstructions:
          'sudo apt update && sudo apt install -y ghostscript',
      });
    } finally {
      setCheckingGs(false);
    }
  }, [setGhostscriptStatus]);

  useEffect(() => {
    void runGhostscriptCheck();
    return () => {
      // Security: Clear any session passwords kept in memory upon leaving workspace
      clearSensitivePasswords();
    };
  }, [clearSensitivePasswords, runGhostscriptCheck]);

  // Inspect newly added Tauri documents via Rust lopdf analyzer
  useEffect(() => {
    if (!isTauriRuntime()) return;
    let active = true;

    for (const item of importedFiles) {
      if (item.sourceKind !== 'tauri-path' || item.info || !item.filePath) {
        continue;
      }
      void getCompressionInfoBackend(item.filePath, item.sessionPassword)
        .then((info) => {
          if (active) {
            setFileInfo(item.id, info);
          }
        })
        .catch(() => {
          // Leave info null if inaccessible
        });
    }

    return () => {
      active = false;
    };
  }, [importedFiles, setFileInfo]);

  const handleImportPaths = useCallback(
    async (paths: string[]) => {
      if (paths.length === 0) return;
      const outcome = await importTauriPdfPaths(paths, libraryDocuments);
      if (outcome.imported.length > 0) {
        upsertDocuments(outcome.imported);
        addFiles(outcome.imported);
        showToast(
          `Added ${outcome.imported.length} PDF ${outcome.imported.length === 1 ? 'file' : 'files'} to compression queue.`,
          'success'
        );
      }
      if (outcome.passwordPending.length > 0) {
        setPasswordError(null);
        setPasswordTargetItem(null);
        setPasswordPendingDoc(outcome.passwordPending[0]);
      }
      if (outcome.errors.length > 0) {
        showToast(outcome.errors[0].reason, 'info');
      }
    },
    [addFiles, libraryDocuments, showToast, upsertDocuments]
  );

  const handleImportBrowserFiles = useCallback(
    async (files: File[]) => {
      if (files.length === 0) return;
      const outcome = await importBrowserPdfFiles(files, libraryDocuments);
      if (outcome.imported.length > 0) {
        upsertDocuments(outcome.imported);
        addFiles(outcome.imported);
        showToast(
          `Added ${outcome.imported.length} PDF ${outcome.imported.length === 1 ? 'file' : 'files'} to compression queue.`,
          'success'
        );
      }
      if (outcome.passwordPending.length > 0) {
        setPasswordError(null);
        setPasswordTargetItem(null);
        setPasswordPendingDoc(outcome.passwordPending[0]);
      }
      if (outcome.errors.length > 0) {
        showToast(outcome.errors[0].reason, 'info');
      }
    },
    [addFiles, libraryDocuments, showToast, upsertDocuments]
  );

  // OS Drag-and-drop scoped to Compress PDF page
  useEffect(() => {
    const hasFiles = (e: DragEvent): boolean => {
      if (!e.dataTransfer) return false;
      return Array.from(e.dataTransfer.types).includes('Files');
    };

    const onDragEnter = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      osDropCounterRef.current += 1;
      setOsDropActive(true);
    };
    const onDragOver = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
    };
    const onDragLeave = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      osDropCounterRef.current = Math.max(0, osDropCounterRef.current - 1);
      if (osDropCounterRef.current === 0) setOsDropActive(false);
    };
    const onDrop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      osDropCounterRef.current = 0;
      setOsDropActive(false);
      const dropped = e.dataTransfer ? Array.from(e.dataTransfer.files) : [];
      if (dropped.length > 0 && !isTauriRuntime()) {
        void handleImportBrowserFiles(dropped);
      }
    };

    window.addEventListener('dragenter', onDragEnter);
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('dragleave', onDragLeave);
    window.addEventListener('drop', onDrop);

    let unlistenTauri: (() => void) | undefined;
    if (isTauriRuntime()) {
      void import('@tauri-apps/api/webviewWindow')
        .then(({ getCurrentWebviewWindow }) =>
          getCurrentWebviewWindow().onDragDropEvent((event) => {
            if (event.payload.type === 'enter' || event.payload.type === 'over') {
              setOsDropActive(true);
            } else if (event.payload.type === 'leave') {
              setOsDropActive(false);
            } else if (event.payload.type === 'drop') {
              setOsDropActive(false);
              const paths = event.payload.paths ?? [];
              if (paths.length > 0) {
                void handleImportPaths(paths);
              }
            }
          })
        )
        .then((fn) => {
          unlistenTauri = fn;
        })
        .catch(() => {});
    }

    return () => {
      window.removeEventListener('dragenter', onDragEnter);
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('dragleave', onDragLeave);
      window.removeEventListener('drop', onDrop);
      unlistenTauri?.();
    };
  }, [handleImportBrowserFiles, handleImportPaths]);

  const handleBrowseFiles = async () => {
    const picked = await pickPdfFiles(true);
    if (picked.kind === 'cancelled') return;
    if (picked.kind === 'paths') {
      await handleImportPaths(picked.paths);
    } else {
      await handleImportBrowserFiles(picked.files);
    }
  };

  const resolveDefaultDir = async (): Promise<string> => {
    if (defaultExportDirectory && !defaultExportDirectory.startsWith('~')) {
      return defaultExportDirectory;
    }
    return getDefaultExportDirectory();
  };

  const recordHistoryForResult = (res: CompressionJobResult) => {
    if (res.status !== 'completed') return;
    const deltaLabel = res.sizeIncreased
      ? `+${formatFileSize(Math.abs(res.spaceSavedBytes))} larger`
      : `-${res.compressionPercent}% (${formatFileSize(res.compressedSizeBytes)})`;

    addHistoryEntry({
      id: `hist-cmp-${res.jobId}-${res.documentId}-${Date.now()}`,
      operation: 'Compress PDF',
      sourceNames: [res.originalName],
      sourcePath: res.originalPath,
      outputName: res.outputName,
      outputPath: res.outputPath,
      outputPageCount: res.validation?.actualPages,
      outputSizeBytes: res.compressedSizeBytes,
      originalSizeBytes: res.originalSizeBytes,
      compressedSizeBytes: res.compressedSizeBytes,
      spaceSavedBytes: res.spaceSavedBytes,
      compressionPercent: res.compressionPercent,
      compressionPreset: res.presetLabel,
      durationMs: res.durationMs,
      timestamp: new Date().toISOString(),
      status: 'Completed',
      sizeDeltaLabel: deltaLabel,
    });
  };

  const handleCompressSingle = async (item: CompressionQueueItem) => {
    if (!isTauriRuntime()) {
      showToast(
        'Ghostscript PDF compression runs in the native Linux desktop runtime ("npx @tauri-apps/cli dev").',
        'info'
      );
      return;
    }
    if (!gsReady) {
      showToast(
        'Install Ghostscript on Ubuntu before running local PDF compression.',
        'info'
      );
      return;
    }
    if (!settingsValidation.valid) {
      showToast(settingsValidation.errors[0], 'info');
      return;
    }
    if (item.encrypted && !item.sessionPassword) {
      setPasswordTargetItem(item);
      setPasswordError(null);
      return;
    }

    const defaultDir = await resolveDefaultDir();
    const defaultName =
      item.customOutputName.trim() ||
      buildDefaultCompressedFileName(item.fileName);
    const savePath = await pickSingleCompressionSavePath(defaultName, defaultDir);
    if (!savePath) return;

    const jobId = `cmp-job-${Date.now()}`;
    setCancelling(false);
    startCompression(jobId, [item.id]);

    try {
      const result = await compressPdfBackend(
        {
          jobId,
          documentId: item.documentId,
          sourcePath: item.filePath,
          outputPath: savePath,
          overwrite: overwriteConfirmed || true, // user explicitly chose destination via Save dialog
          password: item.sessionPassword,
          settings: settingsValidation.sanitized,
        },
        item.pageCount,
        (ev) => updateProgress(ev)
      );

      const extRep = await validatePdfOutputBackend({
        outputPath: result.outputPath,
        operationType: 'compress',
        expectedPageCount: item.pageCount,
        originalSizeBytes: result.originalSizeBytes,
      });

      completeCompression([result], false);
      recordHistoryForResult(result);

      recordDirectToolExportSuccess({
        operation: 'compress',
        sourceNames: [result.originalName],
        sourcePaths: [result.originalPath],
        outputFileName: result.outputName,
        outputDirectory: defaultDir,
        outputPath: result.outputPath,
        pageCount: result.validation?.actualPages ?? item.pageCount,
        sizeBytes: result.compressedSizeBytes,
        verified: (result.validation?.valid ?? true) && extRep.valid,
        warnings: [...result.warnings, ...extRep.warnings],
        validationReport: extRep,
      });

      if (result.sizeIncreased) {
        showToast(
          `Compressed PDF saved, but file size increased by ${formatFileSize(Math.abs(result.spaceSavedBytes))}.`,
          'info'
        );
      } else {
        showToast(
          `Compressed "${item.fileName}" — saved ${result.compressionPercent}% (${formatFileSize(Math.max(0, result.spaceSavedBytes))}).`,
          'success'
        );
      }
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'PDF compression failed.';
      if (msg.toLowerCase().includes('cancelled')) {
        cancelCompression([item.id]);
        showToast('Compression cancelled. Incomplete files removed.', 'info');
      } else {
        failCompression(msg, [item.id]);
        showToast(msg, 'info');
      }
      recordDirectToolExportFailure({
        operation: 'compress',
        sourceNames: [item.fileName],
        sourcePaths: [item.filePath],
        outputFileName: defaultName,
        outputDirectory: defaultDir,
        outputPath: savePath,
        error: err,
      });
    } finally {
      clearSensitivePasswords();
    }
  };

  const handleCompressAll = async () => {
    if (importedFiles.length === 1) {
      await handleCompressSingle(importedFiles[0]);
      return;
    }
    if (!isTauriRuntime()) {
      showToast(
        'Batch Ghostscript compression runs in the native Linux desktop runtime ("npx @tauri-apps/cli dev").',
        'info'
      );
      return;
    }
    if (!gsReady) {
      showToast(
        'Install Ghostscript on Ubuntu before running local PDF compression.',
        'info'
      );
      return;
    }
    if (!settingsValidation.valid) {
      showToast(settingsValidation.errors[0], 'info');
      return;
    }

    const lockedItem = importedFiles.find(
      (item) => item.encrypted && !item.sessionPassword
    );
    if (lockedItem) {
      setPasswordTargetItem(lockedItem);
      setPasswordError('Enter the password for this PDF before batch compression.');
      return;
    }

    const defaultDir = await resolveDefaultDir();
    const outputDir = await pickBatchCompressionDirectory(defaultDir);
    if (!outputDir) return;

    const jobId = `cmp-batch-${Date.now()}`;
    setCancelling(false);
    startCompression(
      jobId,
      importedFiles.map((f) => f.id)
    );

    const expectedPagesMap: Record<string, number> = {};
    for (const item of importedFiles) {
      expectedPagesMap[item.documentId] = item.pageCount;
    }

    try {
      const summary = await compressMultiplePdfsBackend(
        {
          jobId,
          outputDirectory: outputDir,
          overwrite: overwriteConfirmed,
          items: importedFiles.map((item) => ({
            documentId: item.documentId,
            sourcePath: item.filePath,
            outputFileName:
              item.customOutputName.trim() ||
              buildDefaultCompressedFileName(item.fileName),
            password: item.sessionPassword,
            settings: settingsValidation.sanitized,
          })),
        },
        expectedPagesMap,
        (ev) => updateProgress(ev)
      );

      completeCompression(summary.results, summary.cancelled);
      for (const res of summary.results) {
        recordHistoryForResult(res);
      }

      const okCount = summary.results.filter(
        (r) => r.status === 'completed'
      ).length;
      if (summary.cancelled) {
        showToast(
          `Batch compression cancelled after ${okCount} completed file(s).`,
          'info'
        );
      } else {
        showToast(
          `Completed batch compression for ${okCount} of ${summary.results.length} PDF files.`,
          okCount > 0 ? 'success' : 'info'
        );
      }
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Batch compression failed.';
      failCompression(msg);
      showToast(msg, 'info');
    } finally {
      clearSensitivePasswords();
    }
  };

  const handleCancelActiveCompression = async () => {
    setCancelling(true);
    await cancelCompressionBackend();
  };

  const handleSaveResultAs = async (res: CompressionJobResult) => {
    if (!res.outputPath) return;
    const defaultDir = await resolveDefaultDir();
    const targetPath = await pickSingleCompressionSavePath(
      res.outputName || buildDefaultCompressedFileName(res.originalName),
      defaultDir
    );
    if (!targetPath) return;

    try {
      const saved = await exportCompressedCopyBackend(
        res.outputPath,
        res.originalPath,
        targetPath,
        true
      );
      const name = saved.split(/[/\\]/).pop() || res.outputName;
      setResultOutputPath(res.jobId, res.documentId, saved, name);
      showToast(`Exported compressed PDF to "${name}".`, 'success');
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Failed to export compressed PDF.',
        'info'
      );
    }
  };

  const handleDiscardLargerResult = async (res: CompressionJobResult) => {
    try {
      await discardCompressedOutputBackend(res.originalPath, res.outputPath);
      markResultDiscarded(res.jobId, res.documentId);
      setFileStatus(res.documentId ? `cmp-item-${res.documentId}` : '', 'ready');
      showToast(
        `Discarded larger compressed file for "${res.originalName}".`,
        'info'
      );
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Unable to remove output file.',
        'info'
      );
    }
  };

  const handleOpenPathInMainViewer = async (filePath: string) => {
    if (!filePath) return;
    const existing = libraryDocuments.find((d) => d.filePath === filePath);
    if (existing) {
      openTab(existing.id);
      navigate('/viewer');
      return;
    }
    if (!isTauriRuntime()) {
      showToast('Viewing disk paths requires desktop mode.', 'info');
      return;
    }
    const outcome = await importTauriPdfPaths([filePath], libraryDocuments);
    if (outcome.imported.length > 0) {
      upsertDocuments(outcome.imported);
      openTab(outcome.imported[0].id);
      navigate('/viewer');
    } else if (outcome.errors.length > 0) {
      showToast(outcome.errors[0].reason, 'info');
    }
  };

  const handleSubmitPassword = async (password: string) => {
    if (passwordTargetItem) {
      try {
        const info = await getCompressionInfoBackend(
          passwordTargetItem.filePath,
          password
        );
        setFilePassword(passwordTargetItem.id, password);
        setFileInfo(passwordTargetItem.id, info);
        setPasswordTargetItem(null);
        setPasswordError(null);
        showToast(
          `Unlocked "${passwordTargetItem.fileName}" in memory for this compression session.`,
          'success'
        );
      } catch {
        setPasswordError('Incorrect PDF password. Please try again.');
      }
      return;
    }

    if (passwordPendingDoc) {
      try {
        const proxy = await loadPdfDocument(passwordPendingDoc, { password });
        const unlocked: PdfDocumentRecord = {
          ...passwordPendingDoc,
          pageCount: proxy.numPages,
          loadingStatus: 'ready',
          validationStatus: 'valid',
        };
        upsertDocuments([unlocked]);
        addFiles([unlocked], { [unlocked.id]: password });
        setPasswordPendingDoc(null);
        setPasswordError(null);
        showToast(`Unlocked "${unlocked.name}".`, 'success');
      } catch {
        setPasswordError('Incorrect PDF password. Please try again.');
      }
    }
  };

  const activePasswordPrompt: PasswordPromptState | null = passwordTargetItem
    ? {
        open: true,
        docId: passwordTargetItem.documentId,
        fileName: passwordTargetItem.fileName,
        attemptCount: 0,
        errorMessage: passwordError,
      }
    : passwordPendingDoc
      ? {
          open: true,
          docId: passwordPendingDoc.id,
          fileName: passwordPendingDoc.name,
          attemptCount: 0,
          errorMessage: passwordError,
        }
      : null;

  return (
    <div className="mx-auto max-w-[1440px] space-y-5">
      {/* Header */}
      <header className="surface-card flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center">
        <div className="flex items-start gap-3.5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--accent-soft)] text-[var(--accent-primary)]">
            <Minimize2 className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-[var(--text-primary)]">
              Compress PDF
            </h1>
            <p className="mt-1 text-sm text-[var(--text-secondary)]">
              Reduce PDF file size while maintaining the quality you need.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="primary"
            size="sm"
            leftIcon={<FilePlus2 className="h-3.5 w-3.5" />}
            onClick={() => void handleBrowseFiles()}
            disabled={isCompressing}
          >
            Add PDF
          </Button>
        </div>
      </header>

      {/* Ghostscript Engine Status Banner */}
      <GhostscriptBanner
        status={ghostscriptStatus}
        checking={checkingGs}
        onRefresh={() => void runGhostscriptCheck()}
      />

      {/* Error Summary (if last operation failed) */}
      {error && !isCompressing ? (
        <div className="rounded-[var(--radius-md)] border border-[var(--danger-fg)]/40 bg-[var(--danger-fg)]/8 px-4 py-3 text-xs text-[var(--danger-fg)]">
          {error}
        </div>
      ) : null}

      {/* Active Compression Progress */}
      <CompressionProgressPanel
        isCompressing={isCompressing}
        progress={progress}
        totalQueued={importedFiles.length}
        cancelling={cancelling}
        onCancel={() => void handleCancelActiveCompression()}
      />

      {/* Preset Selector & Advanced Settings */}
      <CompressionPresetPanel
        selectedPreset={selectedPreset}
        settings={customSettings}
        customPresets={customPresets}
        disabled={isCompressing}
        onSelectPreset={setPreset}
        onUpdateSettings={updateCustomSettings}
        onRestoreDefaults={restoreDefaultSettings}
        onResetSettings={resetSettings}
        onSaveCustomPreset={(name) => {
          const created = saveCustomPreset(name);
          if (created) {
            showToast(`Saved custom preset "${created.name}".`, 'success');
          }
        }}
        onApplyCustomPreset={applyCustomPreset}
        onDeleteCustomPreset={deleteCustomPreset}
      />

      {/* Empty Dropzone or Queue + Inspector */}
      {importedFiles.length === 0 ? (
        <div className="space-y-5">
          <section
            onClick={() => void handleBrowseFiles()}
            className="surface-card group flex cursor-pointer flex-col items-center justify-center border-2 border-dashed border-[var(--border-strong)] px-6 py-14 text-center transition-colors hover:border-[var(--accent-primary)] hover:bg-[var(--accent-soft)]/30"
          >
            <div className="flex h-14 w-14 items-center justify-center rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--accent-soft)] text-[var(--accent-primary)] transition-transform duration-150 group-hover:scale-105">
              <UploadCloud className="h-7 w-7" />
            </div>
            <h2 className="mt-4 text-base font-semibold text-[var(--text-primary)]">
              Add or drop one or more PDF files to compress
            </h2>
            <p className="mt-1.5 max-w-md text-xs leading-relaxed text-[var(--text-secondary)]">
              All compression runs locally via Ghostscript with structural PDF verification. Original PDFs are never overwritten.
            </p>
            <Button
              variant="primary"
              size="md"
              className="mt-5"
              leftIcon={<FilePlus2 className="h-4 w-4" />}
              onClick={(e) => {
                e.stopPropagation();
                void handleBrowseFiles();
              }}
            >
              Add PDF Files
            </Button>
          </section>

          {readyLibraryDocs.length > 0 ? (
            <section className="surface-card p-5">
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                Add from Session Library
              </h3>
              <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                Queue previously opened local PDF documents for compression.
              </p>
              <div className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                {readyLibraryDocs.slice(0, 6).map((doc) => (
                  <div
                    key={doc.id}
                    className="flex items-center justify-between gap-3 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/50 px-3.5 py-2.5"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <FileText className="h-4 w-4 shrink-0 text-[var(--accent-primary)]" />
                      <div className="min-w-0">
                        <p
                          title={doc.name}
                          className="truncate text-xs font-medium text-[var(--text-primary)]"
                        >
                          {doc.name}
                        </p>
                        <p className="font-mono-tabular text-[11px] text-[var(--text-muted)]">
                          {formatFileSize(doc.sizeBytes)} · {doc.pageCount} pages
                        </p>
                      </div>
                    </div>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => addFiles([doc])}
                    >
                      Queue
                    </Button>
                  </div>
                ))}
              </div>
            </section>
          ) : null}
        </div>
      ) : (
        <div className="grid gap-5 xl:grid-cols-12">
          <div className="xl:col-span-7">
            <CompressionQueueList
              items={importedFiles}
              selectedFileId={selectedItem?.id ?? null}
              isCompressing={isCompressing}
              canCompress={gsReady && settingsValidation.valid}
              onSelectFile={setSelectedFileId}
              onRemoveFile={removeFile}
              onAddFiles={() => void handleBrowseFiles()}
              onClearAll={clearFiles}
              onCompressAll={() => void handleCompressAll()}
              onUnlockItem={(item) => {
                setPasswordTargetItem(item);
                setPasswordError(null);
              }}
            />
          </div>

          <div className="xl:col-span-5">
            <CompressionInspectorPanel
              item={selectedItem}
              settings={customSettings}
              overwriteConfirmed={overwriteConfirmed}
              isCompressing={isCompressing}
              canCompress={gsReady && settingsValidation.valid}
              onToggleOverwrite={setOverwriteConfirmed}
              onChangeOutputName={setFileOutputName}
              onUnlockItem={(item) => {
                setPasswordTargetItem(item);
                setPasswordError(null);
              }}
              onCompressSingle={(item) => void handleCompressSingle(item)}
            />
          </div>
        </div>
      )}

      {/* Results & Visual Comparison */}
      <CompressionResultsView
        results={compressionResults}
        onOpenPreview={(res) =>
          setCompareModal({ open: true, mode: 'compressed', result: res })
        }
        onOpenOriginal={(res) =>
          setCompareModal({ open: true, mode: 'original', result: res })
        }
        onCompare={(res) =>
          setCompareModal({ open: true, mode: 'compare', result: res })
        }
        onSaveAs={(res) => void handleSaveResultAs(res)}
        onDiscardLarger={(res) => void handleDiscardLargerResult(res)}
        onKeepLarger={(res) => markResultKept(res.jobId, res.documentId)}
        onRevealInFolder={(p) =>
          void revealFileInFolder(p).catch((err) =>
            showToast(
              err instanceof Error ? err.message : 'Unable to reveal folder.',
              'info'
            )
          )
        }
        onClearResults={clearResults}
      />

      {/* OS Drag-and-Drop Overlay */}
      {osDropActive ? (
        <div
          aria-live="polite"
          className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-6 backdrop-blur-[3px]"
        >
          <div className="flex w-full max-w-md flex-col items-center rounded-[var(--radius-xl)] border-2 border-dashed border-[var(--accent-primary)] bg-[var(--bg-card)] px-8 py-10 text-center shadow-[var(--shadow-elevated)]">
            <div className="flex h-14 w-14 items-center justify-center rounded-[var(--radius-lg)] bg-[var(--accent-soft)] text-[var(--accent-primary)]">
              <FileUp className="h-7 w-7" />
            </div>
            <h3 className="mt-4 text-lg font-semibold text-[var(--text-primary)]">
              Drop PDFs to Compress Locally
            </h3>
            <p className="mt-1.5 text-sm text-[var(--text-secondary)]">
              Release to add these PDF documents to your compression queue.
            </p>
          </div>
        </div>
      ) : null}

      {/* Preview / Original / Side-by-Side Comparison Modal */}
      <CompressionCompareModal
        open={compareModal.open}
        mode={compareModal.mode}
        result={compareModal.result}
        onClose={() =>
          setCompareModal((prev) => ({ ...prev, open: false }))
        }
        onSaveAs={(res) => void handleSaveResultAs(res)}
        onOpenInFullViewer={(filePath) => {
          setCompareModal((prev) => ({ ...prev, open: false }));
          void handleOpenPathInMainViewer(filePath);
        }}
      />

      {/* Password Dialog for Encrypted PDFs */}
      <PasswordDialog
        prompt={activePasswordPrompt}
        onSubmit={handleSubmitPassword}
        onCancel={() => {
          setPasswordTargetItem(null);
          setPasswordPendingDoc(null);
          setPasswordError(null);
        }}
      />
    </div>
  );
};
