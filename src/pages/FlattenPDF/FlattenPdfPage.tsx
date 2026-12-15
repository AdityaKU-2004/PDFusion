import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  FileCheck2,
  FolderOpen,
  FolderSearch,
  Layers,
  Lock,
  ShieldAlert,
  Stamp,
  Trash2,
  Upload,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { PasswordDialog } from '@/src/components/dialogs/PasswordDialog';
import { Button } from '@/src/components/ui/Button';
import { Switch } from '@/src/components/ui/Switch';
import { useSinglePdfWorkspace } from '@/src/hooks/useSinglePdfWorkspace';
import { importTauriPdfPaths } from '@/src/services/document/documentService';
import {
  recordDirectToolExportFailure,
  recordDirectToolExportSuccess,
  validatePdfOutputBackend,
} from '@/src/services/pdf/exportManagerService';
import {
  buildDefaultFlattenOutputName,
  cancelFlattenBackend,
  flattenPdfBackend,
  inspectFlattenTargetsBackend,
  pickFlattenSavePath,
} from '@/src/services/pdf/flattenService';
import { revealFileInFolder } from '@/src/services/pdf/mergeService';
import {
  getDefaultExportDirectory,
  isTauriRuntime,
} from '@/src/services/tauriBridge';
import {
  useDocumentsStore,
  usePreferencesStore,
  useUIStore,
  useViewerStore,
} from '@/src/stores';
import type {
  FlattenEngineMode,
  FlattenInspectionReport,
  FlattenPdfResult,
  FlattenProgressEvent,
  PdfDocumentRecord,
} from '@/src/types';
import { formatFileSize } from '@/src/utils/format';

export const FlattenPdfPage: React.FC = () => {
  const navigate = useNavigate();
  const libraryDocuments = useDocumentsStore((s) => s.documents);
  const upsertDocuments = useDocumentsStore((s) => s.upsertDocuments);
  const addHistoryEntry = useDocumentsStore((s) => s.addHistoryEntry);
  const defaultExportDirectory = usePreferencesStore(
    (s) => s.defaultExportDirectory
  );
  const openTab = useViewerStore((s) => s.openTab);
  const showToast = useUIStore((s) => s.showToast);

  const [selectedDoc, setSelectedDoc] = useState<PdfDocumentRecord | null>(null);
  const [sessionPassword, setSessionPassword] = useState<string | undefined>(
    undefined
  );
  const [inspection, setInspection] = useState<FlattenInspectionReport | null>(
    null
  );
  const [isInspecting, setIsInspecting] = useState(false);
  const [inspectionError, setInspectionError] = useState<string | null>(null);

  const [mode, setMode] = useState<FlattenEngineMode>('native_interactive');
  const [flattenForms, setFlattenForms] = useState(true);
  const [flattenAnnotations, setFlattenAnnotations] = useState(true);
  const [preserveLinks, setPreserveLinks] = useState(true);
  const [flattenLayers, setFlattenLayers] = useState(true);
  const [overwrite, setOverwrite] = useState(false);
  const [confirmSigned, setConfirmSigned] = useState(false);
  const [outputName, setOutputName] = useState('');

  const [isProcessing, setIsProcessing] = useState(false);
  const [progress, setProgress] = useState<FlattenProgressEvent | null>(null);
  const [lastResult, setLastResult] = useState<FlattenPdfResult | null>(null);
  const [operationError, setOperationError] = useState<string | null>(null);

  const [osDropActive, setOsDropActive] = useState(false);
  const [webDropActive, setWebDropActive] = useState(false);
  const osDropCounterRef = useRef(0);
  const browserInputRef = useRef<HTMLInputElement>(null);

  const runInspect = useCallback(
    async (record: PdfDocumentRecord, password?: string) => {
      setIsInspecting(true);
      setInspectionError(null);
      try {
        const rep = await inspectFlattenTargetsBackend(record, password);
        setInspection(rep);
        if (!rep.ghostscriptAvailable && mode === 'ghostscript_print') {
          setMode('native_interactive');
        }
      } catch (err) {
        setInspectionError(
          err instanceof Error
            ? err.message
            : 'Unable to inspect interactive elements in this PDF.'
        );
      } finally {
        setIsInspecting(false);
      }
    },
    [mode]
  );

  const handleDocumentSelected = useCallback(
    async (record: PdfDocumentRecord, _proxy: unknown, password?: string) => {
      setSelectedDoc(record);
      setSessionPassword(password);
      setOutputName(buildDefaultFlattenOutputName(record.name));
      setLastResult(null);
      setOperationError(null);
      setConfirmSigned(false);
      await runInspect(record, password);
    },
    [runInspect]
  );

  const {
    passwordPrompt,
    pickSinglePdf,
    importBrowserFile,
    importTauriPath,
    selectExistingLibraryDoc,
    submitPassword,
    cancelPassword,
  } = useSinglePdfWorkspace({
    currentDocumentId: selectedDoc?.id ?? null,
    sessionPassword,
    onDocumentSelected: handleDocumentSelected,
  });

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
            osDropCounterRef.current = Math.max(0, osDropCounterRef.current - 1);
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
        // Ignore outside Tauri webview
      }
    })();

    return () => {
      unlisten?.();
    };
  }, [importTauriPath]);

  const recentLibraryDocs = useMemo(
    () =>
      libraryDocuments.filter(
        (d) => d.sourceKind === 'tauri-path' || d.validationStatus === 'valid'
      ),
    [libraryDocuments]
  );

  const canFlatten =
    Boolean(selectedDoc) &&
    !isProcessing &&
    !isInspecting &&
    (flattenForms || flattenAnnotations || flattenLayers) &&
    (!inspection?.hasSignatures || confirmSigned);

  const handleFlattenExport = async () => {
    if (!selectedDoc) return;
    if (!isTauriRuntime() || selectedDoc.sourceKind !== 'tauri-path') {
      showToast(
        'PDF flattening exports local files inside the PDFusion Tauri desktop app.',
        'info'
      );
      return;
    }

    if (inspection?.hasSignatures && !confirmSigned) {
      showToast(
        'Confirm that signature invalidation on the flattened copy is acceptable first.',
        'info'
      );
      return;
    }

    const fallbackName = buildDefaultFlattenOutputName(selectedDoc.name);
    const chosenName = outputName.trim() ? outputName.trim() : fallbackName;
    const resolvedDir =
      defaultExportDirectory && !defaultExportDirectory.startsWith('~')
        ? defaultExportDirectory
        : (await getDefaultExportDirectory()) ?? undefined;

    const savePath = await pickFlattenSavePath(chosenName, resolvedDir);
    if (!savePath) return;

    const jobId = `flat-${Date.now()}`;
    setIsProcessing(true);
    setOperationError(null);
    setLastResult(null);
    setProgress({
      jobId,
      stage: 'inspecting',
      percent: 10,
      message: 'Preparing local flatten job...',
    });

    try {
      const result = await flattenPdfBackend(
        {
          sourcePath: selectedDoc.filePath,
          outputPath: savePath,
          password: sessionPassword,
          mode,
          flattenForms,
          flattenAnnotations,
          preserveLinks,
          flattenLayers,
          overwrite,
          confirmSignedModification: confirmSigned,
          jobId,
        },
        (ev) => setProgress(ev)
      );

      setLastResult(result);

      if (result.status === 'completed') {
        const extRep = await validatePdfOutputBackend({
          outputPath: result.outputPath,
          operationType: 'flatten',
          expectedPageCount: result.pageCount,
        });

        addHistoryEntry({
          id: `hist-${Date.now()}`,
          operation: 'Flatten PDF',
          sourceNames: [selectedDoc.name],
          sourcePath: selectedDoc.filePath,
          outputName: result.outputName,
          outputPath: result.outputPath,
          outputPageCount: result.pageCount,
          outputSizeBytes: result.outputSizeBytes,
          originalSizeBytes: result.originalSizeBytes,
          verificationPassed: result.verified && extRep.valid,
          durationMs: result.durationMs,
          timestamp: new Date().toISOString(),
          status: 'Completed',
          sizeDeltaLabel: `${formatFileSize(result.originalSizeBytes)} → ${formatFileSize(result.outputSizeBytes)}`,
        });

        recordDirectToolExportSuccess({
          operation: 'flatten',
          sourceNames: [selectedDoc.name],
          sourcePaths: [selectedDoc.filePath],
          outputFileName: result.outputName,
          outputDirectory:
            result.outputPath.slice(0, result.outputPath.lastIndexOf('/')) ||
            defaultExportDirectory,
          outputPath: result.outputPath,
          pageCount: result.pageCount,
          sizeBytes: result.outputSizeBytes,
          verified: result.verified && extRep.valid,
          warnings: [...result.warnings, ...extRep.warnings],
          validationReport: extRep,
        });

        showToast(`Saved flattened PDF "${result.outputName}".`, 'success');
      } else if (result.status === 'cancelled') {
        showToast('Flatten operation cancelled cleanly.', 'info');
      }
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'PDF flattening failed.';
      setOperationError(msg);
      showToast(msg, 'info');
      recordDirectToolExportFailure({
        operation: 'flatten',
        sourceNames: [selectedDoc.name],
        sourcePaths: [selectedDoc.filePath],
        outputFileName: chosenName,
        outputDirectory: defaultExportDirectory,
        outputPath: savePath,
        error: err,
      });
    } finally {
      setIsProcessing(false);
    }
  };

  const handleOpenResultInViewer = async (result: FlattenPdfResult) => {
    const existing = libraryDocuments.find(
      (d) => d.filePath === result.outputPath
    );
    if (existing) {
      openTab(existing.id);
      navigate('/viewer');
      return;
    }

    if (!isTauriRuntime()) return;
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

  return (
    <div className="mx-auto max-w-[1440px] space-y-5">
      {/* Page Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--accent-soft)] text-[var(--accent-primary)]">
            <Stamp className="h-5 w-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <h2 className="text-xl font-semibold tracking-tight text-[var(--text-primary)]">
                Flatten PDF
              </h2>
              {selectedDoc ? (
                <span className="font-mono-tabular text-xs text-[var(--text-muted)] tabular-nums">
                  · {selectedDoc.name} · {formatFileSize(selectedDoc.sizeBytes)}
                </span>
              ) : null}
            </div>
            <p className="mt-1 text-sm text-[var(--text-secondary)]">
              Bake interactive AcroForm fields, markup annotations, and optional layers permanently into static page graphics.
            </p>
          </div>
        </div>

        <Button
          variant="secondary"
          size="sm"
          leftIcon={<FolderOpen className="h-4 w-4" />}
          onClick={() => void pickSinglePdf()}
          disabled={isProcessing}
          className="whitespace-nowrap shrink-0"
        >
          Open PDF
        </Button>
      </div>

      {/* Three-Column Workbench */}
      <div className="grid gap-5 xl:grid-cols-[290px_minmax(0,1fr)_320px]">
        {/* Left: Source Selection */}
        <aside className="surface-card space-y-4 p-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
              Source PDF
            </h3>
            {selectedDoc ? (
              <button
                type="button"
                onClick={() => {
                  setSelectedDoc(null);
                  setSessionPassword(undefined);
                  setInspection(null);
                  setLastResult(null);
                  setOperationError(null);
                }}
                disabled={isProcessing}
                className="inline-flex items-center gap-1 text-xs text-[var(--text-muted)] transition-colors hover:text-[var(--danger-fg)]"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Clear</span>
              </button>
            ) : null}
          </div>

          <input
            ref={browserInputRef}
            type="file"
            accept=".pdf,application/pdf"
            className="hidden"
            onChange={(e) => {
              if (e.target.files) {
                void importBrowserFile(Array.from(e.target.files));
                e.target.value = '';
              }
            }}
          />

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setWebDropActive(true);
            }}
            onDragLeave={() => setWebDropActive(false)}
            onDrop={(e) => {
              e.preventDefault();
              setWebDropActive(false);
              if (e.dataTransfer.files?.length) {
                void importBrowserFile(Array.from(e.dataTransfer.files));
              }
            }}
            className={`rounded-[var(--radius-md)] border border-dashed p-5 text-center transition-colors ${
              osDropActive || webDropActive
                ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]'
                : 'border-[var(--border-strong)] bg-[var(--bg-elevated)]/30'
            }`}
          >
            <Upload className="mx-auto h-6 w-6 text-[var(--accent-primary)]" />
            <p className="mt-2 text-xs font-medium text-[var(--text-primary)]">
              Drop a local PDF here
            </p>
            <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
              Forms, stamps, markups, and OCG layers stay strictly on this computer
            </p>
            <div className="mt-3">
              <Button
                variant="secondary"
                size="sm"
                onClick={() =>
                  isTauriRuntime()
                    ? void pickSinglePdf()
                    : browserInputRef.current?.click()
                }
                disabled={isProcessing}
              >
                Browse File
              </Button>
            </div>
          </div>

          {selectedDoc ? (
            <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/40 p-3 space-y-1.5">
              <p className="truncate text-xs font-semibold text-[var(--text-primary)]">
                {selectedDoc.name}
              </p>
              <p className="font-mono-tabular text-[11px] text-[var(--text-secondary)]">
                {selectedDoc.pageCount} page(s) ·{' '}
                {formatFileSize(selectedDoc.sizeBytes)}
              </p>
              {inspection?.encrypted ? (
                <p className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--success-fg)]">
                  <Lock className="h-3 w-3" />
                  <span>Unlocked for this session</span>
                </p>
              ) : null}
            </div>
          ) : null}

          {recentLibraryDocs.length > 0 ? (
            <div className="space-y-2 border-t border-[var(--border-subtle)] pt-3">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                Recent Documents
              </p>
              <div className="max-h-56 space-y-1 overflow-y-auto">
                {recentLibraryDocs.slice(0, 8).map((doc) => {
                  const active = selectedDoc?.id === doc.id;
                  return (
                    <button
                      key={doc.id}
                      type="button"
                      disabled={isProcessing}
                      onClick={() => void selectExistingLibraryDoc(doc)}
                      className={`flex w-full items-center justify-between gap-2 rounded-[var(--radius-sm)] px-2.5 py-2 text-left text-xs transition-colors ${
                        active
                          ? 'bg-[var(--accent-soft)] font-medium text-[var(--accent-primary)]'
                          : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <span className="truncate">{doc.name}</span>
                      <span className="shrink-0 font-mono-tabular text-[11px] text-[var(--text-muted)]">
                        {doc.pageCount}p
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}
        </aside>

        {/* Center: Target Inspection & Flatten Options */}
        <section className="space-y-4">
          {!selectedDoc ? (
            <div className="surface-card p-10 text-center">
              <Stamp className="mx-auto h-9 w-9 text-[var(--accent-primary)]" />
              <h3 className="mt-3 text-base font-semibold text-[var(--text-primary)]">
                Select a PDF to Inspect & Flatten
              </h3>
              <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-[var(--text-secondary)]">
                PDFusion analyzes fillable AcroForm fields, markup annotations, interactive links, and optional content layers before permanently baking them into a verified output copy.
              </p>
              <div className="mt-5 flex justify-center">
                <Button
                  variant="primary"
                  size="sm"
                  leftIcon={<FolderOpen className="h-4 w-4" />}
                  onClick={() =>
                    isTauriRuntime()
                      ? void pickSinglePdf()
                      : browserInputRef.current?.click()
                  }
                >
                  Select PDF Document
                </Button>
              </div>
            </div>
          ) : (
            <>
              {/* Inspection Summary */}
              <div className="surface-card space-y-4 p-5">
                <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
                  <div>
                    <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                      Detected Interactive Structures
                    </h3>
                    <p className="text-xs text-[var(--text-secondary)]">
                      {isInspecting
                        ? 'Scanning AcroForm dictionary, page annotations, and layers...'
                        : 'Summary of interactive elements found in this PDF'}
                    </p>
                  </div>
                </div>

                {inspectionError ? (
                  <div className="rounded-[var(--radius-md)] border border-[var(--danger-fg)]/30 bg-[var(--danger-fg)]/10 p-3 text-xs text-[var(--danger-fg)]">
                    {inspectionError}
                  </div>
                ) : null}

                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/40 p-3">
                    <p className="text-[11px] text-[var(--text-muted)]">
                      Form Fields
                    </p>
                    <p className="mt-1 font-mono-tabular text-lg font-semibold text-[var(--text-primary)]">
                      {inspection?.formFieldCount ?? 0}
                    </p>
                  </div>
                  <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/40 p-3">
                    <p className="text-[11px] text-[var(--text-muted)]">
                      Annotations
                    </p>
                    <p className="mt-1 font-mono-tabular text-lg font-semibold text-[var(--text-primary)]">
                      {inspection?.annotationCount ?? 0}
                    </p>
                  </div>
                  <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/40 p-3">
                    <p className="text-[11px] text-[var(--text-muted)]">
                      Hyperlinks
                    </p>
                    <p className="mt-1 font-mono-tabular text-lg font-semibold text-[var(--text-primary)]">
                      {inspection?.linkAnnotationCount ?? 0}
                    </p>
                  </div>
                  <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/40 p-3">
                    <p className="text-[11px] text-[var(--text-muted)]">
                      OCG Layers
                    </p>
                    <p className="mt-1 font-mono-tabular text-lg font-semibold text-[var(--text-primary)]">
                      {inspection?.hasOptionalContentLayers ? 'Present' : 'None'}
                    </p>
                  </div>
                </div>

                {inspection?.hasSignatures ? (
                  <div className="space-y-2.5 rounded-[var(--radius-md)] border border-[var(--warning-fg)]/40 bg-[var(--warning-fg)]/10 p-3.5 text-xs">
                    <div className="flex items-start gap-2">
                      <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[var(--warning-fg)]" />
                      <div>
                        <p className="font-semibold text-[var(--text-primary)]">
                          Digital signatures detected
                        </p>
                        <p className="mt-0.5 text-[var(--text-secondary)]">
                          Flattening alters the PDF structure and will invalidate existing cryptographic signatures in the exported copy. Your original signed file remains untouched.
                        </p>
                      </div>
                    </div>
                    <label className="flex cursor-pointer items-center gap-2 pt-1 font-medium text-[var(--text-primary)]">
                      <input
                        type="checkbox"
                        checked={confirmSigned}
                        onChange={(e) => setConfirmSigned(e.target.checked)}
                        className="h-4 w-4 rounded border-[var(--border-strong)] accent-[var(--accent-primary)]"
                      />
                      <span>
                        I understand signature invalidation on the flattened copy
                      </span>
                    </label>
                  </div>
                ) : null}
              </div>

              {/* Engine Mode & Flattening Options */}
              <div className="surface-card space-y-5 p-5">
                <div>
                  <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                    Flattening Engine
                  </h3>
                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    <button
                      type="button"
                      disabled={isProcessing}
                      onClick={() => setMode('native_interactive')}
                      className={`rounded-[var(--radius-md)] border p-3.5 text-left transition-colors ${
                        mode === 'native_interactive'
                          ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)]/30 hover:border-[var(--border-strong)]'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <Layers className="h-4 w-4 text-[var(--accent-primary)]" />
                        <span className="text-xs font-semibold text-[var(--text-primary)]">
                          Native PDFusion Flatten
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                        Bakes appearance streams directly into vector page graphics with zero external dependencies.
                      </p>
                    </button>

                    <button
                      type="button"
                      disabled={
                        isProcessing ||
                        (Boolean(inspection) && !inspection?.ghostscriptAvailable)
                      }
                      onClick={() => setMode('ghostscript_print')}
                      className={`rounded-[var(--radius-md)] border p-3.5 text-left transition-colors disabled:opacity-55 ${
                        mode === 'ghostscript_print'
                          ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)]/30 hover:border-[var(--border-strong)]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-[var(--text-primary)]">
                          Ghostscript Print Flatten
                        </span>
                        <span className="font-mono-tabular text-[10px] text-[var(--text-muted)]">
                          {inspection?.ghostscriptAvailable
                            ? 'Available'
                            : 'Optional'}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                        {inspection?.ghostscriptAvailable
                          ? 'Re-distills complex forms, stamps, and dynamic layers for universal print viewers.'
                          : 'Requires system Ghostscript (sudo apt install ghostscript).'}
                      </p>
                    </button>
                  </div>
                </div>

                <div className="divide-y divide-[var(--border-subtle)] border-t border-[var(--border-subtle)]">
                  <div className="flex items-center justify-between gap-4 py-3">
                    <div>
                      <p className="text-xs font-semibold text-[var(--text-primary)]">
                        Flatten AcroForm & XFA Fields
                      </p>
                      <p className="text-[11px] text-[var(--text-secondary)]">
                        Convert fillable text inputs, checkboxes, and dropdowns into non-editable page content.
                      </p>
                    </div>
                    <Switch
                      id="flatten-forms-switch"
                      label="Flatten AcroForm fields"
                      checked={flattenForms}
                      onChange={setFlattenForms}
                    />
                  </div>

                  <div className="flex items-center justify-between gap-4 py-3">
                    <div>
                      <p className="text-xs font-semibold text-[var(--text-primary)]">
                        Flatten Comments, Highlights & Stamps
                      </p>
                      <p className="text-[11px] text-[var(--text-secondary)]">
                        Merge annotation appearances permanently onto pages and remove interactive annotation objects.
                      </p>
                    </div>
                    <Switch
                      id="flatten-annots-switch"
                      label="Flatten annotations"
                      checked={flattenAnnotations}
                      onChange={setFlattenAnnotations}
                    />
                  </div>

                  <div className="flex items-center justify-between gap-4 py-3">
                    <div>
                      <p className="text-xs font-semibold text-[var(--text-primary)]">
                        Preserve Clickable Document Links
                      </p>
                      <p className="text-[11px] text-[var(--text-secondary)]">
                        Keep URI and internal page hyperlinks active while flattening markup annotations.
                      </p>
                    </div>
                    <Switch
                      id="preserve-links-switch"
                      label="Preserve links"
                      checked={preserveLinks}
                      onChange={setPreserveLinks}
                    />
                  </div>

                  <div className="flex items-center justify-between gap-4 pt-3">
                    <div>
                      <p className="text-xs font-semibold text-[var(--text-primary)]">
                        Flatten Optional Content Layers (OCG)
                      </p>
                      <p className="text-[11px] text-[var(--text-secondary)]">
                        Lock CAD/layer structures so visibility states cannot be toggled after export.
                      </p>
                    </div>
                    <Switch
                      id="flatten-layers-switch"
                      label="Flatten optional content layers"
                      checked={flattenLayers}
                      onChange={setFlattenLayers}
                    />
                  </div>
                </div>
              </div>
            </>
          )}
        </section>

        {/* Right: Export & Verification Summary */}
        <aside className="surface-card space-y-4 p-5">
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">
            Export Flattened PDF
          </h3>

          <div className="space-y-1.5">
            <label
              htmlFor="flatten-output-name"
              className="text-xs font-medium text-[var(--text-secondary)]"
            >
              Output Filename
            </label>
            <input
              id="flatten-output-name"
              type="text"
              value={outputName}
              onChange={(e) => setOutputName(e.target.value)}
              disabled={!selectedDoc || isProcessing}
              placeholder="Document_Flattened.pdf"
              className="h-9 w-full rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 font-mono-tabular text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none disabled:opacity-50"
            />
          </div>

          <label className="flex cursor-pointer items-center gap-2 text-xs text-[var(--text-secondary)]">
            <input
              type="checkbox"
              checked={overwrite}
              disabled={isProcessing}
              onChange={(e) => setOverwrite(e.target.checked)}
              className="h-3.5 w-3.5 rounded border-[var(--border-strong)] accent-[var(--accent-primary)]"
            />
            <span>Allow overwriting an existing output file</span>
          </label>

          {isProcessing && progress ? (
            <div className="space-y-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/40 p-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[var(--text-primary)]">
                  {progress.message}
                </span>
                <span className="font-mono-tabular text-[var(--accent-primary)]">
                  {progress.percent}%
                </span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--border-subtle)]">
                <div
                  className="h-full bg-[var(--accent-primary)] transition-all duration-200"
                  style={{ width: `${Math.max(5, progress.percent)}%` }}
                />
              </div>
              <Button
                variant="secondary"
                size="sm"
                className="w-full"
                onClick={() => void cancelFlattenBackend()}
              >
                Cancel Operation
              </Button>
            </div>
          ) : (
            <Button
              variant="primary"
              size="md"
              className="w-full whitespace-nowrap"
              disabled={!canFlatten}
              leftIcon={<FileCheck2 className="h-4 w-4" />}
              onClick={() => void handleFlattenExport()}
            >
              Flatten & Export PDF
            </Button>
          )}

          {operationError ? (
            <div className="flex items-start gap-2 rounded-[var(--radius-md)] border border-[var(--danger-fg)]/30 bg-[var(--danger-fg)]/10 p-3 text-xs text-[var(--danger-fg)]">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{operationError}</span>
            </div>
          ) : null}

          {lastResult && lastResult.status === 'completed' ? (
            <div className="space-y-3 rounded-[var(--radius-md)] border border-[var(--success-fg)]/30 bg-[var(--success-bg)]/40 p-3.5 text-xs">
              <div className="flex items-center gap-2 font-semibold text-[var(--success-fg)]">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>Flattened PDF Verified</span>
              </div>
              <dl className="space-y-1 text-[11px] text-[var(--text-secondary)]">
                <div className="flex justify-between gap-2">
                  <dt>Output</dt>
                  <dd className="truncate font-mono-tabular text-[var(--text-primary)]">
                    {lastResult.outputName}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt>Pages</dt>
                  <dd className="font-mono-tabular text-[var(--text-primary)]">
                    {lastResult.pageCount}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt>Size</dt>
                  <dd className="font-mono-tabular text-[var(--text-primary)]">
                    {formatFileSize(lastResult.outputSizeBytes)}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt>Baked Items</dt>
                  <dd className="font-mono-tabular text-[var(--text-primary)]">
                    {lastResult.flattenedFieldsCount} field(s) ·{' '}
                    {lastResult.flattenedAnnotationsCount} annot(s)
                  </dd>
                </div>
              </dl>

              <div className="flex flex-col gap-2 pt-1">
                <Button
                  variant="secondary"
                  size="sm"
                  className="w-full whitespace-nowrap"
                  leftIcon={<Eye className="h-3.5 w-3.5" />}
                  onClick={() => void handleOpenResultInViewer(lastResult)}
                >
                  Open in Document Viewer
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="w-full whitespace-nowrap"
                  leftIcon={<FolderSearch className="h-3.5 w-3.5" />}
                  onClick={() => void revealFileInFolder(lastResult.outputPath)}
                >
                  Show in Folder
                </Button>
              </div>
            </div>
          ) : null}
        </aside>
      </div>

      <PasswordDialog
        prompt={passwordPrompt}
        onSubmit={submitPassword}
        onCancel={cancelPassword}
      />
    </div>
  );
};
