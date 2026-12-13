import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  ExternalLink,
  FileCode2,
  FolderSearch,
  History,
  Minimize2,
  Trash2,
} from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { Button } from '@/src/components/ui/Button';
import { importTauriPdfPaths } from '@/src/services/document/documentService';
import { revealFileInFolder } from '@/src/services/pdf/mergeService';
import { isTauriRuntime } from '@/src/services/tauriBridge';
import {
  useCompressionStore,
  useDocumentsStore,
  useMetadataStore,
  useUIStore,
  useViewerStore,
} from '@/src/stores';
import type { ProcessingHistoryItem } from '@/src/types';
import { formatFileSize, formatShortDate } from '@/src/utils/format';

export const HistoryPage: React.FC = () => {
  const navigate = useNavigate();
  const history = useDocumentsStore((s) => s.history);
  const documents = useDocumentsStore((s) => s.documents);
  const upsertDocuments = useDocumentsStore((s) => s.upsertDocuments);
  const removeHistoryEntry = useDocumentsStore((s) => s.removeHistoryEntry);
  const addCompressionFiles = useCompressionStore((s) => s.addFiles);
  const selectMetadataDocument = useMetadataStore((s) => s.selectDocument);
  const setMetadataActiveTab = useMetadataStore((s) => s.setActiveTab);
  const openTab = useViewerStore((s) => s.openTab);
  const showToast = useUIStore((s) => s.showToast);

  const [operationFilter, setOperationFilter] = useState<string>('all');
  const [expandedOutputsId, setExpandedOutputsId] = useState<string | null>(null);

  const operations = useMemo(() => {
    const unique = Array.from(new Set(history.map((item) => item.operation)));
    return ['all', ...unique];
  }, [history]);

  const filteredHistory = useMemo(() => {
    if (operationFilter === 'all') return history;
    return history.filter((item) => item.operation === operationFilter);
  }, [history, operationFilter]);

  const hasOnlySampleEntries = useMemo(
    () => history.length > 0 && history.every((item) => item.isDemoData),
    [history]
  );

  const openPathInViewer = async (targetPath: string) => {
    if (!targetPath) return;

    const existing = documents.find((d) => d.filePath === targetPath);
    if (existing) {
      openTab(existing.id);
      navigate('/viewer');
      return;
    }

    if (!isTauriRuntime()) {
      showToast(
        'Opening saved output paths from disk runs in Tauri desktop mode.',
        'info'
      );
      return;
    }

    const outcome = await importTauriPdfPaths([targetPath], documents);
    if (outcome.imported.length > 0) {
      upsertDocuments(outcome.imported);
      openTab(outcome.imported[0].id);
      navigate('/viewer');
    } else if (outcome.errors.length > 0) {
      showToast(outcome.errors[0].reason, 'info');
    }
  };

  const handleOpenPdf = async (item: ProcessingHistoryItem) => {
    const target = item.outputPath ?? item.outputPaths?.[0];
    if (!target) return;
    await openPathInViewer(target);
  };

  const handleShowInFolder = async (targetPath: string) => {
    try {
      await revealFileInFolder(targetPath);
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Unable to reveal location in folder.',
        'info'
      );
    }
  };

  const handleCompressAgain = async (item: ProcessingHistoryItem) => {
    const srcPath = item.sourcePath;
    if (!srcPath) {
      navigate('/compress');
      return;
    }

    const existing = documents.find((d) => d.filePath === srcPath);
    if (existing) {
      addCompressionFiles([existing]);
      navigate('/compress');
      return;
    }

    if (!isTauriRuntime()) {
      navigate('/compress');
      return;
    }

    const outcome = await importTauriPdfPaths([srcPath], documents);
    if (outcome.imported.length > 0) {
      upsertDocuments(outcome.imported);
      addCompressionFiles(outcome.imported);
      navigate('/compress');
    } else if (outcome.errors.length > 0) {
      showToast(outcome.errors[0].reason, 'info');
    }
  };

  const handleRepeatMetadata = async (item: ProcessingHistoryItem) => {
    const targetTab =
      item.operation === 'Edit Metadata'
        ? 'edit'
        : item.operation === 'Remove Metadata' ||
            item.operation === 'Sanitize PDF'
          ? 'remove'
          : 'metadata';

    setMetadataActiveTab(targetTab);

    const srcPath = item.sourcePath;
    if (!srcPath) {
      navigate('/metadata');
      return;
    }

    const existing = documents.find((d) => d.filePath === srcPath);
    if (existing) {
      selectMetadataDocument(existing);
      navigate('/metadata');
      return;
    }

    if (!isTauriRuntime()) {
      navigate('/metadata');
      return;
    }

    const outcome = await importTauriPdfPaths([srcPath], documents);
    if (outcome.imported.length > 0) {
      upsertDocuments(outcome.imported);
      selectMetadataDocument(outcome.imported[0]);
      navigate('/metadata');
    } else if (outcome.errors.length > 0) {
      showToast(outcome.errors[0].reason, 'info');
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="space-y-2">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to Dashboard</span>
        </Link>

        <div className="flex items-start gap-3.5 pt-1">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--accent-soft)] text-[var(--accent-primary)]">
            <History className="h-5 w-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <h2 className="text-xl font-semibold tracking-tight text-[var(--text-primary)]">
                Processing History
              </h2>
              <span className="text-xs text-[var(--text-muted)] tabular-nums">
                · {history.length} recorded{' '}
                {history.length === 1 ? 'operation' : 'operations'}
                {hasOnlySampleEntries ? ' · Includes initial sample entries' : ''}
              </span>
            </div>
            <p className="mt-1 text-sm text-[var(--text-secondary)]">
              Audit completed local merge, split, page organization, redaction, compression, and metadata jobs along with saved output locations.
            </p>
          </div>
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="flex w-fit flex-wrap items-center gap-1.5 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-card)] p-1.5">
        {operations.map((op) => (
          <button
            key={op}
            type="button"
            onClick={() => setOperationFilter(op)}
            className={`shrink-0 whitespace-nowrap rounded-[var(--radius-sm)] px-3 py-1.5 text-xs font-medium transition-colors ${
              operationFilter === op
                ? 'bg-[var(--accent-primary)] text-white'
                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
            }`}
          >
            {op === 'all' ? 'All Operations' : op}
          </button>
        ))}
      </div>

      {/* History List */}
      <section className="surface-card overflow-hidden">
        {filteredHistory.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-medium text-[var(--text-primary)]">
              No operations match this filter
            </p>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              Completed local Merge, Split, Organize, Redaction, and Compress PDF jobs are recorded here automatically.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[var(--border-subtle)]">
            {filteredHistory.map((item) => {
              const outputPaths = item.outputPaths?.filter(Boolean) ?? [];
              const hasMultipleOutputs = outputPaths.length > 1;
              const isExpanded = expandedOutputsId === item.id;
              const folderTarget = item.outputDirectory ?? item.outputPath ?? outputPaths[0];
              const openTarget = item.outputPath ?? outputPaths[0];

              return (
                <div key={item.id} className="px-5 py-4">
                  <div className="flex flex-col justify-between gap-3 lg:flex-row lg:items-center">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span className="text-sm font-semibold text-[var(--text-primary)]">
                          {item.operation}
                        </span>
                        <span className="text-xs text-[var(--text-muted)]">·</span>
                        <span className="truncate font-mono-tabular text-xs text-[var(--text-secondary)]">
                          {item.outputName}
                        </span>
                        {item.isDemoData ? (
                          <span className="text-[11px] text-[var(--text-muted)]">
                            · Sample
                          </span>
                        ) : null}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[var(--text-muted)] tabular-nums">
                        <span>
                          Input:{' '}
                          {item.sourceNames.length > 0
                            ? item.sourceNames.join(', ')
                            : `${item.sourceCount ?? 0} documents`}
                        </span>
                        {typeof item.outputPageCount === 'number' ? (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>
                              {item.outputPageCount}{' '}
                              {item.outputPageCount === 1 ? 'page' : 'pages'}
                            </span>
                          </>
                        ) : null}
                        {typeof item.generatedFileCount === 'number' &&
                        item.generatedFileCount > 1 ? (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{item.generatedFileCount} PDF files</span>
                          </>
                        ) : null}
                        {typeof item.redactedRegionCount === 'number' ? (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>
                              {item.redactedRegionCount}{' '}
                              {item.redactedRegionCount === 1
                                ? 'region redacted'
                                : 'regions redacted'}
                            </span>
                          </>
                        ) : null}
                        {typeof item.rasterizedUsed === 'boolean' ? (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>
                              {item.rasterizedUsed ? 'Rasterized' : 'Native'}
                            </span>
                          </>
                        ) : null}
                        {item.verificationPassed ? (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-[var(--success-fg)]">
                              Verified
                            </span>
                          </>
                        ) : null}
                        {item.compressionPreset ? (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{item.compressionPreset}</span>
                          </>
                        ) : null}
                        {typeof item.originalSizeBytes === 'number' &&
                        typeof item.compressedSizeBytes === 'number' ? (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono-tabular">
                              {formatFileSize(item.originalSizeBytes)} →{' '}
                              {formatFileSize(item.compressedSizeBytes)}
                            </span>
                          </>
                        ) : null}
                        {item.fieldsModified && item.fieldsModified.length > 0 ? (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>
                              Fields: {item.fieldsModified.join(', ')}
                            </span>
                          </>
                        ) : null}
                        {item.removalOptionsSummary &&
                        item.removalOptionsSummary.length > 0 ? (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>
                              Removed: {item.removalOptionsSummary.join(', ')}
                            </span>
                          </>
                        ) : null}
                        {item.securitySummary ? (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{item.securitySummary}</span>
                          </>
                        ) : null}
                        {typeof item.durationMs === 'number' ? (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono-tabular">
                              {(item.durationMs / 1000).toFixed(2)}s
                            </span>
                          </>
                        ) : null}
                        <span aria-hidden="true">·</span>
                        <span>{formatShortDate(item.timestamp)}</span>
                      </div>

                      {item.outputDirectory ? (
                        <p
                          title={item.outputDirectory}
                          className="truncate font-mono-tabular text-[11px] text-[var(--text-muted)]"
                        >
                          Output folder: {item.outputDirectory}
                        </p>
                      ) : item.outputPath ? (
                        <p
                          title={item.outputPath}
                          className="truncate font-mono-tabular text-[11px] text-[var(--text-muted)]"
                        >
                          Saved to: {item.outputPath}
                        </p>
                      ) : null}
                    </div>

                    <div className="flex shrink-0 flex-wrap items-center gap-3 text-xs tabular-nums">
                      <span className="font-mono-tabular text-[var(--text-secondary)]">
                        {item.sizeDeltaLabel}
                      </span>
                      <span className="inline-flex items-center gap-1 font-medium text-[var(--success-fg)]">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>{item.status}</span>
                      </span>

                      <div className="flex items-center gap-1.5 pl-1">
                        {!item.isDemoData && hasMultipleOutputs ? (
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() =>
                              setExpandedOutputsId((prev) =>
                                prev === item.id ? null : item.id
                              )
                            }
                          >
                            {isExpanded
                              ? 'Hide Files'
                              : `Files (${outputPaths.length})`}
                          </Button>
                        ) : !item.isDemoData && openTarget ? (
                          <Button
                            variant="secondary"
                            size="sm"
                            leftIcon={<ExternalLink className="h-3.5 w-3.5" />}
                            onClick={() => void handleOpenPdf(item)}
                          >
                            {item.operation === 'Compress PDF' ||
                            item.operation === 'Edit Metadata' ||
                            item.operation === 'Remove Metadata' ||
                            item.operation === 'Sanitize PDF'
                              ? 'Open Output'
                              : 'Open PDF'}
                          </Button>
                        ) : null}

                        {!item.isDemoData &&
                        item.operation === 'Compress PDF' &&
                        item.sourcePath ? (
                          <>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => void openPathInViewer(item.sourcePath!)}
                            >
                              Open Original
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              leftIcon={<Minimize2 className="h-3.5 w-3.5" />}
                              onClick={() => void handleCompressAgain(item)}
                            >
                              Compress Again
                            </Button>
                          </>
                        ) : null}

                        {!item.isDemoData &&
                        (item.operation === 'Edit Metadata' ||
                          item.operation === 'Remove Metadata' ||
                          item.operation === 'Sanitize PDF') &&
                        item.sourcePath ? (
                          <>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => void openPathInViewer(item.sourcePath!)}
                            >
                              Open Original
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              leftIcon={<FileCode2 className="h-3.5 w-3.5" />}
                              onClick={() => void handleRepeatMetadata(item)}
                            >
                              Repeat Operation
                            </Button>
                          </>
                        ) : null}

                        {!item.isDemoData && folderTarget ? (
                          <Button
                            variant="ghost"
                            size="sm"
                            leftIcon={<FolderSearch className="h-3.5 w-3.5" />}
                            onClick={() => void handleShowInFolder(folderTarget)}
                          >
                            Folder
                          </Button>
                        ) : null}

                        <button
                          type="button"
                          onClick={() => removeHistoryEntry(item.id)}
                          title="Remove history entry"
                          aria-label={`Remove ${item.outputName} from history`}
                          className="flex h-8 w-8 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--danger-fg)]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>

                  {isExpanded && hasMultipleOutputs ? (
                    <div className="mt-3 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2.5">
                      <div className="grid gap-1.5 sm:grid-cols-2">
                        {outputPaths.map((outPath) => {
                          const fileName =
                            outPath.split(/[/\\]/).pop() || outPath;
                          return (
                            <div
                              key={outPath}
                              className="flex items-center justify-between gap-2 rounded-[var(--radius-sm)] bg-[var(--bg-card)] px-2.5 py-1.5 text-xs"
                            >
                              <span
                                title={outPath}
                                className="truncate font-mono-tabular text-[var(--text-secondary)]"
                              >
                                {fileName}
                              </span>
                              <button
                                type="button"
                                onClick={() => void openPathInViewer(outPath)}
                                className="inline-flex shrink-0 items-center gap-1 font-medium text-[var(--accent-primary)] hover:underline"
                              >
                                <ExternalLink className="h-3 w-3" />
                                <span>Open</span>
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};

