import type { PdfDocumentRecord } from './document';

/**
 * Page Indexing Convention:
 * All PDF page numbers across PDFusion (PDF.js, Zustand merge store, and Rust lopdf engine)
 * use 1-based indexing (1 ..= totalPages).
 */
export interface MergeSourceDocument {
  documentId: string;
  name: string;
  filePath: string;
  sizeBytes: number;
  pageCount: number;
  thumbnailDataUrl: string | null;
  sourceKind: PdfDocumentRecord['sourceKind'];
  collapsed: boolean;
  /** Optional session password if unlocked during import; never persisted to disk. */
  sessionPassword?: string;
}

export interface MergePageReference {
  id: string;
  sourceDocumentId: string;
  sourceDocumentName: string;
  sourceFilePath: string;
  /** 1-based page index in the source PDF document. */
  originalPageNumber: number;
  /** 1-based position in the final merged output sequence. */
  outputPosition: number;
  selected: boolean;
}

export interface RemovedMergePageSnapshot {
  page: MergePageReference;
  previousIndex: number;
}

export type MergeStage =
  | 'idle'
  | 'preparing'
  | 'loading'
  | 'processing'
  | 'writing'
  | 'validating'
  | 'completed'
  | 'cancelled'
  | 'error';

export interface MergeProgressEvent {
  stage: MergeStage;
  percent: number;
  message: string;
  currentPage?: number;
  totalPages?: number;
}

export interface MergeOutputSettings {
  fileName: string;
  outputDirectory: string;
  outputPath: string;
  overwriteConfirmed: boolean;
  openAfterCompletion: boolean;
}

export interface MergeSourceBatchPayload {
  documentId: string;
  filePath: string;
  pages: number[];
  password?: string;
}

export interface MergePdfsRequest {
  outputPath: string;
  overwrite: boolean;
  sources: MergeSourceBatchPayload[];
}

export interface MergeValidationResult {
  valid: boolean;
  totalInputPages: number;
  errors: Array<{
    documentId: string;
    filePath: string;
    message: string;
  }>;
}

export interface MergeResultSummary {
  outputPath: string;
  outputFileName: string;
  outputSizeBytes: number;
  totalPages: number;
  sourceDocumentCount: number;
  validated: boolean;
  completedAt: string;
  warnings: string[];
}

export interface MergePreviewSourceSummary {
  documentId: string;
  fileName: string;
  sourcePageCount: number;
  selectedPageCount: number;
}

export interface MergePreviewInfo {
  totalOutputPages: number;
  sourceSummaries: MergePreviewSourceSummary[];
  estimatedOutputBytes: number;
}

export interface OutputValidationReport {
  valid: boolean;
  pageCount: number;
  fileSizeBytes: number;
  message: string;
}

