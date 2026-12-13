import { invoke } from '@tauri-apps/api/core';
import { save as saveNativeDialog } from '@tauri-apps/plugin-dialog';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import {
  getTauriPdfFileInfo,
  validateTauriPdfFile,
} from '@/src/services/document/fileService';
import {
  closePdfDocument,
  getActivePdfProxy,
  loadPdfDocument,
} from '@/src/services/pdf/pdfLoader';
import { isTauriRuntime } from '@/src/services/tauriBridge';
import type {
  AttachmentsInspectionReport,
  EncryptionInspectionReport,
  MetadataEditDraft,
  MetadataExportResult,
  MetadataFieldEntry,
  MetadataOperationKind,
  MetadataProgressEvent,
  MetadataRemovalOptions,
  MetadataRemovalPreview,
  PdfDocumentRecord,
  PdfMetadata,
  PdfMetadataInspection,
  PermissionsInspectionReport,
  SanitizedOutputValidation,
  SecurityInspectionReport,
  SignaturesInspectionReport,
  XmpPropertyEntry,
} from '@/src/types';

export const EMPTY_PDF_METADATA: PdfMetadata = {
  title: null,
  author: null,
  subject: null,
  creator: null,
  producer: null,
  creationDate: null,
  modificationDate: null,
  pdfVersion: null,
};

function cleanMetaString(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export async function extractPdfMetadata(
  pdfDoc: PDFDocumentProxy
): Promise<PdfMetadata> {
  try {
    const data = await pdfDoc.getMetadata();
    const info = (data?.info ?? {}) as Record<string, unknown>;
    return {
      title: cleanMetaString(info.Title),
      author: cleanMetaString(info.Author),
      subject: cleanMetaString(info.Subject),
      creator: cleanMetaString(info.Creator),
      producer: cleanMetaString(info.Producer),
      creationDate: cleanMetaString(info.CreationDate),
      modificationDate: cleanMetaString(info.ModDate),
      pdfVersion: cleanMetaString(info.PDFFormatVersion),
    };
  } catch {
    return { ...EMPTY_PDF_METADATA };
  }
}

export interface MetadataComparisonRow {
  key: string;
  label: string;
  beforeValue: string;
  afterValue: string;
  changed: boolean;
  isCustom: boolean;
}

const STANDARD_EDIT_ROWS: Array<{
  key: string;
  label: string;
  draftKey: keyof Pick<
    MetadataEditDraft,
    | 'title'
    | 'author'
    | 'subject'
    | 'keywords'
    | 'creator'
    | 'producer'
    | 'creationDate'
    | 'modDate'
  >;
}> = [
  { key: 'Title', label: 'Title', draftKey: 'title' },
  { key: 'Author', label: 'Author', draftKey: 'author' },
  { key: 'Subject', label: 'Subject', draftKey: 'subject' },
  { key: 'Keywords', label: 'Keywords', draftKey: 'keywords' },
  { key: 'Creator', label: 'Creator Application', draftKey: 'creator' },
  { key: 'Producer', label: 'PDF Producer', draftKey: 'producer' },
  { key: 'CreationDate', label: 'Creation Date', draftKey: 'creationDate' },
  { key: 'ModDate', label: 'Modification Date', draftKey: 'modDate' },
];

export function buildMetadataComparisonRows(
  inspection: PdfMetadataInspection | null,
  draft: MetadataEditDraft
): MetadataComparisonRow[] {
  const rows: MetadataComparisonRow[] = [];

  for (const item of STANDARD_EDIT_ROWS) {
    const existing =
      inspection?.standardFields.find((f) => f.key === item.key)?.displayValue ??
      '';
    const nextRaw = draft[item.draftKey].trim();
    const afterValue =
      nextRaw === ''
        ? draft.clearEmptyFields
          ? ''
          : existing
        : nextRaw;

    rows.push({
      key: item.key,
      label: item.label,
      beforeValue: existing,
      afterValue,
      changed: existing.trim() !== afterValue.trim(),
      isCustom: false,
    });
  }

  const existingCustomMap = new Map(
    (inspection?.customFields ?? []).map((f) => [f.key, f.displayValue ?? ''])
  );
  const draftCustomMap = new Map(
    draft.customProperties
      .filter((p) => p.key.trim().length > 0)
      .map((p) => [p.key.trim(), p.value.trim()])
  );

  const allCustomKeys = Array.from(
    new Set([...existingCustomMap.keys(), ...draftCustomMap.keys()])
  );

  for (const ck of allCustomKeys) {
    const beforeValue = existingCustomMap.get(ck) ?? '';
    const afterValue = draftCustomMap.get(ck) ?? '';
    rows.push({
      key: ck,
      label: ck,
      beforeValue,
      afterValue,
      changed: beforeValue.trim() !== afterValue.trim(),
      isCustom: true,
    });
  }

  return rows;
}

export function validateMetadataEditDraft(
  draft: MetadataEditDraft
): string | null {
  const fields: Array<[string, string]> = [
    ['Title', draft.title],
    ['Author', draft.author],
    ['Subject', draft.subject],
    ['Keywords', draft.keywords],
    ['Creator Application', draft.creator],
    ['PDF Producer', draft.producer],
    ['Creation Date', draft.creationDate],
    ['Modification Date', draft.modDate],
  ];

  for (const [label, value] of fields) {
    if (value.length > 8192) {
      return `${label} exceeds maximum length (8,192 characters).`;
    }
    if (value.includes('\0')) {
      return `${label} contains an invalid null character.`;
    }
  }

  const reserved = new Set([
    'type',
    'subtype',
    'length',
    'filter',
    'root',
    'parent',
    'kids',
    'encrypt',
    'title',
    'author',
    'subject',
    'keywords',
    'creator',
    'producer',
    'creationdate',
    'moddate',
    'trapped',
  ]);
  const seenKeys = new Set<string>();

  for (const custom of draft.customProperties) {
    const k = custom.key.trim();
    const v = custom.value.trim();
    if (!k && !v) continue;
    if (!k) return 'Custom property key cannot be empty.';
    if (!/^[A-Za-z0-9_.-]+$/.test(k)) {
      return `Custom property key "${k}" may only contain letters, digits, '_', '-', and '.'.`;
    }
    if (reserved.has(k.toLowerCase())) {
      return `"${k}" is a standard or reserved PDF key and cannot be added as a custom property.`;
    }
    if (seenKeys.has(k.toLowerCase())) {
      return `Duplicate custom property key "${k}".`;
    }
    seenKeys.add(k.toLowerCase());
    if (v.length > 8192) {
      return `Custom property "${k}" value exceeds maximum length.`;
    }
  }

  return null;
}

export async function pickMetadataSavePath(
  defaultFileName: string,
  defaultDir?: string,
  operation: MetadataOperationKind = 'sanitize_pdf'
): Promise<string | null> {
  if (!isTauriRuntime()) return null;

  const normalized = defaultFileName.toLowerCase().endsWith('.pdf')
    ? defaultFileName
    : `${defaultFileName}.pdf`;
  const cleanDir =
    defaultDir && !defaultDir.startsWith('~')
      ? defaultDir.replace(/\/+$/, '')
      : '';
  const defaultPath = cleanDir ? `${cleanDir}/${normalized}` : normalized;

  const title =
    operation === 'edit_metadata'
      ? 'Export PDF with Edited Metadata'
      : operation === 'remove_metadata'
        ? 'Export PDF with Metadata Removed'
        : 'Export Sanitized PDF';

  const selected = await saveNativeDialog({
    title,
    defaultPath,
    filters: [{ name: 'PDF Document', extensions: ['pdf'] }],
  });

  if (!selected) return null;
  return selected.toLowerCase().endsWith('.pdf') ? selected : `${selected}.pdf`;
}

export async function inspectPdfMetadataBackend(
  doc: PdfDocumentRecord,
  password?: string
): Promise<PdfMetadataInspection> {
  if (isTauriRuntime() && doc.sourceKind === 'tauri-path') {
    return invoke<PdfMetadataInspection>('get_pdf_metadata', {
      request: {
        sourcePath: doc.filePath,
        password,
      },
    });
  }

  // Fallback passive inspection in browser preview using loaded PDF.js metadata
  const proxy =
    getActivePdfProxy(doc.id) ?? (await loadPdfDocument(doc, { password }));
  const metaResult = await proxy.getMetadata().catch(() => null);
  const info = (metaResult?.info ?? {}) as Record<string, unknown>;
  const xmpRaw =
    (
      metaResult?.metadata as unknown as
        | { getAll?: () => Record<string, unknown> }
        | null
        | undefined
    )?.getAll?.() ?? {};

  const standardKeys: Array<[string, string, boolean]> = [
    ['Title', 'Title', true],
    ['Author', 'Author', true],
    ['Subject', 'Subject', true],
    ['Keywords', 'Keywords', true],
    ['Creator', 'Creator Application', true],
    ['Producer', 'PDF Producer', true],
    ['CreationDate', 'Creation Date', true],
    ['ModDate', 'Modification Date', true],
    ['Trapped', 'Trapped', false],
  ];

  const standardFields: MetadataFieldEntry[] = standardKeys.map(
    ([key, label, editable]) => {
      const val =
        typeof info[key] === 'string' && info[key].trim().length > 0
          ? String(info[key]).trim()
          : null;
      return {
        key,
        label,
        infoValue: val,
        xmpValue: null,
        displayValue: val,
        source: 'Info Dictionary',
        editable,
        removable: true,
        hasConflict: false,
        conflictDetail: null,
        sensitiveHint: ['Author', 'Creator', 'Producer', 'CreationDate', 'ModDate'].includes(key),
      };
    }
  );

  const xmpProperties: XmpPropertyEntry[] = Object.entries(xmpRaw).map(
    ([k, v]) => {
      const [prefix, prop] = k.includes(':') ? k.split(':') : ['xmp', k];
      return {
        namespace: 'urn:xmp:embedded',
        prefix,
        property: prop,
        value: String(v ?? ''),
        source: 'XMP',
        editable: false,
        removable: true,
      };
    }
  );

  return {
    filePath: doc.filePath,
    fileName: doc.name,
    fileSizeBytes: doc.sizeBytes,
    pageCount: proxy.numPages || doc.pageCount,
    pdfVersion: doc.metadata.pdfVersion,
    encrypted: doc.validationStatus === 'password-required',
    unlocked: true,
    hasInfoDictionary: standardFields.some((f) => Boolean(f.infoValue)),
    hasXmpMetadata: xmpProperties.length > 0,
    xmpBytesCount: 0,
    additionalMetadataStreamCount: 0,
    incrementalUpdatesDetected: false,
    documentIdPresent: false,
    standardFields,
    customFields: [],
    xmpProperties,
    conflicts: [],
    warnings: [
      'Deep Rust inspection, metadata editing, and PDF sanitization export require the Tauri desktop runtime.',
    ],
  };
}

export async function getPdfXmpMetadataBackend(
  sourcePath: string,
  password?: string
): Promise<XmpPropertyEntry[]> {
  if (!isTauriRuntime()) return [];
  return invoke<XmpPropertyEntry[]>('get_pdf_xmp_metadata', {
    request: { sourcePath, password },
  });
}

export async function inspectPdfSecurityBackend(
  doc: PdfDocumentRecord,
  password?: string
): Promise<SecurityInspectionReport> {
  if (isTauriRuntime() && doc.sourceKind === 'tauri-path') {
    return invoke<SecurityInspectionReport>('inspect_pdf_security', {
      request: {
        sourcePath: doc.filePath,
        password,
      },
    });
  }

  return {
    filePath: doc.filePath,
    encrypted: doc.validationStatus === 'password-required',
    unlocked: doc.validationStatus !== 'password-required',
    encryption: {
      encrypted: doc.validationStatus === 'password-required',
      requiresPasswordToOpen: doc.validationStatus === 'password-required',
      unlockedInSession: doc.validationStatus !== 'password-required',
      algorithm: 'Desktop Runtime Required',
      version: null,
      revision: null,
      keyLengthBits: null,
      filter: null,
      streamFilter: null,
      stringFilter: null,
      backendCapability:
        'Full encryption dictionary, permission flags, signature, attachment, and action inspection requires the Tauri Rust backend.',
    },
    permissions: {
      restrictionsActive: false,
      pFlagRaw: null,
      printAllowed: null,
      printHighQualityAllowed: null,
      modifyContentsAllowed: null,
      copyContentAllowed: null,
      modifyAnnotationsAllowed: null,
      fillFormsAllowed: null,
      accessibilityExtractAllowed: null,
      assembleDocumentAllowed: null,
      note: 'Run PDFusion desktop app (Tauri) to inspect ISO 32000 permission flags.',
    },
    signatures: {
      hasSignatures: false,
      signatureCount: 0,
      signatures: [],
      cryptographicVerificationPerformed: false,
      warningMessage:
        'Run PDFusion desktop app (Tauri) to inspect digital signature structures.',
    },
    attachments: {
      hasAttachments: false,
      attachmentCount: 0,
      attachments: [],
    },
    hasJavaScript: false,
    javaScriptCount: 0,
    hasOpenAction: false,
    openActionSummary: null,
    hasAdditionalActions: false,
    additionalActionsCount: 0,
    hasExternalLinksOrUri: false,
    externalUriCount: 0,
    hasLaunchActions: false,
    launchActionCount: 0,
    hasHiddenLayersOcg: false,
    ocgLayerCount: 0,
    hasAcroForm: false,
    formFieldCount: 0,
    annotationCount: 0,
    outlineCount: 0,
    pieceInfoCount: 0,
    hasXmpMetadata: false,
    activeContentExecuted: false,
    indicators: [],
    overallNote:
      'Browser preview does not inspect internal PDF encryption/action dictionaries. Use the Tauri desktop app for full security inspection.',
  };
}

export async function inspectPdfEncryptionBackend(
  sourcePath: string,
  password?: string
): Promise<EncryptionInspectionReport> {
  return invoke<EncryptionInspectionReport>('inspect_pdf_encryption', {
    request: { sourcePath, password },
  });
}

export async function inspectPdfPermissionsBackend(
  sourcePath: string,
  password?: string
): Promise<PermissionsInspectionReport> {
  return invoke<PermissionsInspectionReport>('inspect_pdf_permissions', {
    request: { sourcePath, password },
  });
}

export async function inspectPdfSignaturesBackend(
  sourcePath: string,
  password?: string
): Promise<SignaturesInspectionReport> {
  return invoke<SignaturesInspectionReport>('inspect_pdf_signatures', {
    request: { sourcePath, password },
  });
}

export async function inspectPdfAttachmentsBackend(
  sourcePath: string,
  password?: string
): Promise<AttachmentsInspectionReport> {
  return invoke<AttachmentsInspectionReport>('inspect_pdf_attachments', {
    request: { sourcePath, password },
  });
}

export async function getMetadataRemovalPreviewBackend(
  sourcePath: string,
  options: MetadataRemovalOptions,
  password?: string
): Promise<MetadataRemovalPreview> {
  if (!isTauriRuntime()) {
    return {
      totalItemsToRemove: 0,
      items: [],
      preservedSummary: ['All pages and visual page content'],
      warnings: [
        'Removal preview requires the PDFusion Tauri desktop runtime.',
      ],
      requiresSignatureConfirmation: false,
    };
  }
  return invoke<MetadataRemovalPreview>('get_metadata_removal_preview', {
    request: {
      sourcePath,
      password,
      options,
    },
  });
}

export async function verifyMetadataOutputWithPdfJs(
  outputPath: string,
  expectedPages: number
): Promise<{
  pdfJsVerified: boolean;
  pdfJsRenderVerified: boolean;
  error?: string;
}> {
  if (!isTauriRuntime()) {
    return {
      pdfJsVerified: false,
      pdfJsRenderVerified: false,
      error: 'Desktop runtime required for disk PDF.js verification.',
    };
  }

  const probeId = `meta-verify-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  try {
    const check = await validateTauriPdfFile(outputPath);
    if (!check.valid) {
      return {
        pdfJsVerified: false,
        pdfJsRenderVerified: false,
        error: check.reason ?? 'Generated PDF failed header validation.',
      };
    }

    const fileInfo = await getTauriPdfFileInfo(outputPath);
    const proxy = await loadPdfDocument({
      id: probeId,
      name: fileInfo.fileName,
      filePath: fileInfo.filePath,
      sizeBytes: fileInfo.sizeBytes,
      sourceKind: 'tauri-path',
    });

    if (proxy.numPages !== expectedPages) {
      return {
        pdfJsVerified: false,
        pdfJsRenderVerified: false,
        error: `Page count mismatch after export: expected ${expectedPages}, found ${proxy.numPages}.`,
      };
    }

    const page = await proxy.getPage(1);
    const baseVp = page.getViewport({ scale: 1 });
    const vp = page.getViewport({
      scale: Math.min(1, 240 / Math.max(1, baseVp.width)),
    });
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.floor(vp.width));
    canvas.height = Math.max(1, Math.floor(vp.height));
    const ctx = canvas.getContext('2d', { alpha: false });
    if (ctx) {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvas, canvasContext: ctx, viewport: vp }).promise;
    }
    page.cleanup();
    canvas.width = 0;
    canvas.height = 0;

    return {
      pdfJsVerified: true,
      pdfJsRenderVerified: Boolean(ctx),
    };
  } catch (err) {
    return {
      pdfJsVerified: false,
      pdfJsRenderVerified: false,
      error:
        err instanceof Error
          ? err.message
          : 'PDF.js could not open or render the sanitized output PDF.',
    };
  } finally {
    await closePdfDocument(probeId);
  }
}

async function runWithProgress<T extends MetadataExportResult>(
  onProgress: (event: MetadataProgressEvent) => void,
  expectedPages: number,
  worker: () => Promise<T>
): Promise<T> {
  if (!isTauriRuntime()) {
    throw new Error(
      'Modifying, removing metadata, and exporting sanitized PDFs require the PDFusion Tauri desktop runtime.'
    );
  }

  const { listen } = await import('@tauri-apps/api/event');
  const unlisten = await listen<MetadataProgressEvent>(
    'metadata-progress',
    (event) => {
      onProgress(event.payload);
    }
  );

  try {
    const res = await worker();
    if (res.status === 'completed' && res.outputPath) {
      const pdfJsCheck = await verifyMetadataOutputWithPdfJs(
        res.outputPath,
        expectedPages || res.validation?.expectedPages || 1
      );
      if (res.validation) {
        res.validation = {
          ...res.validation,
          pdfJsVerified: pdfJsCheck.pdfJsVerified,
          pdfJsRenderVerified: pdfJsCheck.pdfJsRenderVerified,
          valid:
            res.validation.valid &&
            pdfJsCheck.pdfJsVerified &&
            pdfJsCheck.pdfJsRenderVerified,
          message:
            pdfJsCheck.pdfJsVerified && pdfJsCheck.pdfJsRenderVerified
              ? res.validation.message
              : pdfJsCheck.error ?? res.validation.message,
        };
      }
    }
    return res;
  } finally {
    unlisten();
  }
}

export async function updatePdfMetadataBackend(
  params: {
    sourcePath: string;
    outputPath: string;
    password?: string;
    patch: MetadataEditDraft;
    overwrite: boolean;
    confirmSignedModification: boolean;
    jobId: string;
    documentId: string;
    expectedPages: number;
  },
  onProgress: (event: MetadataProgressEvent) => void
): Promise<MetadataExportResult> {
  return runWithProgress(onProgress, params.expectedPages, () =>
    invoke<MetadataExportResult>('update_pdf_metadata', {
      request: {
        sourcePath: params.sourcePath,
        outputPath: params.outputPath,
        password: params.password,
        patch: params.patch,
        overwrite: params.overwrite,
        confirmSignedModification: params.confirmSignedModification,
        jobId: params.jobId,
        documentId: params.documentId,
      },
    })
  );
}

export async function removePdfMetadataBackend(
  params: {
    sourcePath: string;
    outputPath: string;
    password?: string;
    options: MetadataRemovalOptions;
    overwrite: boolean;
    jobId: string;
    documentId: string;
    expectedPages: number;
  },
  onProgress: (event: MetadataProgressEvent) => void
): Promise<MetadataExportResult> {
  return runWithProgress(onProgress, params.expectedPages, () =>
    invoke<MetadataExportResult>('remove_pdf_metadata', {
      request: {
        sourcePath: params.sourcePath,
        outputPath: params.outputPath,
        password: params.password,
        options: params.options,
        overwrite: params.overwrite,
        jobId: params.jobId,
        documentId: params.documentId,
      },
    })
  );
}

export async function sanitizePdfBackend(
  params: {
    sourcePath: string;
    outputPath: string;
    password?: string;
    patch?: MetadataEditDraft;
    options: MetadataRemovalOptions;
    overwrite: boolean;
    jobId: string;
    documentId: string;
    expectedPages: number;
  },
  onProgress: (event: MetadataProgressEvent) => void
): Promise<MetadataExportResult> {
  return runWithProgress(onProgress, params.expectedPages, () =>
    invoke<MetadataExportResult>('sanitize_pdf', {
      request: {
        sourcePath: params.sourcePath,
        outputPath: params.outputPath,
        password: params.password,
        patch: params.patch ?? null,
        options: params.options,
        overwrite: params.overwrite,
        jobId: params.jobId,
        documentId: params.documentId,
      },
    })
  );
}

export async function validateSanitizedPdfBackend(request: {
  sourcePath: string;
  sanitizedPath: string;
  password?: string;
  expectedClearedKeys: string[];
  expectedPresentFields: Array<{ key: string; value: string }>;
  expectXmpRemoved: boolean;
  expectAttachmentsRemoved: boolean;
}): Promise<SanitizedOutputValidation> {
  return invoke<SanitizedOutputValidation>('validate_sanitized_pdf', {
    request,
  });
}

export async function cancelSanitizationBackend(): Promise<void> {
  if (!isTauriRuntime()) return;
  try {
    await invoke<boolean>('cancel_sanitization');
  } catch {
    // Ignore if worker already completed
  }
}
