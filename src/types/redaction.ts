import type { DocumentSourceKind } from './document';

export type RedactionToolMode = 'select' | 'rectangle' | 'text' | 'search';

export type RedactionSourceType =
  | 'rectangle'
  | 'text'
  | 'search'
  | 'image'
  | 'region';

export type RedactionRasterPreference =
  | 'auto'
  | 'rasterize-affected'
  | 'native-only';

export type RedactionProgressStage =
  | 'idle'
  | 'loading'
  | 'analyzing'
  | 'processing-text'
  | 'processing-images'
  | 'processing-vectors'
  | 'sanitizing'
  | 'writing'
  | 'verifying'
  | 'completed'
  | 'cancelled'
  | 'error';

export interface RedactionAppearance {
  fillColor: string;
  borderColor: string | null;
  borderWidth: number;
  label: string;
}

export interface RedactionRegion {
  id: string;
  pageNumber: number;
  /** Visual page coordinates in unscaled PDF points (top-left origin after CropBox + Rotate). */
  x: number;
  y: number;
  width: number;
  height: number;
  sourceType: RedactionSourceType;
  /** Matched or selected snippet for user confirmation and verification only; never stored in history. */
  selectedText?: string;
  fillColor: string;
  borderColor: string | null;
  borderWidth: number;
  label: string;
  status: 'pending' | 'applied' | 'verified';
  createdAt: string;
}

export interface RedactionSnapshot {
  regions: RedactionRegion[];
  selectedRegionId: string | null;
  label: string;
}

export interface RedactionSourceDocument {
  documentId: string;
  name: string;
  filePath: string;
  sizeBytes: number;
  pageCount: number;
  thumbnailDataUrl: string | null;
  sourceKind: DocumentSourceKind;
  sessionPassword?: string;
}

export interface RedactionPageBoxInfo {
  pageNumber: number;
  mediaBox: [number, number, number, number];
  cropBox: [number, number, number, number];
  rotation: number;
  visualWidth: number;
  visualHeight: number;
}

export interface RedactionTextPosition {
  pageNumber: number;
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface RedactionSearchMatch {
  id: string;
  pageNumber: number;
  matchedText: string;
  snippet: string;
  x: number;
  y: number;
  width: number;
  height: number;
  /** Secondary line fragments when a multi-word match wraps across lines. */
  boxes: Array<{
    pageNumber: number;
    x: number;
    y: number;
    width: number;
    height: number;
  }>;
}

export interface RedactionPagePlan {
  pageNumber: number;
  regionCount: number;
  requiresRasterization: boolean;
  reasons: string[];
  hasTextTargets: boolean;
  hasImageTargets: boolean;
  hasVectorTargets: boolean;
}

export interface RedactionPrepInfo {
  totalPages: number;
  affectedPages: number[];
  rasterizationPages: number[];
  pagePlans: RedactionPagePlan[];
  warnings: string[];
  canProceedNativeOnly: boolean;
}

export interface RedactionValidationResult {
  valid: boolean;
  regionCount: number;
  affectedPages: number[];
  errors: string[];
  warnings: string[];
}

export interface RedactionPreviewPageInfo {
  pageNumber: number;
  visualWidth: number;
  visualHeight: number;
  rotation: number;
  regionCount: number;
  requiresRasterization: boolean;
  reasons: string[];
}

export interface RedactionPreviewInfo {
  totalPages: number;
  totalRegions: number;
  affectedPages: number[];
  rasterizedPages: number[];
  pages: RedactionPreviewPageInfo[];
  warnings: string[];
}

export interface RedactionVerificationReport {
  passed: boolean;
  textVerified: boolean;
  imageVerified: boolean;
  structureVerified: boolean;
  renderVerified: boolean;
  remainingSensitiveMatches: number;
  orphanedObjectCount: number;
  incrementalUpdatesRemoved: boolean;
  attachmentsRemoved: boolean;
  affectedPagesChecked: number[];
  diagnostics: string[];
}

export interface RedactionResultSummary {
  outputPath: string;
  outputFileName: string;
  outputDirectory: string;
  outputSizeBytes: number;
  processedPageCount: number;
  totalPages: number;
  redactedRegionCount: number;
  rasterizedPages: number[];
  rasterizedUsed: boolean;
  verification: RedactionVerificationReport;
  completedAt: string;
  warnings: string[];
}

export interface RedactionProgressEvent {
  stage: RedactionProgressStage;
  percent: number;
  message: string;
  currentPage?: number;
  totalPages?: number;
}

export interface RedactionExportSettings {
  fileName: string;
  outputDirectory: string;
  outputPath: string;
  overwriteConfirmed: boolean;
  openAfterCompletion: boolean;
  rasterPreference: RedactionRasterPreference;
}

export interface RasterizedPagePayload {
  pageNumber: number;
  pixelWidth: number;
  pixelHeight: number;
  rgbBase64: string;
}
