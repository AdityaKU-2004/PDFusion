import type { PdfDocumentRecord } from './document';

export type RotationAngle = 0 | 90 | 180 | 270;

export type OrganizeViewMode = 'grid' | 'list';

export type OrganizeStage =
  | 'idle'
  | 'reading'
  | 'preparing'
  | 'extracting'
  | 'transforming'
  | 'writing'
  | 'validating'
  | 'completed'
  | 'cancelled'
  | 'error';

export interface OrganizeSourceDocument {
  documentId: string;
  name: string;
  filePath: string;
  sizeBytes: number;
  pageCount: number;
  thumbnailDataUrl: string | null;
  sourceKind: PdfDocumentRecord['sourceKind'];
  sessionPassword?: string;
}

export interface OrganizedPageItem {
  id: string;
  /** 1-based page number from the original PDF source. */
  originalPageNumber: number;
  /** Normalized rotation delta applied in workspace (0, 90, 180, or 270 clockwise). */
  rotationDelta: RotationAngle;
  /** Inherent page rotation already stored in the source PDF (0, 90, 180, or 270). */
  baseRotation: RotationAngle;
  selected: boolean;
  isDuplicate: boolean;
}

export interface DeletedPageEntry {
  page: OrganizedPageItem;
  previousIndex: number;
}

export interface OrganizeHistorySnapshot {
  orderedPages: OrganizedPageItem[];
  deletedPages: DeletedPageEntry[];
  selectedPageIds: string[];
  label: string;
}

export interface OrganizeExportSettings {
  fileName: string;
  outputDirectory: string;
  outputPath: string;
  overwriteConfirmed: boolean;
  openAfterCompletion: boolean;
}

export interface OrganizeProgressEvent {
  stage: OrganizeStage;
  percent: number;
  message: string;
  currentPage?: number;
  totalPages?: number;
}

export interface OrganizedPageSpecPayload {
  /** 1-based page index in the source PDF. */
  originalPageNumber: number;
  /** Normalized clockwise rotation delta in degrees (0, 90, 180, 270). */
  rotationDelta: RotationAngle;
}

export interface OrganizePdfRequest {
  sourcePath: string;
  outputPath: string;
  overwrite: boolean;
  password?: string;
  pages: OrganizedPageSpecPayload[];
}

export interface OrganizeResultSummary {
  outputPath: string;
  outputFileName: string;
  outputDirectory: string;
  outputSizeBytes: number;
  totalPages: number;
  rotatedPageCount: number;
  deletedPageCount: number;
  duplicatedPageCount: number;
  validated: boolean;
  completedAt: string;
  warnings: string[];
}
