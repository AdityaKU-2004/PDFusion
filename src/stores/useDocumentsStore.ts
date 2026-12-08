import { create } from 'zustand';
import {
  MOCK_DASHBOARD_STATS,
  MOCK_PROCESSING_HISTORY,
  MOCK_RECENT_DOCUMENTS,
} from '@/src/services/mockDocuments';
import type {
  DashboardStat,
  DocumentSortField,
  PdfDocument,
  ProcessingHistoryItem,
  SortDirection,
} from '@/src/types';

interface DocumentsState {
  documents: PdfDocument[];
  stats: DashboardStat[];
  history: ProcessingHistoryItem[];
  searchQuery: string;
  sortField: DocumentSortField;
  sortDirection: SortDirection;
  setSearchQuery: (query: string) => void;
  setSortField: (field: DocumentSortField) => void;
  setSortDirection: (dir: SortDirection) => void;
  toggleStarDocument: (id: string) => void;
  removeDocument: (id: string) => void;
  clearDocuments: () => void;
  restoreSampleDocuments: () => void;
}

export const useDocumentsStore = create<DocumentsState>((set) => ({
  documents: MOCK_RECENT_DOCUMENTS,
  stats: MOCK_DASHBOARD_STATS,
  history: MOCK_PROCESSING_HISTORY,
  searchQuery: '',
  sortField: 'lastModified',
  sortDirection: 'desc',
  setSearchQuery: (searchQuery) => set({ searchQuery }),
  setSortField: (sortField) => set({ sortField }),
  setSortDirection: (sortDirection) => set({ sortDirection }),
  toggleStarDocument: (id) =>
    set((state) => ({
      documents: state.documents.map((doc) =>
        doc.id === id ? { ...doc, starred: !doc.starred } : doc
      ),
    })),
  removeDocument: (id) =>
    set((state) => ({
      documents: state.documents.filter((doc) => doc.id !== id),
    })),
  clearDocuments: () => set({ documents: [] }),
  restoreSampleDocuments: () => set({ documents: MOCK_RECENT_DOCUMENTS }),
}));
