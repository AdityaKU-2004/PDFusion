export type CompressionPresetId =
  | 'lossless'
  | 'low'
  | 'balanced'
  | 'high'
  | 'maximum'
  | 'custom';

export type ImageCompressionAlgorithm =
  | 'auto'
  | 'jpeg'
  | 'flate'
  | 'none';

export type MonoCompressionAlgorithm =
  | 'ccitt4'
  | 'flate'
  | 'runlength'
  | 'none';

export type PdfCompatibilityLevel = '1.4' | '1.5' | '1.6' | '1.7';

export interface CompressionSettings {
  presetId: CompressionPresetId;
  colorDpi: number;
  grayDpi: number;
  monoDpi: number;
  downsampleColor: boolean;
  downsampleGray: boolean;
  downsampleMono: boolean;
  colorCompression: ImageCompressionAlgorithm;
  grayCompression: ImageCompressionAlgorithm;
  monoCompression: MonoCompressionAlgorithm;
  jpegQuality: number;
  enableObjectStreams: boolean;
  compressStreams: boolean;
  detectDuplicateImages: boolean;
  compatibilityLevel: PdfCompatibilityLevel;
  preserveColorProfiles: boolean;
  preserveAnnotations: boolean;
  preserveBookmarksAndLinks: boolean;
  compatibilityMode: boolean;
}

export interface CompressionPresetDefinition {
  id: Exclude<CompressionPresetId, 'custom'>;
  name: string;
  tagline: string;
  description: string;
  warning?: string;
  settings: CompressionSettings;
}

export interface CustomCompressionPreset {
  id: string;
  name: string;
  createdAt: string;
  settings: CompressionSettings;
}

export interface GhostscriptStatus {
  installed: boolean;
  supported: boolean;
  version: string | null;
  executablePath: string | null;
  message: string;
  installInstructions: string;
}

export interface PdfCompressionFeatures {
  hasSignatures: boolean;
  hasForms: boolean;
  hasAnnotations: boolean;
  hasBookmarks: boolean;
  hasLinks: boolean;
  hasLayers: boolean;
  hasAccessibilityTags: boolean;
  hasEmbeddedFonts: boolean;
  isPdfA: boolean;
}

export interface CompressionSourceInfo {
  filePath: string;
  fileName: string;
  sizeBytes: number;
  pageCount: number;
  firstPageWidthPt: number | null;
  firstPageHeightPt: number | null;
  encrypted: boolean;
  pdfVersion: string | null;
  streamBytesTotal: number;
  imageBytesTotal: number;
  features: PdfCompressionFeatures;
  warnings: string[];
  estimatedCompressedMinBytes: number | null;
  estimatedCompressedMaxBytes: number | null;
  estimateBasis: string | null;
}

export type CompressionQueueItemStatus =
  | 'queued'
  | 'ready'
  | 'password-required'
  | 'compressing'
  | 'completed'
  | 'failed'
  | 'cancelled';

export interface CompressionQueueItem {
  id: string;
  documentId: string;
  fileName: string;
  filePath: string;
  sizeBytes: number;
  pageCount: number;
  thumbnailDataUrl: string | null;
  presetId: CompressionPresetId;
  customSettingsOverride?: CompressionSettings | null;
  customOutputName: string;
  status: CompressionQueueItemStatus;
  errorMessage?: string | null;
  encrypted?: boolean;
  sessionPassword?: string;
  info?: CompressionSourceInfo | null;
  sourceKind: 'tauri-path' | 'browser-file';
}

export type CompressionStage =
  | 'validating-source'
  | 'checking-ghostscript'
  | 'preparing-settings'
  | 'running-ghostscript'
  | 'validating-output'
  | 'calculating-size'
  | 'finalizing-output';

export interface CompressionProgressEvent {
  jobId: string;
  documentId: string;
  fileName: string;
  stage: CompressionStage;
  stageLabel: string;
  indeterminate: boolean;
  percent: number | null;
  currentPage: number | null;
  totalPages: number | null;
  completedDocs: number;
  totalDocs: number;
  elapsedMs: number;
}

export interface CompressedOutputValidation {
  valid: boolean;
  fileExists: boolean;
  nonEmpty: boolean;
  validHeader: boolean;
  structurallyReadable: boolean;
  pageCountMatches: boolean;
  dimensionsPreserved: boolean;
  expectedPages: number;
  actualPages: number;
  fileSizeBytes: number;
  pdfJsVerified?: boolean;
  pdfJsRenderVerified?: boolean;
  warnings: string[];
  message: string;
}

export interface CompressionJobResult {
  jobId: string;
  documentId: string;
  originalName: string;
  originalPath: string;
  outputPath: string;
  outputName: string;
  originalSizeBytes: number;
  compressedSizeBytes: number;
  spaceSavedBytes: number;
  compressionPercent: number;
  sizeIncreased: boolean;
  presetId: CompressionPresetId;
  presetLabel: string;
  durationMs: number;
  status: 'completed' | 'failed' | 'cancelled' | 'discarded';
  errorMessage?: string | null;
  validation?: CompressedOutputValidation | null;
  warnings: string[];
  keptLargerOutput?: boolean;
  completedAt: string;
}

export interface CompressPdfRequest {
  jobId: string;
  documentId: string;
  sourcePath: string;
  outputPath: string;
  overwrite: boolean;
  password?: string;
  settings: CompressionSettings;
}

export interface CompressMultiplePdfsRequest {
  jobId: string;
  outputDirectory: string;
  overwrite: boolean;
  items: Array<{
    documentId: string;
    sourcePath: string;
    outputFileName: string;
    password?: string;
    settings: CompressionSettings;
  }>;
}

export interface CompressionBatchSummary {
  jobId: string;
  results: CompressionJobResult[];
  cancelled: boolean;
  totalDurationMs: number;
}

export interface CompressionProgressSnapshot {
  active: boolean;
  currentJobId: string | null;
  currentFileName: string | null;
  stage: CompressionStage | null;
  stageLabel: string | null;
  completedDocs: number;
  totalDocs: number;
  elapsedMs: number;
}
