import type { DocumentSourceKind } from './document';

export type MetadataStandardKey =
  | 'Title'
  | 'Author'
  | 'Subject'
  | 'Keywords'
  | 'Creator'
  | 'Producer'
  | 'CreationDate'
  | 'ModDate'
  | 'Trapped';

export type MetadataSourceKind =
  | 'Info Dictionary'
  | 'XMP'
  | 'Info Dictionary + XMP'
  | 'PDF Catalog'
  | 'Custom Info';

export interface MetadataFieldEntry {
  key: string;
  label: string;
  infoValue: string | null;
  xmpValue: string | null;
  displayValue: string | null;
  source: MetadataSourceKind;
  editable: boolean;
  removable: boolean;
  hasConflict: boolean;
  conflictDetail: string | null;
  sensitiveHint: boolean;
}

export interface XmpPropertyEntry {
  namespace: string;
  prefix: string;
  property: string;
  value: string;
  source: 'XMP';
  editable: boolean;
  removable: boolean;
}

export interface MetadataConflict {
  field: string;
  infoValue: string;
  xmpValue: string;
  message: string;
}

export interface PdfMetadataInspection {
  filePath: string;
  fileName: string;
  fileSizeBytes: number;
  pageCount: number;
  pdfVersion: string | null;
  encrypted: boolean;
  unlocked: boolean;
  hasInfoDictionary: boolean;
  hasXmpMetadata: boolean;
  xmpBytesCount: number;
  additionalMetadataStreamCount: number;
  incrementalUpdatesDetected: boolean;
  documentIdPresent: boolean;
  standardFields: MetadataFieldEntry[];
  customFields: MetadataFieldEntry[];
  xmpProperties: XmpPropertyEntry[];
  conflicts: MetadataConflict[];
  warnings: string[];
}

export interface MetadataEditDraft {
  title: string;
  author: string;
  subject: string;
  keywords: string;
  creator: string;
  producer: string;
  creationDate: string;
  modDate: string;
  customProperties: Array<{ key: string; value: string }>;
  clearEmptyFields: boolean;
  syncXmpPacket: boolean;
}

export type MetadataRemovalMode = 'standard' | 'deep' | 'custom';

export interface MetadataRemovalOptions {
  mode: MetadataRemovalMode;
  selectedStandardKeys: string[];
  removeCustomInfoFields: boolean;
  removeXmpMetadata: boolean;
  removeObjectMetadataStreams: boolean;
  removeEmbeddedAttachments: boolean;
  selectedAttachmentIds: string[];
  removeAnnotations: boolean;
  removeFormFields: boolean;
  removeOutlines: boolean;
  removeDocumentIds: boolean;
  removePieceInfo: boolean;
  confirmSignedModification: boolean;
}

export interface MetadataRemovalPreviewItem {
  category: string;
  label: string;
  count: number;
  details: string;
  destructive: boolean;
}

export interface MetadataRemovalPreview {
  totalItemsToRemove: number;
  items: MetadataRemovalPreviewItem[];
  preservedSummary: string[];
  warnings: string[];
  requiresSignatureConfirmation: boolean;
}

export interface EncryptionInspectionReport {
  encrypted: boolean;
  requiresPasswordToOpen: boolean;
  unlockedInSession: boolean;
  algorithm: string;
  version: number | null;
  revision: number | null;
  keyLengthBits: number | null;
  filter: string | null;
  streamFilter: string | null;
  stringFilter: string | null;
  backendCapability: string;
}

export interface PermissionsInspectionReport {
  restrictionsActive: boolean;
  pFlagRaw: number | null;
  printAllowed: boolean | null;
  printHighQualityAllowed: boolean | null;
  modifyContentsAllowed: boolean | null;
  copyContentAllowed: boolean | null;
  modifyAnnotationsAllowed: boolean | null;
  fillFormsAllowed: boolean | null;
  accessibilityExtractAllowed: boolean | null;
  assembleDocumentAllowed: boolean | null;
  note: string;
}

export interface DigitalSignatureInfo {
  fieldName: string;
  pageNumber: number | null;
  subFilter: string | null;
  signerName: string | null;
  reason: string | null;
  location: string | null;
  signingTime: string | null;
  byteRangeCoversFullFile: boolean | null;
}

export interface SignaturesInspectionReport {
  hasSignatures: boolean;
  signatureCount: number;
  signatures: DigitalSignatureInfo[];
  cryptographicVerificationPerformed: boolean;
  warningMessage: string;
}

export interface AttachmentInfo {
  id: string;
  name: string;
  sizeBytes: number | null;
  mimeType: string | null;
  sourceLocation:
    | 'EmbeddedFiles'
    | 'AssociatedFiles'
    | 'FileAttachmentAnnotation';
  pageNumber: number | null;
  description: string | null;
}

export interface AttachmentsInspectionReport {
  hasAttachments: boolean;
  attachmentCount: number;
  attachments: AttachmentInfo[];
}

export interface SecurityIndicatorItem {
  id: string;
  label: string;
  severity: 'info' | 'caution' | 'warning';
  detected: boolean;
  count: number;
  summary: string;
}

export interface SecurityInspectionReport {
  filePath: string;
  encrypted: boolean;
  unlocked: boolean;
  encryption: EncryptionInspectionReport;
  permissions: PermissionsInspectionReport;
  signatures: SignaturesInspectionReport;
  attachments: AttachmentsInspectionReport;
  hasJavaScript: boolean;
  javaScriptCount: number;
  hasOpenAction: boolean;
  openActionSummary: string | null;
  hasAdditionalActions: boolean;
  additionalActionsCount: number;
  hasExternalLinksOrUri: boolean;
  externalUriCount: number;
  hasLaunchActions: boolean;
  launchActionCount: number;
  hasHiddenLayersOcg: boolean;
  ocgLayerCount: number;
  hasAcroForm: boolean;
  formFieldCount: number;
  annotationCount: number;
  outlineCount: number;
  pieceInfoCount: number;
  hasXmpMetadata: boolean;
  activeContentExecuted: boolean;
  indicators: SecurityIndicatorItem[];
  overallNote: string;
}

export type MetadataOperationKind =
  | 'edit_metadata'
  | 'remove_metadata'
  | 'sanitize_pdf';

export type MetadataProgressStage =
  | 'analyzing_metadata'
  | 'inspecting_security'
  | 'updating_properties'
  | 'removing_hidden_data'
  | 'writing_pdf'
  | 'verifying_output';

export interface MetadataProgressEvent {
  jobId: string;
  documentId: string;
  stage: MetadataProgressStage;
  stageIndex: number;
  totalStages: number;
  percent: number;
  message: string;
  cancellable: boolean;
}

export interface SanitizedOutputValidation {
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
  requestedFieldsVerified: boolean;
  removedItemsVerified: boolean;
  remainingMetadataCount: number;
  remainingXmpPresent: boolean;
  remainingAttachmentCount: number;
  pdfJsVerified?: boolean;
  pdfJsRenderVerified?: boolean;
  warnings: string[];
  message: string;
}

export interface MetadataExportResult {
  jobId: string;
  operation: MetadataOperationKind;
  status: 'completed' | 'cancelled' | 'failed';
  sourcePath: string;
  outputPath: string;
  outputName: string;
  originalSizeBytes: number;
  outputSizeBytes: number;
  fieldsModified: string[];
  removedSummary: string[];
  validation: SanitizedOutputValidation | null;
  durationMs: number;
  errorMessage?: string | null;
}

export interface MetadataWorkspaceDocument {
  documentId: string;
  fileName: string;
  filePath: string;
  sizeBytes: number;
  pageCount: number;
  thumbnailDataUrl: string | null;
  sourceKind: DocumentSourceKind;
  encrypted: boolean;
  unlocked: boolean;
  /** Stored strictly in memory; never persisted to disk/localStorage */
  sessionPassword?: string;
}

export type MetadataWorkspaceTab = 'metadata' | 'edit' | 'remove' | 'security';
