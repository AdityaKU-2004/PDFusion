export type DocumentValidationStatus =
  | 'valid'
  | 'invalid'
  | 'missing'
  | 'password-required'
  | 'error';

export type DocumentLoadingStatus =
  | 'idle'
  | 'loading'
  | 'ready'
  | 'password-required'
  | 'unavailable'
  | 'error';

export type DocumentSourceKind = 'tauri-path' | 'browser-file';

export interface PdfMetadata {
  title: string | null;
  author: string | null;
  subject: string | null;
  creator: string | null;
  producer: string | null;
  creationDate: string | null;
  modificationDate: string | null;
  pdfVersion: string | null;
}

export interface PdfDocumentRecord {
  id: string;
  name: string;
  fileType: 'PDF';
  filePath: string;
  sizeBytes: number;
  pageCount: number;
  importDate: string;
  lastAccessedDate: string;
  metadata: PdfMetadata;
  loadingStatus: DocumentLoadingStatus;
  validationStatus: DocumentValidationStatus;
  thumbnailDataUrl: string | null;
  sourceKind: DocumentSourceKind;
  starred?: boolean;
}

export type DocumentSortField =
  | 'lastAccessedDate'
  | 'importDate'
  | 'name'
  | 'sizeBytes'
  | 'pageCount';

export type SortDirection = 'asc' | 'desc';

export interface DashboardStat {
  id: 'total-docs' | 'pdfs-imported' | 'total-pages' | 'recent-opened';
  label: string;
  value: string;
  context: string;
}

export interface ProcessingHistoryItem {
  id: string;
  operation:
    | 'Merge PDF'
    | 'Split PDF'
    | 'Compress PDF'
    | 'Edit Metadata'
    | 'Remove Metadata'
    | 'Sanitize PDF'
    | 'Organize Pages'
    | 'Flatten PDF'
    | 'Redaction'
    | 'Workspace Export';
  sourceNames: string[];
  outputName: string;
  outputPath?: string;
  outputDirectory?: string;
  outputPaths?: string[];
  generatedFileCount?: number;
  sourceCount?: number;
  outputPageCount?: number;
  outputSizeBytes?: number;
  redactedRegionCount?: number;
  rasterizedUsed?: boolean;
  verificationPassed?: boolean;
  sourcePath?: string;
  originalSizeBytes?: number;
  compressedSizeBytes?: number;
  spaceSavedBytes?: number;
  compressionPercent?: number;
  compressionPreset?: string;
  fieldsModified?: string[];
  removalOptionsSummary?: string[];
  securitySummary?: string;
  durationMs?: number;
  timestamp: string;
  status: 'Completed' | 'Canceled';
  sizeDeltaLabel: string;
  isDemoData?: boolean;
}
