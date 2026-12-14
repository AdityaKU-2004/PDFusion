import { create } from 'zustand';
import { invoke } from '@tauri-apps/api/core';
import { isTauriRuntime } from '@/src/services/tauriBridge';
import type {
  PersistedOperationHistoryRecord,
  ProcessingHistoryItem,
  StructuredAppError,
} from '@/src/types';
import { parseStructuredAppError } from '@/src/utils/errorMessages';
import { formatFileSize } from '@/src/utils/format';

export type HistorySortOrder = 'newest' | 'oldest' | 'operation' | 'size';

export interface HistoryFilterState {
  operationType: string;
  status: 'all' | 'Completed' | 'Failed' | 'Cancelled';
  dateFrom: string;
  dateTo: string;
}

export interface HistoryPaginationState {
  page: number;
  pageSize: number;
  totalCount: number;
}

interface HistoryStoreState {
  historyEntries: PersistedOperationHistoryRecord[];
  searchQuery: string;
  filters: HistoryFilterState;
  sortOrder: HistorySortOrder;
  pagination: HistoryPaginationState;
  loading: boolean;
  error: StructuredAppError | null;

  setSearchQuery: (q: string) => void;
  setFilters: (patch: Partial<HistoryFilterState>) => void;
  setSortOrder: (sort: HistorySortOrder) => void;
  setPage: (page: number) => void;
  setPageSize: (size: number) => void;

  syncFromLegacyHistory: (legacy: ProcessingHistoryItem[]) => void;
  recordOperationHistory: (entry: PersistedOperationHistoryRecord) => Promise<void>;
  refreshHistory: () => Promise<void>;
  deleteEntry: (id: string) => Promise<void>;
  clearAllHistory: () => Promise<void>;
  exportHistoryReport: (
    format: 'csv' | 'json',
    outputPath: string
  ) => Promise<{ outputPath: string; entryCount: number }>;
}

export function legacyItemToPersistedRecord(
  item: ProcessingHistoryItem
): PersistedOperationHistoryRecord {
  const outputPaths =
    item.outputPaths && item.outputPaths.length > 0
      ? item.outputPaths
      : item.outputPath
        ? [item.outputPath]
        : [];
  return {
    id: item.id,
    operationType: item.operation,
    status: item.status === 'Canceled' ? 'Cancelled' : 'Completed',
    createdAt: item.timestamp,
    startedAt: item.timestamp,
    completedAt: item.timestamp,
    durationMs: item.durationMs ?? null,
    outputPath: item.outputPath ?? outputPaths[0] ?? null,
    outputDirectory: item.outputDirectory ?? null,
    outputFilename: item.outputName,
    outputPaths,
    outputSize: item.outputSizeBytes ?? item.compressedSizeBytes ?? null,
    originalSize: item.originalSizeBytes ?? null,
    outputPageCount: item.outputPageCount ?? null,
    validationStatus: item.verificationPassed === false ? 'Unverified' : 'Verified',
    errorMessage: null,
    sources: (item.sourceNames ?? []).map((name, idx) => ({
      id: `${item.id}-src-${idx}`,
      historyId: item.id,
      sourcePath: idx === 0 && item.sourcePath ? item.sourcePath : name,
      sourceFilename: name,
      sourceSize: idx === 0 && item.originalSizeBytes ? item.originalSizeBytes : null,
    })),
    settingsJson: JSON.stringify({
      preset: item.compressionPreset ?? undefined,
      fieldsModified: item.fieldsModified ?? undefined,
      removalOptions: item.removalOptionsSummary ?? undefined,
      securitySummary: item.securitySummary ?? undefined,
    }),
    isDemoData: item.isDemoData,
  };
}

export function filterAndSortHistoryEntries(
  entries: PersistedOperationHistoryRecord[],
  searchQuery: string,
  filters: HistoryFilterState,
  sortOrder: HistorySortOrder
): PersistedOperationHistoryRecord[] {
  const q = searchQuery.trim().toLowerCase();
  const fromMs = filters.dateFrom
    ? new Date(`${filters.dateFrom}T00:00:00`).getTime()
    : null;
  const toMs = filters.dateTo
    ? new Date(`${filters.dateTo}T23:59:59.999`).getTime()
    : null;

  const filtered = entries.filter((entry) => {
    if (
      filters.operationType !== 'all' &&
      entry.operationType !== filters.operationType
    ) {
      return false;
    }
    if (filters.status !== 'all' && entry.status !== filters.status) {
      return false;
    }

    const createdMs = new Date(entry.createdAt).getTime();
    if (fromMs !== null && !Number.isNaN(fromMs) && createdMs < fromMs) {
      return false;
    }
    if (toMs !== null && !Number.isNaN(toMs) && createdMs > toMs) {
      return false;
    }

    if (q) {
      const hay = [
        entry.operationType,
        entry.outputFilename,
        entry.outputPath ?? '',
        ...entry.sources.map((s) => s.sourceFilename),
      ]
        .join(' ')
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const sorted = [...filtered];
  sorted.sort((a, b) => {
    switch (sortOrder) {
      case 'oldest':
        return (
          new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
        );
      case 'operation':
        return a.operationType.localeCompare(b.operationType);
      case 'size':
        return (b.outputSize ?? 0) - (a.outputSize ?? 0);
      case 'newest':
      default:
        return (
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
        );
    }
  });
  return sorted;
}

export function buildHistoryCsvContent(
  entries: PersistedOperationHistoryRecord[]
): string {
  const escape = (val: string) => `"${val.replace(/"/g, '""')}"`;
  const headers = [
    'Operation Type',
    'Date',
    'Source Filenames',
    'Output Filename',
    'File Size',
    'Duration (ms)',
    'Status',
    'Validation',
  ];
  const rows = entries.map((e) =>
    [
      escape(e.operationType),
      escape(e.createdAt),
      escape(e.sources.map((s) => s.sourceFilename).join('; ')),
      escape(e.outputFilename),
      escape(typeof e.outputSize === 'number' ? formatFileSize(e.outputSize) : ''),
      escape(e.durationMs !== null ? String(e.durationMs) : ''),
      escape(e.status),
      escape(e.validationStatus),
    ].join(',')
  );
  return [headers.join(','), ...rows].join('\n');
}

export const useHistoryStore = create<HistoryStoreState>((set, get) => ({
  historyEntries: [],
  searchQuery: '',
  filters: {
    operationType: 'all',
    status: 'all',
    dateFrom: '',
    dateTo: '',
  },
  sortOrder: 'newest',
  pagination: {
    page: 1,
    pageSize: 20,
    totalCount: 0,
  },
  loading: false,
  error: null,

  setSearchQuery: (searchQuery) =>
    set((state) => ({
      searchQuery,
      pagination: { ...state.pagination, page: 1 },
    })),

  setFilters: (patch) =>
    set((state) => ({
      filters: { ...state.filters, ...patch },
      pagination: { ...state.pagination, page: 1 },
    })),

  setSortOrder: (sortOrder) =>
    set((state) => ({
      sortOrder,
      pagination: { ...state.pagination, page: 1 },
    })),

  setPage: (page) =>
    set((state) => ({
      pagination: { ...state.pagination, page: Math.max(1, page) },
    })),

  setPageSize: (pageSize) =>
    set((state) => ({
      pagination: { ...state.pagination, pageSize, page: 1 },
    })),

  syncFromLegacyHistory: (legacy) => {
    const converted = legacy.map(legacyItemToPersistedRecord);
    set((state) => {
      const byId = new Map<string, PersistedOperationHistoryRecord>();
      for (const existing of state.historyEntries) {
        byId.set(existing.id, existing);
      }
      for (const item of converted) {
        if (!byId.has(item.id)) {
          byId.set(item.id, item);
        }
      }
      const merged = Array.from(byId.values()).sort(
        (a, b) =>
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      );
      return {
        historyEntries: merged,
        pagination: { ...state.pagination, totalCount: merged.length },
      };
    });
  },

  recordOperationHistory: async (entry) => {
    set((state) => {
      const merged = [
        entry,
        ...state.historyEntries.filter((h) => h.id !== entry.id),
      ];
      return {
        historyEntries: merged,
        pagination: { ...state.pagination, totalCount: merged.length },
      };
    });

    if (isTauriRuntime()) {
      try {
        await invoke('save_operation_history_entry', { entry });
      } catch {
        // Non-blocking fallback: frontend state keeps entry cleanly
      }
    }
  },

  refreshHistory: async () => {
    if (!isTauriRuntime()) return;
    set({ loading: true, error: null });
    try {
      const { searchQuery, filters, sortOrder } = get();
      const result = await invoke<{
        entries: PersistedOperationHistoryRecord[];
        totalCount: number;
      }>('search_operation_history', {
        query: {
          searchQuery,
          operationType:
            filters.operationType === 'all' ? null : filters.operationType,
          status: filters.status === 'all' ? null : filters.status,
          dateFrom: filters.dateFrom || null,
          dateTo: filters.dateTo || null,
          sortOrder,
          limit: 500,
          offset: 0,
        },
      });
      set((state) => {
        // Merge backend persisted rows with any local sample rows if DB was initially empty
        const byId = new Map<string, PersistedOperationHistoryRecord>();
        for (const row of result.entries) {
          byId.set(row.id, row);
        }
        for (const existing of state.historyEntries) {
          if (!byId.has(existing.id)) {
            byId.set(existing.id, existing);
          }
        }
        const merged = Array.from(byId.values());
        return {
          historyEntries: merged,
          loading: false,
          pagination: { ...state.pagination, totalCount: merged.length },
        };
      });
    } catch (err) {
      set({
        loading: false,
        error: parseStructuredAppError(err, 'Failed to load operation history.'),
      });
    }
  },

  deleteEntry: async (id) => {
    set((state) => {
      const next = state.historyEntries.filter((e) => e.id !== id);
      return {
        historyEntries: next,
        pagination: { ...state.pagination, totalCount: next.length },
      };
    });
    if (isTauriRuntime()) {
      try {
        await invoke('delete_history_entry', { id });
      } catch (err) {
        set({
          error: parseStructuredAppError(err, 'Failed to delete history entry.'),
        });
      }
    }
  },

  clearAllHistory: async () => {
    set((state) => ({
      historyEntries: [],
      pagination: { ...state.pagination, totalCount: 0, page: 1 },
    }));
    if (isTauriRuntime()) {
      try {
        await invoke('clear_operation_history');
      } catch (err) {
        set({
          error: parseStructuredAppError(err, 'Failed to clear history database.'),
        });
      }
    }
  },

  exportHistoryReport: async (format, outputPath) => {
    const entries = filterAndSortHistoryEntries(
      get().historyEntries,
      get().searchQuery,
      get().filters,
      get().sortOrder
    );

    if (isTauriRuntime()) {
      return invoke<{ outputPath: string; entryCount: number }>(
        'export_operation_history',
        {
          request: {
            format,
            outputPath,
            entries,
          },
        }
      );
    }

    // Browser download fallback (excludes sensitive content)
    const content =
      format === 'csv'
        ? buildHistoryCsvContent(entries)
        : JSON.stringify(entries, null, 2);
    const blob = new Blob([content], {
      type: format === 'csv' ? 'text/csv;charset=utf-8' : 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download =
      outputPath || `pdfusion_history_${new Date().toISOString().slice(0, 10)}.${format}`;
    anchor.click();
    URL.revokeObjectURL(url);
    return { outputPath: anchor.download, entryCount: entries.length };
  },
}));
