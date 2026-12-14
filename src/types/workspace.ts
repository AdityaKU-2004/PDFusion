import type { DocumentSourceKind, RotationAngle } from './index';

export type WorkspaceViewMode = 'grid' | 'list';

export type WorkspaceThumbnailSize = 'small' | 'medium' | 'large';

export type WorkspaceOperationType =
  | 'REORDER_PAGES'
  | 'ROTATE_PAGES'
  | 'DELETE_PAGES'
  | 'DUPLICATE_PAGES'
  | 'COPY_PAGES'
  | 'MOVE_PAGES'
  | 'EXTRACT_PAGES'
  | 'RENAME_DOCUMENT'
  | 'REORDER_DOCUMENTS';

export interface WorkspacePageReference {
  /** Unique client instance ID for this page slot inside a workspace document. */
  id: string;
  /** ID of the workspace source document this page came from. */
  sourceDocumentId: string;
  /** Original path or browser label of the source PDF. */
  sourceFilePath: string;
  /** Display name of the source PDF. */
  sourceFileName: string;
  /** 1-based page number inside the original source PDF. */
  sourcePageNumber: number;
  /** Base rotation in degrees from the original PDF page (0 | 90 | 180 | 270). */
  baseRotation: RotationAngle;
  /** User-applied clockwise delta rotation in degrees (0 | 90 | 180 | 270). */
  rotationDelta: RotationAngle;
  /** Unrotated PDF page width in points (1/72 inch), if known. */
  widthPt: number;
  /** Unrotated PDF page height in points (1/72 inch), if known. */
  heightPt: number;
  /** True when created via Duplicate or repeated Copy. */
  isDuplicate: boolean;
  /** True when moved or copied from another workspace document. */
  isCrossDocument: boolean;
}

export interface WorkspaceDocumentEntry {
  id: string;
  name: string;
  /** Optional custom workspace display label (never renames source file on disk). */
  customLabel: string | null;
  filePath: string;
  sizeBytes: number;
  originalPageCount: number;
  sourceKind: DocumentSourceKind;
  pages: WorkspacePageReference[];
  /** Clean snapshot of pages right after open/revert for modified detection & revert. */
  originalSnapshot: WorkspacePageReference[];
  modified: boolean;
  fileMissing: boolean;
  passwordProtected: boolean;
  /** Session-only password kept in memory, never persisted to disk/localStorage. */
  sessionPassword?: string;
  coverThumbnailUrl: string | null;
  lastUpdatedAt: string;
}

export interface WorkspaceOperationRecord {
  id: string;
  type: WorkspaceOperationType;
  timestamp: string;
  summary: string;
  targetDocumentId: string;
  sourceDocumentId?: string;
  affectedCount: number;
}

export interface WorkspaceUndoEntry {
  operation: WorkspaceOperationRecord;
  documentsSnapshot: WorkspaceDocumentEntry[];
  activeDocumentId: string | null;
  selectedPageIds: string[];
}

export type WorkspaceSelectionPreset =
  | 'all'
  | 'none'
  | 'invert'
  | 'odd'
  | 'even';

export type WorkspaceExportMode =
  | 'full-document'
  | 'selected-pages'
  | 'extract-pages'
  | 'multi-group';

export interface WorkspacePageReferenceInput {
  sourcePath: string;
  sourcePageNumber: number;
  rotationDelta: number;
  password?: string;
}

export interface WorkspaceExportGroupInput {
  outputName: string;
  pages: WorkspacePageReferenceInput[];
}

export interface WorkspaceBackendPageInfo {
  pageNumber: number;
  widthPt: number;
  heightPt: number;
  rotation: number;
}

export interface WorkspaceDocumentInfoResponse {
  filePath: string;
  fileName: string;
  sizeBytes: number;
  pageCount: number;
  pages: WorkspaceBackendPageInfo[];
  encrypted: boolean;
}

export interface WorkspaceOperationValidationResult {
  valid: boolean;
  reason?: string;
  warnings: string[];
}

export interface WorkspaceProgressEvent {
  stage: string;
  percent: number;
  message: string;
  currentPage?: number;
  totalPages?: number;
  currentGroup?: number;
  totalGroups?: number;
}

export interface WorkspaceExportResultItem {
  outputPath: string;
  outputFileName: string;
  pageCount: number;
  sizeBytes: number;
  verified: boolean;
}

export interface WorkspaceExportSummary {
  outputPaths: string[];
  outputDirectory: string;
  outputs: WorkspaceExportResultItem[];
  totalPages: number;
  totalSizeBytes: number;
  sourceDocumentCount: number;
  verified: boolean;
  completedAt: string;
  warnings: string[];
}

export interface WorkspaceCompareState {
  open: boolean;
  mode: 'pages' | 'documents';
  leftDocId: string | null;
  leftPageIndex: number;
  rightDocId: string | null;
  rightPageIndex: number;
  syncZoom: boolean;
  syncNavigation: boolean;
}
