/**
 * Page Indexing Convention:
 * All UI controls, Zustand split stores, and Tauri split IPC payloads use 1-based page numbers
 * (1 ..= totalPages). Conversion to 0-based indices (pageNumber - 1) happens strictly inside Rust
 * when interfacing with zero-based collections.
 */
import type { PdfDocumentRecord } from './document';

export type SplitMode =
  | 'selected'
  | 'ranges'
  | 'every-page'
  | 'interval'
  | 'equal-groups';

export type SplitStage =
  | 'idle'
  | 'reading'
  | 'preparing'
  | 'extracting'
  | 'writing'
  | 'validating'
  | 'completed'
  | 'cancelled'
  | 'error';

export interface SplitSourceDocument {
  documentId: string;
  name: string;
  filePath: string;
  sizeBytes: number;
  pageCount: number;
  thumbnailDataUrl: string | null;
  sourceKind: PdfDocumentRecord['sourceKind'];
  /** In-memory unlock password if encrypted; never persisted to disk. */
  sessionPassword?: string;
}

export interface SplitOutputGroup {
  id: string;
  /** Output filename (without directory, with or without .pdf suffix normalized on export). */
  name: string;
  /** Ordered 1-based source page numbers included in this generated PDF. */
  pages: number[];
  selected: boolean;
}

export interface SplitExportSettings {
  outputDirectory: string;
  filenamePrefix: string;
  customFilename: string;
  exportScope: 'all' | 'selected';
  overwriteConfirmed: boolean;
  openAfterCompletion: boolean;
}

export interface SplitProgressEvent {
  stage: SplitStage;
  percent: number;
  message: string;
  currentOutputName?: string;
  currentDocumentIndex?: number;
  totalDocuments?: number;
}

export interface SplitPageGroupPayload {
  id: string;
  outputFileName: string;
  pages: number[];
}

export interface SplitValidationErrorItem {
  code: string;
  message: string;
}

export interface SplitValidationResult {
  valid: boolean;
  totalOutputFiles: number;
  totalOutputPages: number;
  duplicates: number[];
  errors: SplitValidationErrorItem[];
  resolvedGroups: Array<{
    outputFileName: string;
    pages: number[];
  }>;
}

export interface GeneratedPdfFileSummary {
  filePath: string;
  fileName: string;
  pageCount: number;
  sizeBytes: number;
  sourcePages: number[];
}

export interface SplitResultSummary {
  operationLabel: string;
  outputDirectory: string;
  generatedFiles: GeneratedPdfFileSummary[];
  totalOutputFiles: number;
  totalPagesProcessed: number;
  totalOutputBytes: number;
  validated: boolean;
  completedAt: string;
  warnings: string[];
}

export interface ValidateGeneratedPdfsResult {
  valid: boolean;
  checkedCount: number;
  errors: string[];
}
