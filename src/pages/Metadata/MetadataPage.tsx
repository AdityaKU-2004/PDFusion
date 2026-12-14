import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FileCode2,
  FolderOpen,
  Pencil,
  Shield,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { PasswordDialog } from '@/src/components/dialogs/PasswordDialog';
import { MetadataActionsPanel } from '@/src/components/metadata/MetadataActionsPanel';
import { MetadataConfirmModal } from '@/src/components/metadata/MetadataConfirmModal';
import { MetadataEditorTab } from '@/src/components/metadata/MetadataEditorTab';
import { MetadataInspectorTab } from '@/src/components/metadata/MetadataInspectorTab';
import { MetadataPreviewModal } from '@/src/components/metadata/MetadataPreviewModal';
import { MetadataRemovalTab } from '@/src/components/metadata/MetadataRemovalTab';
import { MetadataSourcePanel } from '@/src/components/metadata/MetadataSourcePanel';
import { SecurityInspectionTab } from '@/src/components/metadata/SecurityInspectionTab';
import { Button } from '@/src/components/ui/Button';
import { useSinglePdfWorkspace } from '@/src/hooks/useSinglePdfWorkspace';
import { importTauriPdfPaths } from '@/src/services/document/documentService';
import {
  recordDirectToolExportFailure,
  recordDirectToolExportSuccess,
  validatePdfOutputBackend,
} from '@/src/services/pdf/exportManagerService';
import { revealFileInFolder } from '@/src/services/pdf/mergeService';
import {
  cancelSanitizationBackend,
  getMetadataRemovalPreviewBackend,
  inspectPdfMetadataBackend,
  inspectPdfSecurityBackend,
  pickMetadataSavePath,
  removePdfMetadataBackend,
  sanitizePdfBackend,
  updatePdfMetadataBackend,
  validateMetadataEditDraft,
} from '@/src/services/pdf/metadataService';
import {
  getDefaultExportDirectory,
  isTauriRuntime,
} from '@/src/services/tauriBridge';
import {
  useDocumentsStore,
  useMetadataStore,
  usePreferencesStore,
  useUIStore,
  useViewerStore,
} from '@/src/stores';
import { buildDefaultMetadataOutputName } from '@/src/stores/useMetadataStore';
import type {
  MetadataExportResult,
  MetadataOperationKind,
  MetadataWorkspaceTab,
  PasswordPromptState,
  PdfDocumentRecord,
} from '@/src/types';
import { formatFileSize } from '@/src/utils/format';

const WORKSPACE_TABS: Array<{
  id: MetadataWorkspaceTab;
  label: string;
  icon: React.FC<{ className?: string }>;
}> = [
  { id: 'metadata', label: 'Inspect Metadata', icon: FileCode2 },
  { id: 'edit', label: 'Edit Metadata', icon: Pencil },
  { id: 'remove', label: 'Remove & Sanitize', icon: Trash2 },
  { id: 'security', label: 'Security Inspection', icon: Shield },
];

export const MetadataPage: React.FC = () => {
  const navigate = useNavigate();
  const libraryDocuments = useDocumentsStore((s) => s.documents);
  const upsertDocuments = useDocumentsStore((s) => s.upsertDocuments);
  const addHistoryEntry = useDocumentsStore((s) => s.addHistoryEntry);
  const defaultExportDirectory = usePreferencesStore(
    (s) => s.defaultExportDirectory
  );
  const openTab = useViewerStore((s) => s.openTab);
  const showToast = useUIStore((s) => s.showToast);

  const selectedDocument = useMetadataStore((s) => s.selectedDocument);
  const activeTab = useMetadataStore((s) => s.activeTab);
  const isInspecting = useMetadataStore((s) => s.isInspecting);
  const inspectionError = useMetadataStore((s) => s.inspectionError);
  const metadataInspection = useMetadataStore((s) => s.metadataInspection);
  const securityReport = useMetadataStore((s) => s.securityReport);
  const removalPreview = useMetadataStore((s) => s.removalPreview);
  const editDraft = useMetadataStore((s) => s.editDraft);
  const removalOptions = useMetadataStore((s) => s.removalOptions);
  const customOutputName = useMetadataStore((s) => s.customOutputName);
  const isProcessing = useMetadataStore((s) => s.isProcessing);
  const progress = useMetadataStore((s) => s.progress);
  const lastResult = useMetadataStore((s) => s.lastResult);
  const operationError = useMetadataStore((s) => s.operationError);

  const selectDocument = useMetadataStore((s) => s.selectDocument);
  const clearDocument = useMetadataStore((s) => s.clearDocument);
  const setSessionPassword = useMetadataStore((s) => s.setSessionPassword);
  const setActiveTab = useMetadataStore((s) => s.setActiveTab);
  const setInspecting = useMetadataStore((s) => s.setInspecting);
  const setInspectionError = useMetadataStore((s) => s.setInspectionError);
  const setMetadataInspection = useMetadataStore(
    (s) => s.setMetadataInspection
  );
  const setSecurityReport = useMetadataStore((s) => s.setSecurityReport);
  const setRemovalPreview = useMetadataStore((s) => s.setRemovalPreview);
  const updateEditDraft = useMetadataStore((s) => s.updateEditDraft);
  const resetEditDraft = useMetadataStore((s) => s.resetEditDraft);
  const addCustomPropertyDraft = useMetadataStore(
    (s) => s.addCustomPropertyDraft
  );
  const updateCustomPropertyDraft = useMetadataStore(
    (s) => s.updateCustomPropertyDraft
  );
  const removeCustomPropertyDraft = useMetadataStore(
    (s) => s.removeCustomPropertyDraft
  );
  const setRemovalMode = useMetadataStore((s) => s.setRemovalMode);
  const updateRemovalOptions = useMetadataStore((s) => s.updateRemovalOptions);
  const toggleStandardKeyRemoval = useMetadataStore(
    (s) => s.toggleStandardKeyRemoval
  );
  const toggleAttachmentRemoval = useMetadataStore(
    (s) => s.toggleAttachmentRemoval
  );
  const setCustomOutputName = useMetadataStore((s) => s.setCustomOutputName);
  const startProcessing = useMetadataStore((s) => s.startProcessing);
  const updateProgress = useMetadataStore((s) => s.updateProgress);
  const completeProcessing = useMetadataStore((s) => s.completeProcessing);
  const failProcessing = useMetadataStore((s) => s.failProcessing);
  const cancelProcessing = useMetadataStore((s) => s.cancelProcessing);
  const clearSensitivePasswords = useMetadataStore(
    (s) => s.clearSensitivePasswords
  );

  const [overwriteConfirmed, setOverwriteConfirmed] = useState(false);
  const [osDropActive, setOsDropActive] = useState(false);
  const osDropCounterRef = useRef(0);

  const [unlockModalDoc, setUnlockModalDoc] =
    useState<PdfDocumentRecord | null>(null);
  const [unlockModalError, setUnlockModalError] = useState<string | null>(null);

  const [confirmState, setConfirmState] = useState<{
    open: boolean;
    operation: MetadataOperationKind | null;
  }>({ open: false, operation: null });

  const [previewResult, setPreviewResult] =
    useState<MetadataExportResult | null>(null);

  const runFullInspection = useCallback(
    async (record: PdfDocumentRecord, password?: string) => {
      setInspecting(true);
      setInspectionError(null);
      try {
        const [meta, sec] = await Promise.all([
          inspectPdfMetadataBackend(record, password),
          inspectPdfSecurityBackend(record, password),
        ]);
        setMetadataInspection(meta);
        setSecurityReport(sec);
      } catch (err) {
        setInspectionError(
          err instanceof Error
            ? err.message
            : 'Unable to inspect PDF metadata or security structures.'
        );
      } finally {
        setInspecting(false);
      }
    },
    [
      setInspecting,
      setInspectionError,
      setMetadataInspection,
      setSecurityReport,
    ]
  );

  const handleDocumentSelected = useCallback(
    async (record: PdfDocumentRecord, _proxy: unknown, password?: string) => {
      selectDocument(record, password);
      await runFullInspection(record, password);
    },
    [runFullInspection, selectDocument]
  );

  const {
    passwordPrompt: workspacePasswordPrompt,
    pickSinglePdf,
    importBrowserFile,
    importTauriPath,
    selectExistingLibraryDoc,
    submitPassword: submitWorkspacePassword,
    cancelPassword: cancelWorkspacePassword,
  } = useSinglePdfWorkspace({
    currentDocumentId: selectedDocument?.documentId ?? null,
    sessionPassword: selectedDocument?.sessionPassword,
    onDocumentSelected: handleDocumentSelected,
  });

  // Listen to native OS file drops while on Metadata & Security page
  useEffect(() => {
    if (!isTauriRuntime()) return;
    let unlisten: (() => void) | undefined;

    void (async () => {
      try {
        const { getCurrentWebview } = await import('@tauri-apps/api/webview');
        unlisten = await getCurrentWebview().onDragDropEvent((event) => {
          if (event.payload.type === 'enter') {
            osDropCounterRef.current += 1;
            setOsDropActive(true);
          } else if (event.payload.type === 'leave') {
            osDropCounterRef.current = Math.max(
              0,
              osDropCounterRef.current - 1
            );
            if (osDropCounterRef.current === 0) setOsDropActive(false);
          } else if (event.payload.type === 'drop') {
            osDropCounterRef.current = 0;
            setOsDropActive(false);
            const pdfPaths = event.payload.paths.filter((p) =>
              p.toLowerCase().endsWith('.pdf')
            );
            if (pdfPaths.length > 0) {
              void importTauriPath(pdfPaths);
            }
          }
        });
      } catch {
        // Ignore if not running inside Tauri webview
      }
    })();

    return () => {
      unlisten?.();
    };
  }, [importTauriPath]);

  // Re-run inspection if a document was already selected in store before returning to this route
  useEffect(() => {
    if (!selectedDocument || metadataInspection || isInspecting) return;
    const record = libraryDocuments.find(
      (d) => d.id === selectedDocument.documentId
    );
    if (record) {
      void runFullInspection(record, selectedDocument.sessionPassword);
    }
  }, [
    isInspecting,
    libraryDocuments,
    metadataInspection,
    runFullInspection,
    selectedDocument,
  ]);

  // Refresh live removal preview whenever options or unlocked doc change
  useEffect(() => {
    if (
      !selectedDocument ||
      !selectedDocument.unlocked ||
      selectedDocument.sourceKind !== 'tauri-path'
    ) {
      setRemovalPreview(null);
      return;
    }

    let cancelled = false;
    void getMetadataRemovalPreviewBackend(
      selectedDocument.filePath,
      removalOptions,
      selectedDocument.sessionPassword
    )
      .then((prev) => {
        if (!cancelled) setRemovalPreview(prev);
      })
      .catch(() => {
        if (!cancelled) setRemovalPreview(null);
      });

    return () => {
      cancelled = true;
    };
  }, [removalOptions, selectedDocument, setRemovalPreview]);

  const recentLibraryDocs = useMemo(
    () =>
      libraryDocuments.filter(
        (d) => d.sourceKind === 'tauri-path' || d.validationStatus === 'valid'
      ),
    [libraryDocuments]
  );

  const editValidationError = useMemo(
    () => validateMetadataEditDraft(editDraft),
    [editDraft]
  );

  const handleOpenUnlockDialog = () => {
    if (!selectedDocument) return;
    const existing = libraryDocuments.find(
      (d) => d.id === selectedDocument.documentId
    );
    setUnlockModalError(null);
    setUnlockModalDoc(
      existing ?? {
        id: selectedDocument.documentId,
        name: selectedDocument.fileName,
        fileType: 'PDF',
        filePath: selectedDocument.filePath,
        sizeBytes: selectedDocument.sizeBytes,
        pageCount: selectedDocument.pageCount,
        importDate: new Date().toISOString(),
        lastAccessedDate: new Date().toISOString(),
        metadata: {
          title: null,
          author: null,
          subject: null,
          creator: null,
          producer: null,
          creationDate: null,
          modificationDate: null,
          pdfVersion: null,
        },
        loadingStatus: 'password-required',
        validationStatus: 'password-required',
        thumbnailDataUrl: selectedDocument.thumbnailDataUrl,
        sourceKind: selectedDocument.sourceKind,
      }
    );
  };

  const handleUnlockExistingDoc = async (password: string) => {
    if (!unlockModalDoc) return;
    try {
      const [meta, sec] = await Promise.all([
        inspectPdfMetadataBackend(unlockModalDoc, password),
        inspectPdfSecurityBackend(unlockModalDoc, password),
      ]);
      if (meta.encrypted && !meta.unlocked) {
        setUnlockModalError('Incorrect password. Please try again.');
        return;
      }
      setSessionPassword(password);
      setMetadataInspection(meta);
      setSecurityReport(sec);
      setUnlockModalDoc(null);
      setUnlockModalError(null);
      showToast(`Unlocked "${unlockModalDoc.name}" in session memory.`, 'success');
    } catch {
      setUnlockModalError('Incorrect password. Please try again.');
    }
  };

  const activePasswordPrompt: PasswordPromptState | null =
    workspacePasswordPrompt ??
    (unlockModalDoc
      ? {
          open: true,
          docId: unlockModalDoc.id,
          fileName: unlockModalDoc.name,
          attemptCount: 0,
          errorMessage: unlockModalError,
        }
      : null);

  const executeOperation = async (
    operation: MetadataOperationKind,
    confirmSigned: boolean
  ) => {
    if (!selectedDocument) return;

    if (
      (operation === 'edit_metadata' || operation === 'sanitize_pdf') &&
      activeTab === 'edit' &&
      editValidationError
    ) {
      showToast(editValidationError, 'info');
      return;
    }

    if (!isTauriRuntime() || selectedDocument.sourceKind !== 'tauri-path') {
      showToast(
        'Modifying metadata and exporting sanitized PDFs require the PDFusion Tauri desktop app.',
        'info'
      );
      return;
    }

    const fallbackName = buildDefaultMetadataOutputName(
      selectedDocument.fileName,
      operation
    );
    const chosenName =
      customOutputName.trim().length > 0 ? customOutputName.trim() : fallbackName;

    const resolvedDefaultDir =
      defaultExportDirectory && !defaultExportDirectory.startsWith('~')
        ? defaultExportDirectory
        : (await getDefaultExportDirectory()) ?? undefined;

    const outputPath = await pickMetadataSavePath(
      chosenName,
      resolvedDefaultDir,
      operation
    );
    if (!outputPath) return;

    const jobId = `meta-${Date.now()}`;
    startProcessing(jobId, operation);

    try {
      let result: MetadataExportResult;
      const expectedPages =
        metadataInspection?.pageCount || selectedDocument.pageCount || 1;

      if (operation === 'edit_metadata') {
        result = await updatePdfMetadataBackend(
          {
            sourcePath: selectedDocument.filePath,
            outputPath,
            password: selectedDocument.sessionPassword,
            patch: editDraft,
            overwrite: overwriteConfirmed,
            confirmSignedModification: confirmSigned,
            jobId,
            documentId: selectedDocument.documentId,
            expectedPages,
          },
          updateProgress
        );
      } else if (operation === 'remove_metadata') {
        result = await removePdfMetadataBackend(
          {
            sourcePath: selectedDocument.filePath,
            outputPath,
            password: selectedDocument.sessionPassword,
            options: {
              ...removalOptions,
              confirmSignedModification: confirmSigned,
            },
            overwrite: overwriteConfirmed,
            jobId,
            documentId: selectedDocument.documentId,
            expectedPages,
          },
          updateProgress
        );
      } else {
        result = await sanitizePdfBackend(
          {
            sourcePath: selectedDocument.filePath,
            outputPath,
            password: selectedDocument.sessionPassword,
            patch: activeTab === 'edit' ? editDraft : undefined,
            options: {
              ...removalOptions,
              confirmSignedModification: confirmSigned,
            },
            overwrite: overwriteConfirmed,
            jobId,
            documentId: selectedDocument.documentId,
            expectedPages,
          },
          updateProgress
        );
      }

      completeProcessing(result);

      if (result.status === 'completed') {
        const opLabel =
          operation === 'edit_metadata'
            ? 'Edit Metadata'
            : operation === 'remove_metadata'
              ? 'Remove Metadata'
              : 'Sanitize PDF';

        const secSummaryParts: string[] = [];
        secSummaryParts.push(
          selectedDocument.encrypted ? 'Unlocked in session' : 'Unencrypted'
        );
        if (securityReport?.signatures.hasSignatures) {
          secSummaryParts.push('Signed source (invalidated on copy)');
        }
        if (result.removedSummary.length > 0) {
          secSummaryParts.push(result.removedSummary.join(', '));
        }

        const mappedOp =
          operation === 'edit_metadata'
            ? 'edit_metadata'
            : operation === 'remove_metadata'
              ? 'remove_metadata'
              : 'sanitize';

        const extRep = await validatePdfOutputBackend({
          outputPath: result.outputPath,
          operationType: mappedOp,
          expectedPageCount: expectedPages,
        });

        // Security: Record ONLY non-sensitive operation summaries (never metadata values or passwords).
        addHistoryEntry({
          id: `hist-${Date.now()}`,
          operation: opLabel,
          sourceNames: [selectedDocument.fileName],
          sourcePath: selectedDocument.filePath,
          outputName: result.outputName,
          outputPath: result.outputPath,
          outputPageCount: result.validation?.actualPages ?? expectedPages,
          outputSizeBytes: result.outputSizeBytes,
          originalSizeBytes: result.originalSizeBytes,
          verificationPassed: Boolean(result.validation?.valid) && extRep.valid,
          fieldsModified: result.fieldsModified,
          removalOptionsSummary: result.removedSummary,
          securitySummary: secSummaryParts.join(' · '),
          durationMs: result.durationMs,
          timestamp: new Date().toISOString(),
          status: 'Completed',
          sizeDeltaLabel: `${formatFileSize(result.originalSizeBytes)} → ${formatFileSize(result.outputSizeBytes)}`,
        });

        recordDirectToolExportSuccess({
          operation: mappedOp,
          sourceNames: [selectedDocument.fileName],
          sourcePaths: [selectedDocument.filePath],
          outputFileName: result.outputName,
          outputDirectory:
            result.outputPath.slice(0, result.outputPath.lastIndexOf('/')) ||
            defaultExportDirectory,
          outputPath: result.outputPath,
          pageCount: result.validation?.actualPages ?? expectedPages,
          sizeBytes: result.outputSizeBytes,
          verified: Boolean(result.validation?.valid) && extRep.valid,
          warnings: extRep.warnings,
          validationReport: extRep,
        });

        showToast(`Saved verified PDF "${result.outputName}".`, 'success');
      } else if (result.status === 'cancelled') {
        showToast('Operation cancelled cleanly.', 'info');
      }
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'PDF metadata operation failed.';
      failProcessing(msg);
      showToast(msg, 'info');
      recordDirectToolExportFailure({
        operation:
          operation === 'edit_metadata'
            ? 'edit_metadata'
            : operation === 'remove_metadata'
              ? 'remove_metadata'
              : 'sanitize',
        sourceNames: [selectedDocument.fileName],
        sourcePaths: [selectedDocument.filePath],
        outputFileName: chosenName,
        outputDirectory: defaultExportDirectory,
        outputPath,
        error: err,
      });
    }
  };

  const handleTriggerExport = (operation: MetadataOperationKind) => {
    if (!selectedDocument) return;

    // Update output filename suggestion if user kept default suffix
    setCustomOutputName(
      buildDefaultMetadataOutputName(selectedDocument.fileName, operation)
    );

    const hasSignatures = Boolean(securityReport?.signatures.hasSignatures);
    const isDestructiveRemoval =
      operation !== 'edit_metadata' &&
      (removalOptions.mode === 'deep' ||
        removalOptions.removeEmbeddedAttachments ||
        removalOptions.removeAnnotations ||
        removalOptions.removeFormFields ||
        (removalPreview?.totalItemsToRemove ?? 0) > 0);

    if (hasSignatures || isDestructiveRemoval) {
      setConfirmState({ open: true, operation });
      return;
    }

    void executeOperation(operation, false);
  };

  const handleOpenResultInViewer = async (result: MetadataExportResult) => {
    const existing = libraryDocuments.find(
      (d) => d.filePath === result.outputPath
    );
    if (existing) {
      openTab(existing.id);
      navigate('/viewer');
      return;
    }

    if (!isTauriRuntime()) {
      showToast('Opening saved files from disk runs in Tauri desktop mode.', 'info');
      return;
    }

    const outcome = await importTauriPdfPaths(
      [result.outputPath],
      libraryDocuments
    );
    if (outcome.imported.length > 0) {
      upsertDocuments(outcome.imported);
      openTab(outcome.imported[0].id);
      navigate('/viewer');
    } else if (outcome.errors.length > 0) {
      showToast(outcome.errors[0].reason, 'info');
    }
  };

  const handleShowInFolder = async (outputPath: string) => {
    try {
      await revealFileInFolder(outputPath);
    } catch (err) {
      showToast(
        err instanceof Error
          ? err.message
          : 'Unable to open output folder.',
        'info'
      );
    }
  };

  const handleCancelProcessing = async () => {
    await cancelSanitizationBackend();
    cancelProcessing();
    showToast('Cancelling PDF operation...', 'info');
  };

  return (
    <div className="mx-auto max-w-[1440px] space-y-5">
      {/* Page Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--accent-soft)] text-[var(--accent-primary)]">
            <Sparkles className="h-5 w-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <h2 className="text-xl font-semibold tracking-tight text-[var(--text-primary)]">
                Metadata & Security
              </h2>
              {selectedDocument ? (
                <span className="text-xs text-[var(--text-muted)] tabular-nums">
                  · {selectedDocument.fileName} ·{' '}
                  {formatFileSize(selectedDocument.sizeBytes)}
                </span>
              ) : null}
            </div>
            <p className="mt-1 text-sm text-[var(--text-secondary)]">
              Inspect Info dictionaries, XMP packets, encryption, permissions, signatures, and attachments — and export sanitized PDFs locally.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            leftIcon={<FolderOpen className="h-4 w-4" />}
            onClick={() => void pickSinglePdf()}
            disabled={isProcessing}
          >
            Open PDF
          </Button>
        </div>
      </div>

      {/* Three-Panel Workspace */}
      <div className="grid gap-5 xl:grid-cols-[290px_minmax(0,1fr)_310px]">
        {/* Left Panel: PDF Selection */}
        <MetadataSourcePanel
          selectedDocument={selectedDocument}
          metadataInspection={metadataInspection}
          securityReport={securityReport}
          recentLibraryDocs={recentLibraryDocs}
          isProcessing={isProcessing}
          isInspecting={isInspecting}
          osDropActive={osDropActive}
          onBrowsePdf={() => void pickSinglePdf()}
          onSelectLibraryDoc={(doc) => void selectExistingLibraryDoc(doc)}
          onRemoveDocument={() => clearDocument()}
          onUnlockClick={handleOpenUnlockDialog}
          onBrowserFilesDropped={(files) => void importBrowserFile(files)}
        />

        {/* Center Panel: Tabbed Metadata & Security Workspace */}
        <div className="min-w-0 space-y-4">
          <div className="flex flex-wrap items-center gap-1.5 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-card)] p-1.5">
            {WORKSPACE_TABS.map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-[var(--radius-sm)] px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                    active
                      ? 'bg-[var(--accent-primary)] text-white'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          {!selectedDocument ? (
            <section className="surface-card p-10 text-center">
              <p className="text-sm font-semibold text-[var(--text-primary)]">
                No PDF selected
              </p>
              <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-[var(--text-secondary)]">
                Choose a PDF from the left panel or drag & drop a local file to inspect Info dictionary metadata, XMP XML tags, encryption, permissions, signatures, and embedded attachments.
              </p>
              <div className="mt-5 flex justify-center">
                <Button
                  variant="primary"
                  size="sm"
                  leftIcon={<FolderOpen className="h-4 w-4" />}
                  onClick={() => void pickSinglePdf()}
                >
                  Select PDF Document
                </Button>
              </div>
            </section>
          ) : activeTab === 'metadata' ? (
            <MetadataInspectorTab
              inspection={metadataInspection}
              isInspecting={isInspecting}
              error={inspectionError}
              onJumpToEdit={() => setActiveTab('edit')}
              onJumpToRemove={() => setActiveTab('remove')}
            />
          ) : activeTab === 'edit' ? (
            <MetadataEditorTab
              inspection={metadataInspection}
              draft={editDraft}
              disabled={isProcessing || !selectedDocument.unlocked}
              onUpdateDraft={updateEditDraft}
              onResetDraft={resetEditDraft}
              onAddCustomProperty={addCustomPropertyDraft}
              onUpdateCustomProperty={updateCustomPropertyDraft}
              onRemoveCustomProperty={removeCustomPropertyDraft}
            />
          ) : activeTab === 'remove' ? (
            <MetadataRemovalTab
              options={removalOptions}
              preview={removalPreview}
              securityReport={securityReport}
              disabled={isProcessing || !selectedDocument.unlocked}
              onSetMode={setRemovalMode}
              onUpdateOptions={updateRemovalOptions}
              onToggleStandardKey={toggleStandardKeyRemoval}
              onToggleAttachment={toggleAttachmentRemoval}
            />
          ) : (
            <SecurityInspectionTab
              report={securityReport}
              isInspecting={isInspecting}
              onUnlockClick={handleOpenUnlockDialog}
              onQueueAllAttachmentsForRemoval={() => {
                const ids =
                  securityReport?.attachments.attachments.map((a) => a.id) ?? [];
                updateRemovalOptions({
                  mode: 'custom',
                  removeEmbeddedAttachments: true,
                  selectedAttachmentIds: ids,
                });
                setActiveTab('remove');
                showToast(
                  'Embedded attachments queued for removal in Remove & Sanitize.',
                  'info'
                );
              }}
            />
          )}
        </div>

        {/* Right Panel: Actions & Safe Export */}
        <MetadataActionsPanel
          selectedDocument={selectedDocument}
          securityReport={securityReport}
          removalPreview={removalPreview}
          customOutputName={customOutputName}
          overwriteConfirmed={overwriteConfirmed}
          isProcessing={isProcessing}
          progress={progress}
          lastResult={lastResult}
          operationError={operationError}
          hasUnsavedEditError={
            activeTab === 'edit' ? editValidationError : null
          }
          onOutputNameChange={setCustomOutputName}
          onToggleOverwrite={setOverwriteConfirmed}
          onTriggerExport={handleTriggerExport}
          onCancelProcessing={() => void handleCancelProcessing()}
          onPreviewResult={(res) => setPreviewResult(res)}
          onOpenResultInViewer={(res) => void handleOpenResultInViewer(res)}
          onShowInFolder={(outPath) => void handleShowInFolder(outPath)}
          onClearPasswords={() => {
            clearSensitivePasswords();
            showToast('Cleared in-memory session password.', 'info');
          }}
        />
      </div>

      {/* Password Dialog for Encrypted PDFs */}
      <PasswordDialog
        prompt={activePasswordPrompt}
        onSubmit={
          workspacePasswordPrompt
            ? submitWorkspacePassword
            : handleUnlockExistingDoc
        }
        onCancel={() => {
          if (workspacePasswordPrompt) {
            cancelWorkspacePassword();
          } else {
            setUnlockModalDoc(null);
            setUnlockModalError(null);
          }
        }}
      />

      {/* Confirmation Modal for Signed Docs / Destructive Removal */}
      <MetadataConfirmModal
        open={confirmState.open}
        operation={confirmState.operation}
        fileName={selectedDocument?.fileName ?? 'Document.pdf'}
        hasSignatures={Boolean(securityReport?.signatures.hasSignatures)}
        preview={removalPreview}
        onConfirm={(confirmSigned) => {
          const op = confirmState.operation;
          setConfirmState({ open: false, operation: null });
          if (op) {
            void executeOperation(op, confirmSigned);
          }
        }}
        onCancel={() => setConfirmState({ open: false, operation: null })}
      />

      {/* Post-Export Preview Modal */}
      <MetadataPreviewModal
        open={Boolean(previewResult)}
        result={previewResult}
        onClose={() => setPreviewResult(null)}
      />
    </div>
  );
};
