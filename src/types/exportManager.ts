import type { StructuredAppError } from './appError';

export type ExportOperationKind =
  | 'merge'
  | 'split'
  | 'extract'
  | 'organize'
  | 'redact'
  | 'compress'
  | 'edit_metadata'
  | 'remove_metadata'
  | 'sanitize'
  | 'flatten'
  | 'workspace_export';

export type ExportJobStatus =
  | 'pending'
  | 'validating'
  | 'processing'
  | 'verifying'
  | 'completed'
  | 'failed'
  | 'cancelled';

export interface ExportOutputOptions {
  preservePageDimensions: boolean;
  preserveRotation: boolean;
  preserveBookmarks: boolean;
  preserveLinks: boolean;
  preserveAnnotations: boolean;
  preserveMetadata: boolean;
  pdfCompatibility: 'preserve' | 'pdf-1.4' | 'pdf-1.5' | 'pdf-1.7';
  overwrite: boolean;
  openAfterExport: boolean;
}

export interface ExportCapabilityDescriptor {
  supportsPageDimensions: boolean;
  supportsRotation: boolean;
  supportsBookmarks: boolean;
  supportsLinks: boolean;
  supportsAnnotations: boolean;
  supportsMetadata: boolean;
  supportsCompatibility: boolean;
  caveat: string;
}

export const DEFAULT_EXPORT_OPTIONS: ExportOutputOptions = {
  preservePageDimensions: true,
  preserveRotation: true,
  preserveBookmarks: true,
  preserveLinks: true,
  preserveAnnotations: true,
  preserveMetadata: true,
  pdfCompatibility: 'preserve',
  overwrite: false,
  openAfterExport: false,
};

export function getExportCapabilityForOperation(
  op: ExportOperationKind
): ExportCapabilityDescriptor {
  switch (op) {
    case 'merge':
      return {
        supportsPageDimensions: true,
        supportsRotation: true,
        supportsBookmarks: false,
        supportsLinks: true,
        supportsAnnotations: true,
        supportsMetadata: false,
        supportsCompatibility: false,
        caveat:
          'Multi-document merges preserve page sizes, rotations, and per-page content; top-level document bookmarks (Outlines) and AcroForms are omitted to avoid cross-document ID collisions.',
      };
    case 'split':
    case 'extract':
    case 'organize':
    case 'workspace_export':
      return {
        supportsPageDimensions: true,
        supportsRotation: true,
        supportsBookmarks: false,
        supportsLinks: true,
        supportsAnnotations: true,
        supportsMetadata: false,
        supportsCompatibility: false,
        caveat:
          'Page extraction and reorganization preserve MediaBox/CropBox dimensions and applied rotations while detaching top-level Outlines that reference removed pages.',
      };
    case 'redact':
      return {
        supportsPageDimensions: true,
        supportsRotation: true,
        supportsBookmarks: false,
        supportsLinks: false,
        supportsAnnotations: false,
        supportsMetadata: false,
        supportsCompatibility: false,
        caveat:
          'Permanent redaction may remove interactive annotations, links, and hidden metadata on affected pages to ensure redacted content cannot be recovered.',
      };
    case 'compress':
      return {
        supportsPageDimensions: true,
        supportsRotation: true,
        supportsBookmarks: true,
        supportsLinks: true,
        supportsAnnotations: true,
        supportsMetadata: true,
        supportsCompatibility: true,
        caveat:
          'Ghostscript compression preserves layout and metadata based on preset quality; vector flattening or image downsampling may alter stream structure.',
      };
    case 'edit_metadata':
    case 'remove_metadata':
    case 'sanitize':
      return {
        supportsPageDimensions: true,
        supportsRotation: true,
        supportsBookmarks: true,
        supportsLinks: true,
        supportsAnnotations: op === 'edit_metadata',
        supportsMetadata: true,
        supportsCompatibility: false,
        caveat:
          op === 'edit_metadata'
            ? 'Metadata editing updates Info/XMP dictionaries without altering page content or dimensions.'
            : 'Sanitization strips hidden document metadata, XMP streams, and optional interactive properties.',
      };
    case 'flatten':
      return {
        supportsPageDimensions: true,
        supportsRotation: true,
        supportsBookmarks: true,
        supportsLinks: true,
        supportsAnnotations: false,
        supportsMetadata: true,
        supportsCompatibility: false,
        caveat:
          'Flattening bakes interactive AcroForm fields, widgets, annotations, and optional layers permanently into static page content.',
      };
  }
}

export function formatExportOperationLabel(op: ExportOperationKind): string {
  switch (op) {
    case 'merge':
      return 'Merge PDF';
    case 'split':
      return 'Split PDF';
    case 'extract':
      return 'Extract Pages';
    case 'organize':
      return 'Organize Pages';
    case 'redact':
      return 'Redact PDF';
    case 'compress':
      return 'Compress PDF';
    case 'edit_metadata':
      return 'Edit Metadata';
    case 'remove_metadata':
      return 'Remove Metadata';
    case 'sanitize':
      return 'Sanitize PDF';
    case 'flatten':
      return 'Flatten PDF';
    case 'workspace_export':
      return 'Workspace Export';
  }
}

export interface ValidationCheckItem {
  name: string;
  passed: boolean;
  detail: string;
}

export interface OutputValidationReportExtended {
  valid: boolean;
  outputPath: string;
  fileSizeBytes: number;
  pageCount: number;
  expectedPageCount: number | null;
  headerValid: boolean;
  structureParseable: boolean;
  readable: boolean;
  dimensionsPreserved: boolean;
  operationVerified: boolean;
  warnings: string[];
  checks: ValidationCheckItem[];
}

export interface ValidatePdfOutputRequest {
  outputPath: string;
  operationType?: string;
  expectedPageCount?: number | null;
  originalSizeBytes?: number | null;
  expectedRotations?: number[];
  removedMetadataKeys?: string[];
  disallowedTextSnippets?: string[];
}

export interface DiagnosticReportResult {
  outputPath: string;
  sizeBytes: number;
  generatedAt: string;
}

export interface ExportJobOutputInfo {
  outputPath?: string;
  outputFileName?: string;
  outputPaths: string[];
  outputDirectory: string;
  totalPages?: number;
  pageCount?: number;
  totalSizeBytes?: number;
  fileSizeBytes?: number;
  originalSizeBytes?: number;
  verified: boolean;
  validationReport?: OutputValidationReportExtended;
  warnings: string[];
}

export interface ExportJobRecord {
  id: string;
  operation: ExportOperationKind;
  operationLabel: string;
  sourceNames: string[];
  sourcePaths: string[];
  outputFileName: string;
  outputDirectory: string;
  outputPath: string;
  format: 'PDF';
  estimatedSizeBytes?: number;
  options: ExportOutputOptions;
  status: ExportJobStatus;
  progressPercent: number;
  indeterminate: boolean;
  stage: string;
  progressMessage: string;
  createdAt: string;
  startedAt: string | null;
  completedAt: string | null;
  error: StructuredAppError | null;
  outputInfo: ExportJobOutputInfo | null;
}

export interface PersistedHistorySource {
  id: string;
  historyId: string;
  sourcePath: string;
  sourceFilename: string;
  sourceSize: number | null;
}

export interface PersistedOperationHistoryRecord {
  id: string;
  operationType: string;
  status: 'Completed' | 'Failed' | 'Cancelled';
  createdAt: string;
  startedAt: string | null;
  completedAt: string | null;
  durationMs: number | null;
  outputPath: string | null;
  outputDirectory: string | null;
  outputFilename: string;
  outputPaths: string[];
  outputSize: number | null;
  originalSize: number | null;
  outputPageCount: number | null;
  validationStatus: string;
  errorMessage: string | null;
  sources: PersistedHistorySource[];
  settingsJson: string | null;
  isDemoData?: boolean;
}

export interface StorageInformation {
  tempDirPath: string;
  tempFileCount: number;
  tempStorageBytes: number;
  historyDbPath: string;
  historyDbBytes: number;
  completedExportsTracked: number;
  thumbnailCacheCount: number;
  thumbnailCacheEstimatedBytes: number;
  availableDiskBytes: number | null;
  exportDirectory: string;
}

export interface TemporaryFileEntry {
  fileName: string;
  filePath: string;
  sizeBytes: number;
  ageSeconds: number;
  operationTag: string;
}

export interface WorkspaceRecoverySnapshot {
  version: number;
  savedAt: string;
  activeDocumentId: string | null;
  viewMode: 'grid' | 'list';
  thumbnailSize: 'small' | 'medium' | 'large';
  pendingExportWarning: string | null;
  documents: Array<{
    id: string;
    name: string;
    customLabel: string | null;
    filePath: string;
    sizeBytes: number;
    originalPageCount: number;
    modified: boolean;
    existsOnDisk: boolean;
    pages: Array<{
      id: string;
      sourceDocumentId: string;
      sourceFilePath: string;
      sourceFileName: string;
      sourcePageNumber: number;
      baseRotation: number;
      rotationDelta: number;
      widthPt: number;
      heightPt: number;
      isDuplicate: boolean;
      isCrossDocument: boolean;
    }>;
  }>;
  selectedPageIds: string[];
}

export type NotificationTone = 'success' | 'warning' | 'error' | 'info';

export interface AppNotification {
  id: string;
  dedupeKey: string;
  tone: NotificationTone;
  title: string;
  message: string;
  createdAt: string;
  read: boolean;
  actionRoute?: string;
}
