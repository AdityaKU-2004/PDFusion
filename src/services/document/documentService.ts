import {
  PdfCorruptedError,
  PdfPasswordRequiredError,
  closePdfDocument,
  getActivePdfProxy,
  getBrowserFile,
  loadPdfDocument,
  registerBrowserFile,
} from '@/src/services/pdf/pdfLoader';
import {
  EMPTY_PDF_METADATA,
  extractPdfMetadata,
} from '@/src/services/pdf/metadataService';
import { generateCoverThumbnailDataUrl } from '@/src/services/pdf/thumbnailService';
import { isTauriRuntime } from '@/src/services/tauriBridge';
import {
  checkTauriFileExists,
  deleteRecentDocumentFromBackend,
  extractFileNameFromPath,
  getTauriPdfFileInfo,
  persistRecentDocumentToBackend,
  validateTauriPdfFile,
} from '@/src/services/document/fileService';
import type { PdfDocumentRecord, PdfImportError } from '@/src/types';
import { validateBrowserPdfFile } from '@/src/utils/fileValidation';

export interface ImportBatchOutcome {
  imported: PdfDocumentRecord[];
  passwordPending: PdfDocumentRecord[];
  errors: PdfImportError[];
}

function createDocumentId(seed: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `doc-${Date.now()}-${Math.random().toString(36).slice(2, 9)}-${seed.length}`;
}

function createImportError(
  fileName: string,
  reason: string,
  code: PdfImportError['code'],
  filePath?: string
): PdfImportError {
  return {
    id: createDocumentId(fileName),
    fileName,
    filePath,
    reason,
    code,
  };
}

export async function importBrowserPdfFiles(
  files: File[],
  existingDocs: PdfDocumentRecord[]
): Promise<ImportBatchOutcome> {
  const imported: PdfDocumentRecord[] = [];
  const passwordPending: PdfDocumentRecord[] = [];
  const errors: PdfImportError[] = [];

  for (const file of files) {
    const validation = await validateBrowserPdfFile(file);
    if (!validation.valid) {
      errors.push(
        createImportError(
          file.name,
          validation.reason ?? 'Invalid PDF file.',
          validation.code ?? 'invalid-header'
        )
      );
      continue;
    }

    const virtualPath = `[Local Browser Session] ${file.name}`;
    const existing = existingDocs.find(
      (doc) =>
        doc.sourceKind === 'browser-file' &&
        doc.name === file.name &&
        doc.sizeBytes === file.size
    );

    const docId = existing?.id ?? createDocumentId(file.name);
    registerBrowserFile(docId, file);

    const nowIso = new Date().toISOString();
    const baseRecord: PdfDocumentRecord = {
      id: docId,
      name: file.name,
      fileType: 'PDF',
      filePath: existing?.filePath ?? virtualPath,
      sizeBytes: file.size,
      pageCount: existing?.pageCount ?? 0,
      importDate: existing?.importDate ?? nowIso,
      lastAccessedDate: nowIso,
      metadata: existing?.metadata ?? { ...EMPTY_PDF_METADATA },
      loadingStatus: 'loading',
      validationStatus: 'valid',
      thumbnailDataUrl: existing?.thumbnailDataUrl ?? null,
      sourceKind: 'browser-file',
      starred: existing?.starred ?? false,
    };

    try {
      const pdfDoc = await loadPdfDocument(baseRecord);
      const [metadata, coverThumb] = await Promise.all([
        extractPdfMetadata(pdfDoc),
        generateCoverThumbnailDataUrl(pdfDoc),
      ]);

      const completedRecord: PdfDocumentRecord = {
        ...baseRecord,
        pageCount: pdfDoc.numPages,
        metadata,
        thumbnailDataUrl: coverThumb,
        loadingStatus: 'ready',
        validationStatus: 'valid',
      };
      imported.push(completedRecord);
    } catch (err) {
      if (err instanceof PdfPasswordRequiredError) {
        passwordPending.push({
          ...baseRecord,
          loadingStatus: 'password-required',
          validationStatus: 'password-required',
        });
      } else if (err instanceof PdfCorruptedError) {
        await closePdfDocument(docId);
        errors.push(createImportError(file.name, err.message, 'corrupted'));
      } else {
        await closePdfDocument(docId);
        errors.push(
          createImportError(
            file.name,
            err instanceof Error ? err.message : 'Unable to parse PDF file.',
            'unreadable'
          )
        );
      }
    }
  }

  return { imported, passwordPending, errors };
}

export async function importTauriPdfPaths(
  paths: string[],
  existingDocs: PdfDocumentRecord[]
): Promise<ImportBatchOutcome> {
  const imported: PdfDocumentRecord[] = [];
  const passwordPending: PdfDocumentRecord[] = [];
  const errors: PdfImportError[] = [];

  for (const filePath of paths) {
    const fallbackName = extractFileNameFromPath(filePath);
    let validation;
    try {
      validation = await validateTauriPdfFile(filePath);
    } catch (err) {
      errors.push(
        createImportError(
          fallbackName,
          err instanceof Error ? err.message : 'Unable to validate file path.',
          'unreadable',
          filePath
        )
      );
      continue;
    }

    if (!validation.valid) {
      errors.push(
        createImportError(
          validation.fileName || fallbackName,
          validation.reason ?? 'Invalid PDF document.',
          validation.code ?? 'invalid-header',
          filePath
        )
      );
      continue;
    }

    let fileInfo;
    try {
      fileInfo = await getTauriPdfFileInfo(filePath);
    } catch (err) {
      errors.push(
        createImportError(
          fallbackName,
          err instanceof Error ? err.message : 'Could not read file information.',
          'unreadable',
          filePath
        )
      );
      continue;
    }

    const existing = existingDocs.find(
      (doc) => doc.sourceKind === 'tauri-path' && doc.filePath === fileInfo.filePath
    );
    const docId = existing?.id ?? createDocumentId(fileInfo.fileName);
    const nowIso = new Date().toISOString();

    const baseRecord: PdfDocumentRecord = {
      id: docId,
      name: fileInfo.fileName,
      fileType: 'PDF',
      filePath: fileInfo.filePath,
      sizeBytes: fileInfo.sizeBytes,
      pageCount: existing?.pageCount ?? 0,
      importDate: existing?.importDate ?? nowIso,
      lastAccessedDate: nowIso,
      metadata: existing?.metadata ?? { ...EMPTY_PDF_METADATA },
      loadingStatus: 'loading',
      validationStatus: 'valid',
      thumbnailDataUrl: existing?.thumbnailDataUrl ?? null,
      sourceKind: 'tauri-path',
      starred: existing?.starred ?? false,
    };

    try {
      const pdfDoc = await loadPdfDocument(baseRecord);
      const [metadata, coverThumb] = await Promise.all([
        extractPdfMetadata(pdfDoc),
        generateCoverThumbnailDataUrl(pdfDoc),
      ]);

      const completedRecord: PdfDocumentRecord = {
        ...baseRecord,
        pageCount: pdfDoc.numPages,
        metadata,
        thumbnailDataUrl: coverThumb,
        loadingStatus: 'ready',
        validationStatus: 'valid',
      };
      await persistRecentDocumentToBackend(completedRecord);
      imported.push(completedRecord);
    } catch (err) {
      if (err instanceof PdfPasswordRequiredError) {
        passwordPending.push({
          ...baseRecord,
          loadingStatus: 'password-required',
          validationStatus: 'password-required',
        });
      } else if (err instanceof PdfCorruptedError) {
        await closePdfDocument(docId);
        errors.push(
          createImportError(fileInfo.fileName, err.message, 'corrupted', fileInfo.filePath)
        );
      } else {
        await closePdfDocument(docId);
        errors.push(
          createImportError(
            fileInfo.fileName,
            err instanceof Error ? err.message : 'Unable to parse PDF file.',
            'unreadable',
            fileInfo.filePath
          )
        );
      }
    }
  }

  return { imported, passwordPending, errors };
}

export async function unlockPasswordProtectedPdf(
  record: PdfDocumentRecord,
  password: string
): Promise<PdfDocumentRecord> {
  const pdfDoc = await loadPdfDocument(record, { password });
  const [metadata, coverThumb] = await Promise.all([
    extractPdfMetadata(pdfDoc),
    generateCoverThumbnailDataUrl(pdfDoc),
  ]);

  const unlockedRecord: PdfDocumentRecord = {
    ...record,
    pageCount: pdfDoc.numPages,
    metadata,
    thumbnailDataUrl: coverThumb,
    lastAccessedDate: new Date().toISOString(),
    loadingStatus: 'ready',
    validationStatus: 'valid',
  };

  if (record.sourceKind === 'tauri-path' && isTauriRuntime()) {
    await persistRecentDocumentToBackend(unlockedRecord);
  }

  return unlockedRecord;
}

export async function verifyDocumentAvailable(
  record: PdfDocumentRecord
): Promise<boolean> {
  if (getActivePdfProxy(record.id)) {
    return true;
  }
  if (record.sourceKind === 'tauri-path' && isTauriRuntime()) {
    return checkTauriFileExists(record.filePath);
  }
  return Boolean(getBrowserFile(record.id));
}

export async function removeDocumentPersistence(id: string): Promise<void> {
  await closePdfDocument(id);
  await deleteRecentDocumentFromBackend(id);
}
