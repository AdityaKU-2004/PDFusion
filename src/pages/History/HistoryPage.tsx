import React, { useEffect, useMemo, useState } from 'react';
import { save as saveNativeDialog } from '@tauri-apps/plugin-dialog';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  FileCode2,
  FolderSearch,
  History,
  Minimize2,
  Search,
  ShieldCheck,
  Trash2,
  XCircle,
} from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { Button } from '@/src/components/ui/Button';
import { ConfirmModal } from '@/src/components/ui/ConfirmModal';
import { importTauriPdfPaths } from '@/src/services/document/documentService';
import { revealFileInFolder } from '@/src/services/pdf/mergeService';
import { isTauriRuntime } from '@/src/services/tauriBridge';
import {
  useCompressionStore,
  useDocumentsStore,
  useHistoryStore,
  useMetadataStore,
  useNotificationStore,
  usePreferencesStore,
  useViewerStore,
} from '@/src/stores';
import {
  filterAndSortHistoryEntries,
  legacyItemToPersistedRecord,
  type HistorySortOrder,
} from '@/src/store/historyStore';
import type { PersistedOperationHistoryRecord } from '@/src/types';
import { formatFileSize, formatShortDate } from '@/src/utils/format';

const PAGE_SIZE = 15;

export const HistoryPage: React.FC = () => {
  const navigate = useNavigate();

  const legacyHistory = useDocumentsStore((s) => s.history);
  const documents = useDocumentsStore((s) => s.documents);
  const upsertDocuments = useDocumentsStore((s) => s.upsertDocuments);
  const removeLegacyHistoryEntry = useDocumentsStore((s) => s.removeHistoryEntry);
  const clearLegacyHistory = useDocumentsStore((s) => s.clearHistory);

  const historyEntries = useHistoryStore((s) => s.historyEntries);
  const searchQuery = useHistoryStore((s) => s.searchQuery);
  const filters = useHistoryStore((s) => s.filters);
  const sortOrder = useHistoryStore((s) => s.sortOrder);
  const setSearchQuery = useHistoryStore((s) => s.setSearchQuery);
  const setFilters = useHistoryStore((s) => s.setFilters);
  const setSortOrder = useHistoryStore((s) => s.setSortOrder);
  const syncFromLegacyHistory = useHistoryStore((s) => s.syncFromLegacyHistory);
  const refreshHistory = useHistoryStore((s) => s.refreshHistory);
  const deleteEntry = useHistoryStore((s) => s.deleteEntry);
  const clearAllHistory = useHistoryStore((s) => s.clearAllHistory);
  const exportHistoryReport = useHistoryStore((s) => s.exportHistoryReport);

  const addCompressionFiles = useCompressionStore((s) => s.addFiles);
  const selectMetadataDocument = useMetadataStore((s) => s.selectDocument);
  const setMetadataActiveTab = useMetadataStore((s) => s.setActiveTab);
  const openTab = useViewerStore((s) => s.openTab);
  const notify = useNotificationStore((s) => s.notify);
  const confirmBeforeDeleting = usePreferencesStore(
    (s) => s.confirmBeforeDeleting
  );

  const [expandedOutputsId, setExpandedOutputsId] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [pendingDeleteEntry, setPendingDeleteEntry] =
    useState<PersistedOperationHistoryRecord | null>(null);
  const [confirmClearAllOpen, setConfirmClearAllOpen] = useState(false);

  // Sync legacy in-memory/localStorage entries and query backend persisted DB on mount
  useEffect(() => {
    syncFromLegacyHistory(legacyHistory);
    void refreshHistory();
  }, [legacyHistory, refreshHistory, syncFromLegacyHistory]);

  const legacyById = useMemo(
    () => new Map(legacyHistory.map((h) => [h.id, h])),
    [legacyHistory]
  );

  const mergedEntries = useMemo(() => {
    const byId = new Map<string, PersistedOperationHistoryRecord>();
    for (const row of historyEntries) {
      byId.set(row.id, row);
    }
    for (const legacy of legacyHistory) {
      if (!byId.has(legacy.id)) {
        byId.set(legacy.id, legacyItemToPersistedRecord(legacy));
      }
    }
    return Array.from(byId.values());
  }, [historyEntries, legacyHistory]);

  const operationCategories = useMemo(() => {
    const unique = Array.from(
      new Set(mergedEntries.map((item) => item.operationType))
    );
    return ['all', ...unique];
  }, [mergedEntries]);

  const filteredEntries = useMemo(
    () =>
      filterAndSortHistoryEntries(
        mergedEntries,
        searchQuery,
        filters,
        sortOrder
      ),
    [mergedEntries, searchQuery, filters, sortOrder]
  );

  const totalPages = Math.max(1, Math.ceil(filteredEntries.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);

  const paginatedEntries = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredEntries.slice(start, start + PAGE_SIZE);
  }, [filteredEntries, safePage]);

  const hasOnlySampleEntries = useMemo(
    () =>
      mergedEntries.length > 0 && mergedEntries.every((item) => item.isDemoData),
    [mergedEntries]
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
      notify({
        tone: 'info',
        title: 'Desktop Runtime Required',
        message: 'Opening saved output paths from disk runs in Tauri desktop mode.',
      });
      return;
    }

    const outcome = await importTauriPdfPaths([targetPath], documents);
    if (outcome.imported.length > 0) {
      upsertDocuments(outcome.imported);
      openTab(outcome.imported[0].id);
      navigate('/viewer');
    } else if (outcome.errors.length > 0) {
      notify({
        tone: 'warning',
        title: 'File Not Found',
        message: outcome.errors[0].reason,
      });
    }
  };

  const handleOpenPdf = async (entry: PersistedOperationHistoryRecord) => {
    const target = entry.outputPath ?? entry.outputPaths?.[0];
    if (!target) return;
    await openPathInViewer(target);
  };

  const handleShowInFolder = async (targetPath: string) => {
    try {
      await revealFileInFolder(targetPath);
    } catch (err) {
      notify({
        tone: 'warning',
        title: 'Folder Unavailable',
        message:
          err instanceof Error
            ? err.message
            : 'Unable to reveal location in folder.',
      });
    }
  };

  const handleCompressAgain = async (entry: PersistedOperationHistoryRecord) => {
    const srcPath =
      legacyById.get(entry.id)?.sourcePath ?? entry.sources[0]?.sourcePath;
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
      notify({
        tone: 'warning',
        title: 'Source Unavailable',
        message: outcome.errors[0].reason,
      });
    }
  };

  const handleRepeatMetadata = async (entry: PersistedOperationHistoryRecord) => {
    const targetTab =
      entry.operationType === 'Edit Metadata'
        ? 'edit'
        : entry.operationType === 'Remove Metadata' ||
            entry.operationType === 'Sanitize PDF'
          ? 'remove'
          : 'metadata';

    setMetadataActiveTab(targetTab);

    const srcPath =
      legacyById.get(entry.id)?.sourcePath ?? entry.sources[0]?.sourcePath;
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
      notify({
        tone: 'warning',
        title: 'Source Unavailable',
        message: outcome.errors[0].reason,
      });
    }
  };

  const performDeleteEntry = async (entry: PersistedOperationHistoryRecord) => {
    removeLegacyHistoryEntry(entry.id);
    await deleteEntry(entry.id);
    notify({
      tone: 'info',
      title: 'Entry Removed',
      message: `Removed "${entry.outputFilename}" from history.`,
    });
  };

  const handleRequestDeleteEntry = (entry: PersistedOperationHistoryRecord) => {
    if (confirmBeforeDeleting) {
      setPendingDeleteEntry(entry);
    } else {
      void performDeleteEntry(entry);
    }
  };

  const handleExportReport = async (format: 'csv' | 'json') => {
    const stamp = new Date().toISOString().slice(0, 10);
    let targetPath = `pdfusion_history_${stamp}.${format}`;
    if (isTauriRuntime()) {
      const picked = await saveNativeDialog({
        title: `Export Processing History (${format.toUpperCase()})`,
        defaultPath: targetPath,
        filters: [
          {
            name: format === 'csv' ? 'CSV Spreadsheet' : 'JSON Report',
            extensions: [format],
          },
        ],
      });
      if (!picked) return;
      targetPath = picked;
    }

    try {
      const result = await exportHistoryReport(format, targetPath);
      notify({
        tone: 'success',
        title: 'History Report Exported',
        message: `Exported ${result.entryCount} entries to ${result.outputPath}`,
      });
    } catch (err) {
      notify({
        tone: 'error',
        title: 'History Export Failed',
        message:
          err instanceof Error
            ? err.message
            : 'Unable to export history report.',
      });
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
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
                  · {filteredEntries.length} of {mergedEntries.length}{' '}
                  {mergedEntries.length === 1 ? 'operation' : 'operations'}
                  {hasOnlySampleEntries ? ' · Includes initial sample entries' : ''}
                </span>
              </div>
              <p className="mt-1 text-sm text-[var(--text-secondary)]">
                Audit completed, failed, and cancelled local PDF jobs, output validation status, and saved disk locations.
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-4 sm:pt-6">
          <Button
            variant="secondary"
            size="sm"
            leftIcon={<Download className="h-3.5 w-3.5" />}
            onClick={() => void handleExportReport('csv')}
            className="whitespace-nowrap shrink-0"
          >
            Export CSV
          </Button>
          <Button
            variant="secondary"
            size="sm"
            leftIcon={<Download className="h-3.5 w-3.5" />}
            onClick={() => void handleExportReport('json')}
            className="whitespace-nowrap shrink-0"
          >
            Export JSON
          </Button>
          {mergedEntries.length > 0 ? (
            <Button
              variant="ghost"
              size="sm"
              leftIcon={<Trash2 className="h-3.5 w-3.5 text-[var(--danger-fg)]" />}
              onClick={() => setConfirmClearAllOpen(true)}
              className="whitespace-nowrap shrink-0"
            >
              Clear History
            </Button>
          ) : null}
        </div>
      </div>

      {/* Search, Filters & Sort Controls */}
      <section className="surface-card p-4 space-y-3">
        <div className="grid gap-3 md:grid-cols-12">
          <div className="relative md:col-span-5">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setPage(1);
              }}
              placeholder="Search filenames, paths, or operations..."
              aria-label="Search processing history"
              className="h-9 w-full rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] pl-9 pr-3 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none"
            />
          </div>

          <div className="md:col-span-2">
            <select
              aria-label="Filter by status"
              value={filters.status}
              onChange={(e) => {
                setFilters({
                  status: e.target.value as
                    | 'all'
                    | 'Completed'
                    | 'Failed'
                    | 'Cancelled',
                });
                setPage(1);
              }}
              className="h-9 w-full rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 text-xs text-[var(--text-primary)]"
            >
              <option value="all">All Statuses</option>
              <option value="Completed">Completed</option>
              <option value="Failed">Failed</option>
              <option value="Cancelled">Cancelled</option>
            </select>
          </div>

          <div className="md:col-span-2">
            <input
              type="date"
              aria-label="From date"
              value={filters.dateFrom}
              onChange={(e) => {
                setFilters({ dateFrom: e.target.value });
                setPage(1);
              }}
              className="h-9 w-full rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 text-xs text-[var(--text-primary)]"
            />
          </div>

          <div className="md:col-span-3">
            <select
              aria-label="Sort history entries"
              value={sortOrder}
              onChange={(e) => {
                setSortOrder(e.target.value as HistorySortOrder);
                setPage(1);
              }}
              className="h-9 w-full rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 text-xs text-[var(--text-primary)]"
            >
              <option value="newest">Sort: Newest First</option>
              <option value="oldest">Sort: Oldest First</option>
              <option value="operation">Sort: Operation Name</option>
              <option value="size">Sort: Output Size</option>
            </select>
          </div>
        </div>

        {/* Category Filter Bar */}
        <div className="flex flex-wrap items-center gap-1.5 pt-1">
          {operationCategories.map((op) => (
            <button
              key={op}
              type="button"
              onClick={() => {
                setFilters({ operationType: op });
                setPage(1);
              }}
              className={`shrink-0 whitespace-nowrap rounded-[var(--radius-sm)] px-3 py-1.5 text-xs font-medium transition-colors ${
                filters.operationType === op
                  ? 'bg-[var(--accent-primary)] text-white'
                  : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {op === 'all' ? 'All Operations' : op}
            </button>
          ))}
        </div>
      </section>

      {/* History List */}
      <section className="surface-card overflow-hidden">
        {paginatedEntries.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-medium text-[var(--text-primary)]">
              No operations match this filter
            </p>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              Completed, failed, and cancelled local PDF jobs appear here automatically once recorded.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[var(--border-subtle)]">
            {paginatedEntries.map((entry) => {
              const legacy = legacyById.get(entry.id);
              const outputPaths = entry.outputPaths?.filter(Boolean) ?? [];
              const hasMultipleOutputs = outputPaths.length > 1;
              const isExpanded = expandedOutputsId === entry.id;
              const folderTarget =
                entry.outputDirectory ?? entry.outputPath ?? outputPaths[0];
              const openTarget = entry.outputPath ?? outputPaths[0];
              const sourceNames = entry.sources.map((s) => s.sourceFilename);
              const sourcePath =
                legacy?.sourcePath ?? entry.sources[0]?.sourcePath;
              const sizeLabel =
                legacy?.sizeDeltaLabel ??
                (typeof entry.outputSize === 'number'
                  ? formatFileSize(entry.outputSize)
                  : '');

              return (
                <div key={entry.id} className="px-5 py-4">
                  <div className="flex flex-col justify-between gap-3 lg:flex-row lg:items-center">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span className="text-sm font-semibold text-[var(--text-primary)]">
                          {entry.operationType}
                        </span>
                        <span className="text-xs text-[var(--text-muted)]">·</span>
                        <span className="truncate font-mono-tabular text-xs text-[var(--text-secondary)]">
                          {entry.outputFilename}
                        </span>
                        {entry.isDemoData ? (
                          <span className="text-[11px] text-[var(--text-muted)]">
                            · Sample
                          </span>
                        ) : null}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[var(--text-muted)] tabular-nums">
                        <span>
                          Input:{' '}
                          {sourceNames.length > 0
                            ? sourceNames.join(', ')
                            : 'Local PDF'}
                        </span>
                        {typeof entry.outputPageCount === 'number' ? (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>
                              {entry.outputPageCount}{' '}
                              {entry.outputPageCount === 1 ? 'page' : 'pages'}
                            </span>
                          </>
                        ) : null}
                        {typeof entry.originalSize === 'number' &&
                        typeof entry.outputSize === 'number' ? (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono-tabular">
                              {formatFileSize(entry.originalSize)} →{' '}
                              {formatFileSize(entry.outputSize)}
                            </span>
                          </>
                        ) : null}
                        {entry.validationStatus ? (
                          <>
                            <span aria-hidden="true">·</span>
                            <span
                              className={`inline-flex items-center gap-1 ${
                                entry.validationStatus === 'Verified'
                                  ? 'text-[var(--success-fg)]'
                                  : 'text-[var(--warning-fg)]'
                              }`}
                            >
                              <ShieldCheck className="h-3 w-3" />
                              <span>{entry.validationStatus}</span>
                            </span>
                          </>
                        ) : null}
                        {typeof entry.durationMs === 'number' ? (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono-tabular">
                              {(entry.durationMs / 1000).toFixed(2)}s
                            </span>
                          </>
                        ) : null}
                        <span aria-hidden="true">·</span>
                        <span>{formatShortDate(entry.createdAt)}</span>
                      </div>

                      {entry.errorMessage ? (
                        <p className="text-xs text-[var(--danger-fg)]">
                          {entry.errorMessage}
                        </p>
                      ) : entry.outputDirectory ? (
                        <p
                          title={entry.outputDirectory}
                          className="truncate font-mono-tabular text-[11px] text-[var(--text-muted)]"
                        >
                          Output folder: {entry.outputDirectory}
                        </p>
                      ) : entry.outputPath ? (
                        <p
                          title={entry.outputPath}
                          className="truncate font-mono-tabular text-[11px] text-[var(--text-muted)]"
                        >
                          Saved to: {entry.outputPath}
                        </p>
                      ) : null}
                    </div>

                    <div className="flex shrink-0 flex-wrap items-center gap-3 text-xs tabular-nums">
                      {sizeLabel ? (
                        <span className="font-mono-tabular text-[var(--text-secondary)]">
                          {sizeLabel}
                        </span>
                      ) : null}

                      <span
                        className={`inline-flex items-center gap-1 font-medium ${
                          entry.status === 'Completed'
                            ? 'text-[var(--success-fg)]'
                            : entry.status === 'Failed'
                              ? 'text-[var(--danger-fg)]'
                              : 'text-[var(--text-muted)]'
                        }`}
                      >
                        {entry.status === 'Completed' ? (
                          <CheckCircle2 className="h-3.5 w-3.5" />
                        ) : entry.status === 'Failed' ? (
                          <AlertCircle className="h-3.5 w-3.5" />
                        ) : (
                          <XCircle className="h-3.5 w-3.5" />
                        )}
                        <span>{entry.status}</span>
                      </span>

                      <div className="flex items-center gap-1.5 pl-1">
                        {!entry.isDemoData && hasMultipleOutputs ? (
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() =>
                              setExpandedOutputsId((prev) =>
                                prev === entry.id ? null : entry.id
                              )
                            }
                          >
                            {isExpanded
                              ? 'Hide Files'
                              : `Files (${outputPaths.length})`}
                          </Button>
                        ) : !entry.isDemoData &&
                          entry.status === 'Completed' &&
                          openTarget ? (
                          <Button
                            variant="secondary"
                            size="sm"
                            leftIcon={<ExternalLink className="h-3.5 w-3.5" />}
                            onClick={() => void handleOpenPdf(entry)}
                          >
                            {entry.operationType === 'Compress PDF' ||
                            entry.operationType === 'Edit Metadata' ||
                            entry.operationType === 'Remove Metadata' ||
                            entry.operationType === 'Sanitize PDF'
                              ? 'Open Output'
                              : 'Open PDF'}
                          </Button>
                        ) : null}

                        {!entry.isDemoData &&
                        entry.operationType === 'Compress PDF' &&
                        sourcePath ? (
                          <>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => void openPathInViewer(sourcePath)}
                            >
                              Open Original
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              leftIcon={<Minimize2 className="h-3.5 w-3.5" />}
                              onClick={() => void handleCompressAgain(entry)}
                            >
                              Compress Again
                            </Button>
                          </>
                        ) : null}

                        {!entry.isDemoData &&
                        (entry.operationType === 'Edit Metadata' ||
                          entry.operationType === 'Remove Metadata' ||
                          entry.operationType === 'Sanitize PDF') &&
                        sourcePath ? (
                          <>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => void openPathInViewer(sourcePath)}
                            >
                              Open Original
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              leftIcon={<FileCode2 className="h-3.5 w-3.5" />}
                              onClick={() => void handleRepeatMetadata(entry)}
                            >
                              Repeat Operation
                            </Button>
                          </>
                        ) : null}

                        {!entry.isDemoData &&
                        entry.status === 'Completed' &&
                        folderTarget ? (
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
                          onClick={() => handleRequestDeleteEntry(entry)}
                          title="Remove history entry"
                          aria-label={`Remove ${entry.outputFilename} from history`}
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

      {/* Pagination Bar */}
      {filteredEntries.length > PAGE_SIZE ? (
        <div className="flex items-center justify-between text-xs text-[var(--text-secondary)] tabular-nums">
          <span>
            Showing {(safePage - 1) * PAGE_SIZE + 1}–
            {Math.min(safePage * PAGE_SIZE, filteredEntries.length)} of{' '}
            {filteredEntries.length}
          </span>
          <div className="flex items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              disabled={safePage <= 1}
              leftIcon={<ChevronLeft className="h-3.5 w-3.5" />}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              Prev
            </Button>
            <span className="font-mono-tabular px-2">
              Page {safePage} / {totalPages}
            </span>
            <Button
              variant="secondary"
              size="sm"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            >
              <span className="inline-flex items-center gap-1">
                <span>Next</span>
                <ChevronRight className="h-3.5 w-3.5" />
              </span>
            </Button>
          </div>
        </div>
      ) : null}

      <ConfirmModal
        open={Boolean(pendingDeleteEntry)}
        title="Remove History Entry"
        description={
          pendingDeleteEntry
            ? `Remove "${pendingDeleteEntry.outputFilename}" (${pendingDeleteEntry.operationType}) from your local history? Saved PDF files on disk will not be deleted.`
            : ''
        }
        confirmLabel="Remove Entry"
        onConfirm={() => {
          if (pendingDeleteEntry) {
            void performDeleteEntry(pendingDeleteEntry);
          }
          setPendingDeleteEntry(null);
        }}
        onCancel={() => setPendingDeleteEntry(null)}
      />

      <ConfirmModal
        open={confirmClearAllOpen}
        title="Clear All Processing History"
        description="Delete all recorded local processing history entries from the database? Saved PDF output files on disk will not be deleted."
        confirmLabel="Clear History"
        onConfirm={() => {
          setConfirmClearAllOpen(false);
          clearLegacyHistory();
          void clearAllHistory().then(() => {
            notify({
              tone: 'info',
              title: 'History Cleared',
              message: 'Local processing history entries have been cleared.',
            });
          });
        }}
        onCancel={() => setConfirmClearAllOpen(false)}
      />
    </div>
  );
};
