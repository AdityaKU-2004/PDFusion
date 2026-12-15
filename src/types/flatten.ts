export type FlattenEngineMode = 'native_interactive' | 'ghostscript_print';

export interface FlattenInspectionReport {
  filePath: string;
  pageCount: number;
  formFieldCount: number;
  annotationCount: number;
  linkAnnotationCount: number;
  hasAcroform: boolean;
  hasXfa: boolean;
  hasOptionalContentLayers: boolean;
  hasSignatures: boolean;
  encrypted: boolean;
  unlocked: boolean;
  ghostscriptAvailable: boolean;
}

export interface FlattenPdfRequest {
  sourcePath: string;
  outputPath: string;
  password?: string;
  mode: FlattenEngineMode;
  flattenForms: boolean;
  flattenAnnotations: boolean;
  preserveLinks: boolean;
  flattenLayers: boolean;
  overwrite: boolean;
  confirmSignedModification: boolean;
  jobId?: string;
}

export interface FlattenProgressEvent {
  jobId: string;
  stage: string;
  percent: number;
  message: string;
}

export interface FlattenPdfResult {
  jobId: string;
  status: 'completed' | 'cancelled' | 'failed' | string;
  engineUsed: string;
  sourcePath: string;
  outputPath: string;
  outputName: string;
  pageCount: number;
  originalSizeBytes: number;
  outputSizeBytes: number;
  flattenedAnnotationsCount: number;
  flattenedFieldsCount: number;
  layersFlattened: boolean;
  verified: boolean;
  warnings: string[];
  durationMs: number;
}
