import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { MOCK_PROCESSING_HISTORY } from '@/src/services/mockDocuments';
import {
  fetchRecentDocumentsFromBackend,
  persistRecentDocumentToBackend,
} from '@/src/services/document/fileService';
import { removeDocumentPersistence } from '@/src/services/document/documentService';
import type {
  DashboardStat,
  DocumentSortField,
  PdfDocumentRecord,
  PdfImportError,
  ProcessingHistoryItem,
  SortDirection,
} from '@/src/types';

interface DocumentsState {
  documents: PdfDocumentRecord[];
  history: ProcessingHistoryItem[];
  importErrors: PdfImportError[];
  isImporting: boolean;
  searchQuery: string;
  sortField: DocumentSortField;
  sortDirection: SortDirection;
  setSearchQuery: (query: string) => void;
  setSortField: (field: DocumentSortField) => void;
  setSortDirection: (dir: SortDirection) => void;
  setIsImporting: (importing: boolean) => void;
  setImportErrors: (errors: PdfImportError[]) => void;
  clearImportErrors: () => void;
  upsertDocuments: (docs: PdfDocumentRecord[]) => void;
  markDocumentUnavailable: (id: string) => void;
  markDocumentOpened: (id: string) => void;
  toggleStarDocument: (id: string) => void;
  removeDocument: (id: string) => void;
  clearDocuments: () => void;
  addHistoryEntry: (entry: ProcessingHistoryItem) => void;
  removeHistoryEntry: (id: string) => void;
  clearHistory: () => void;
  hydrateFromTauriBackend: () => Promise<void>;
}

export function computeDashboardStats(
  documents: PdfDocumentRecord[]
): DashboardStat[] {
  const totalDocs = documents.length;
  const totalPages = documents.reduce((acc, doc) => acc + (doc.pageCount || 0), 0);
  const weekAgoMs = Date.now() - 7 * 24 * 60 * 60 * 1000;
  const recentlyOpenedCount = documents.filter(
    (doc) => new Date(doc.lastAccessedDate).getTime() >= weekAgoMs
  ).length;
  const readyCount = documents.filter(
    (doc) => doc.validationStatus === 'valid'
  ).length;

  return [
    {
      id: 'total-docs',
      label: 'Total Documents',
      value: String(totalDocs),
      context:
        totalDocs === 0
          ? 'Import a PDF to begin'
          : `${readyCount} verified locally`,
    },
    {
      id: 'pdfs-imported',
      label: 'PDFs Imported',
      value: String(totalDocs),
      context: 'Tracked in recent workspace',
    },
    {
      id: 'total-pages',
      label: 'Total Pages',
      value: totalPages.toLocaleString('en-US'),
      context: 'Across imported PDFs',
    },
    {
      id: 'recent-opened',
      label: 'Recently Opened Documents',
      value: String(recentlyOpenedCount),
      context: 'Accessed in last 7 days',
    },
  ];
}

export const useDocumentsStore = create<DocumentsState>()(
  persist(
    (set, get) => ({
      documents: [],
      history: MOCK_PROCESSING_HISTORY,
      importErrors: [],
      isImporting: false,
      searchQuery: '',
      sortField: 'lastAccessedDate',
      sortDirection: 'desc',
      setSearchQuery: (searchQuery) => set({ searchQuery }),
      setSortField: (sortField) => set({ sortField }),
      setSortDirection: (sortDirection) => set({ sortDirection }),
      setIsImporting: (isImporting) => set({ isImporting }),
      setImportErrors: (importErrors) => set({ importErrors }),
      clearImportErrors: () => set({ importErrors: [] }),
      upsertDocuments: (incoming) =>
        set((state) => {
          const map = new Map<string, PdfDocumentRecord>();
          for (const doc of state.documents) {
            map.set(doc.id, doc);
          }
          for (const doc of incoming) {
            map.set(doc.id, doc);
          }
          const merged = Array.from(map.values()).sort(
            (a, b) =>
              new Date(b.lastAccessedDate).getTime() -
              new Date(a.lastAccessedDate).getTime()
          );
          return { documents: merged };
        }),
      markDocumentUnavailable: (id) =>
        set((state) => ({
          documents: state.documents.map((doc) =>
            doc.id === id
              ? {
                  ...doc,
                  loadingStatus: 'unavailable',
                  validationStatus: 'missing',
                }
              : doc
          ),
        })),
      markDocumentOpened: (id) => {
        const nowIso = new Date().toISOString();
        set((state) => ({
          documents: state.documents.map((doc) =>
            doc.id === id
              ? {
                  ...doc,
                  lastAccessedDate: nowIso,
                  loadingStatus: 'ready',
                  validationStatus: 'valid',
                }
              : doc
          ),
        }));
        const updated = get().documents.find((d) => d.id === id);
        if (updated && updated.sourceKind === 'tauri-path') {
          void persistRecentDocumentToBackend(updated);
        }
      },
      toggleStarDocument: (id) => {
        set((state) => ({
          documents: state.documents.map((doc) =>
            doc.id === id ? { ...doc, starred: !doc.starred } : doc
          ),
        }));
        const updated = get().documents.find((d) => d.id === id);
        if (updated && updated.sourceKind === 'tauri-path') {
          void persistRecentDocumentToBackend(updated);
        }
      },
      removeDocument: (id) => {
        set((state) => ({
          documents: state.documents.filter((doc) => doc.id !== id),
        }));
        void removeDocumentPersistence(id);
      },
      clearDocuments: () => {
        const currentIds = get().documents.map((d) => d.id);
        set({ documents: [] });
        for (const id of currentIds) {
          void removeDocumentPersistence(id);
        }
      },
      addHistoryEntry: (entry) => {
        set((state) => ({
          history: [entry, ...state.history.filter((h) => h.id !== entry.id)],
        }));
        void import('@/src/store/historyStore').then(
          ({ legacyItemToPersistedRecord, useHistoryStore }) =>
            useHistoryStore
              .getState()
              .recordOperationHistory(legacyItemToPersistedRecord(entry))
        );
      },
      removeHistoryEntry: (id) => {
        set((state) => ({
          history: state.history.filter((h) => h.id !== id),
        }));
        void import('@/src/store/historyStore').then(({ useHistoryStore }) =>
          useHistoryStore.getState().deleteEntry(id)
        );
      },
      clearHistory: () => {
        set({ history: [] });
      },
      hydrateFromTauriBackend: async () => {
        const backendDocs = await fetchRecentDocumentsFromBackend();
        if (backendDocs && backendDocs.length > 0) {
          get().upsertDocuments(backendDocs);
        }
      },
    }),
    {
      name: 'pdfusion-documents-v2',
      partialize: (state) => ({
        // Persist lightweight document metadata & paths only (no PDF binary data)
        documents: state.documents.map((doc) => ({
          ...doc,
          // Avoid bloating localStorage with thumbnails if many docs exist
          thumbnailDataUrl:
            doc.thumbnailDataUrl && doc.thumbnailDataUrl.length < 40_000
              ? doc.thumbnailDataUrl
              : null,
        })),
        history: state.history,
      }),
    }
  )
);
