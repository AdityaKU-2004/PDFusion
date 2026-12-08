export type DocumentCategory =
  | 'Contract'
  | 'Financial'
  | 'Technical'
  | 'Research'
  | 'Presentation'
  | 'Archive';

export interface PdfDocument {
  id: string;
  name: string;
  fileType: 'PDF';
  sizeBytes: number;
  pageCount: number;
  lastModified: string; // ISO date string
  category: DocumentCategory;
  localPath: string;
  starred?: boolean;
  isMockSample: true;
}

export type DocumentSortField = 'lastModified' | 'name' | 'sizeBytes' | 'pageCount';
export type SortDirection = 'asc' | 'desc';

export interface DashboardStat {
  id: 'total-docs' | 'pdfs-processed' | 'space-saved' | 'recent-activity';
  label: string;
  value: string;
  context: string;
  isDemoData: true;
}

export interface ProcessingHistoryItem {
  id: string;
  operation:
    | 'Merge PDF'
    | 'Split PDF'
    | 'Compress PDF'
    | 'Remove Metadata'
    | 'Organize Pages'
    | 'Flatten PDF';
  sourceNames: string[];
  outputName: string;
  timestamp: string;
  status: 'Completed' | 'Canceled';
  sizeDeltaLabel: string;
  isDemoData: true;
}
