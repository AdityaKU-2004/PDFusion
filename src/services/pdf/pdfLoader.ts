import { invoke } from '@tauri-apps/api/core';
import {
  GlobalWorkerOptions,
  InvalidPDFException,
  PDFDataRangeTransport,
  PasswordException,
  PasswordResponses,
  getDocument,
  type OnProgressParameters,
  type PDFDocumentLoadingTask,
  type PDFDocumentProxy,
} from 'pdfjs-dist';
import pdfjsWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { isTauriRuntime } from '@/src/services/tauriBridge';
import type { PdfDocumentRecord } from '@/src/types';

GlobalWorkerOptions.workerSrc = pdfjsWorkerUrl;

const RANGE_CHUNK_SIZE = 65_536; // 64 KB chunks for streaming large PDFs
export const LARGE_PDF_SIZE_BYTES = 50 * 1024 * 1024; // 50 MB
export const LARGE_PDF_PAGE_THRESHOLD = 250;

export interface LargePdfAssessment {
  isLarge: boolean;
  reasons: string[];
  advisory: string | null;
}

export function assessLargePdfWarning(
  sizeBytes: number,
  pageCount: number
): LargePdfAssessment {
  const reasons: string[] = [];
  if (sizeBytes > LARGE_PDF_SIZE_BYTES) {
    reasons.push(
      `file size is ${(sizeBytes / (1024 * 1024)).toFixed(1)} MB (> 50 MB)`
    );
  }
  if (pageCount > LARGE_PDF_PAGE_THRESHOLD) {
    reasons.push(`document has ${pageCount} pages (> 250 pages)`);
  }
  if (reasons.length === 0) {
    return { isLarge: false, reasons: [], advisory: null };
  }
  return {
    isLarge: true,
    reasons,
    advisory: `Large PDF (${reasons.join(' and ')}): thumbnails render lazily on scroll; heavy operations run locally in background workers.`,
  };
}

/**
 * Session-only in-memory storage for browser-imported File handles and active PDF.js proxies.
 * Never persisted to localStorage.
 */
const sessionBrowserFiles = new Map<string, File>();
const activePdfProxies = new Map<string, PDFDocumentProxy>();
const activeLoadingTasks = new Map<string, PDFDocumentLoadingTask>();

export function registerBrowserFile(docId: string, file: File): void {
  sessionBrowserFiles.set(docId, file);
}

export function getBrowserFile(docId: string): File | undefined {
  return sessionBrowserFiles.get(docId);
}

export function unregisterBrowserFile(docId: string): void {
  sessionBrowserFiles.delete(docId);
}

export function getActivePdfProxy(docId: string): PDFDocumentProxy | undefined {
  return activePdfProxies.get(docId);
}

class BrowserFileRangeTransport extends PDFDataRangeTransport {
  private readonly file: File;

  constructor(file: File, initialData: Uint8Array | null) {
    super(file.size, initialData, false, file.name);
    this.file = file;
  }

  override requestDataRange(begin: number, end: number): void {
    const safeEnd = Math.min(end, this.file.size);
    this.file
      .slice(begin, safeEnd)
      .arrayBuffer()
      .then((buffer) => {
        this.onDataRange(begin, new Uint8Array(buffer));
      })
      .catch(() => {
        this.onDataRange(begin, null);
      });
  }
}

class TauriFileRangeTransport extends PDFDataRangeTransport {
  private readonly filePath: string;

  constructor(
    filePath: string,
    fileSize: number,
    initialData: Uint8Array | null,
    fileName: string
  ) {
    super(fileSize, initialData, false, fileName);
    this.filePath = filePath;
  }

  override requestDataRange(begin: number, end: number): void {
    const length = Math.max(0, end - begin);
    invoke<number[]>('read_pdf_range', {
      path: this.filePath,
      begin,
      length,
    })
      .then((bytes) => {
        this.onDataRange(begin, new Uint8Array(bytes));
      })
      .catch(() => {
        this.onDataRange(begin, null);
      });
  }
}

export class PdfPasswordRequiredError extends Error {
  readonly code: 'need-password' | 'incorrect-password';

  constructor(code: 'need-password' | 'incorrect-password', message: string) {
    super(message);
    this.name = 'PdfPasswordRequiredError';
    this.code = code;
  }
}

export class PdfCorruptedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PdfCorruptedError';
  }
}

export interface LoadPdfOptions {
  password?: string;
  onProgress?: (percent: number) => void;
}

export async function loadPdfDocument(
  record: Pick<PdfDocumentRecord, 'id' | 'name' | 'filePath' | 'sizeBytes' | 'sourceKind'>,
  options: LoadPdfOptions = {}
): Promise<PDFDocumentProxy> {
  const existing = activePdfProxies.get(record.id);
  if (existing) {
    return existing;
  }

  // Cancel any stale loading task for the same document ID
  const pendingTask = activeLoadingTasks.get(record.id);
  if (pendingTask) {
    try {
      await pendingTask.destroy();
    } catch {
      // Ignore cleanup errors on stale task
    }
    activeLoadingTasks.delete(record.id);
  }

  let rangeTransport: PDFDataRangeTransport;

  if (record.sourceKind === 'tauri-path' && isTauriRuntime()) {
    const initialLength = Math.min(RANGE_CHUNK_SIZE, record.sizeBytes);
    const initialBytes = await invoke<number[]>('read_pdf_range', {
      path: record.filePath,
      begin: 0,
      length: initialLength,
    });
    rangeTransport = new TauriFileRangeTransport(
      record.filePath,
      record.sizeBytes,
      new Uint8Array(initialBytes),
      record.name
    );
  } else {
    const file = sessionBrowserFiles.get(record.id);
    if (!file) {
      throw new Error(
        'This file handle is no longer available in the current browser session. Please reopen or locate the PDF.'
      );
    }
    const initialLength = Math.min(RANGE_CHUNK_SIZE, file.size);
    const initialBuf = await file.slice(0, initialLength).arrayBuffer();
    rangeTransport = new BrowserFileRangeTransport(
      file,
      new Uint8Array(initialBuf)
    );
  }

  const loadingTask = getDocument({
    range: rangeTransport,
    rangeChunkSize: RANGE_CHUNK_SIZE,
    password: options.password,
    disableAutoFetch: true,
    disableStream: false,
    isOffscreenCanvasSupported: true,
  });

  activeLoadingTasks.set(record.id, loadingTask);

  loadingTask.onProgress = (progress: OnProgressParameters) => {
    if (!options.onProgress) return;
    if (progress.total > 0) {
      const pct = Math.min(100, Math.round((progress.loaded / progress.total) * 100));
      options.onProgress(pct);
    }
  };

  let passwordTriggered: 'need-password' | 'incorrect-password' | null = null;
  loadingTask.onPassword = (
    _updateCallback: (password: string) => void,
    reason: number
  ) => {
    passwordTriggered =
      reason === PasswordResponses.INCORRECT_PASSWORD
        ? 'incorrect-password'
        : 'need-password';
    // Abort current loading task cleanly so UI can show PasswordDialog without storing password
    void loadingTask.destroy();
  };

  try {
    const pdfDoc = await loadingTask.promise;
    activeLoadingTasks.delete(record.id);
    activePdfProxies.set(record.id, pdfDoc);
    return pdfDoc;
  } catch (err) {
    activeLoadingTasks.delete(record.id);

    if (passwordTriggered === 'incorrect-password') {
      throw new PdfPasswordRequiredError(
        'incorrect-password',
        'Incorrect password. Please try again.'
      );
    }
    if (passwordTriggered === 'need-password') {
      throw new PdfPasswordRequiredError(
        'need-password',
        'This PDF document is password-protected.'
      );
    }
    if (err instanceof PasswordException) {
      const code =
        err.code === PasswordResponses.INCORRECT_PASSWORD
          ? 'incorrect-password'
          : 'need-password';
      throw new PdfPasswordRequiredError(
        code,
        code === 'incorrect-password'
          ? 'Incorrect password. Please try again.'
          : 'This PDF document is password-protected.'
      );
    }
    if (err instanceof InvalidPDFException) {
      throw new PdfCorruptedError(
        'The PDF structure is invalid or corrupted and cannot be opened.'
      );
    }

    const message =
      err instanceof Error
        ? err.message
        : 'Unable to open PDF document due to an unexpected error.';
    if (message.toLowerCase().includes('password')) {
      throw new PdfPasswordRequiredError(
        'need-password',
        'This PDF document is password-protected.'
      );
    }
    throw new PdfCorruptedError(message);
  }
}

export async function closePdfDocument(docId: string): Promise<void> {
  const pendingTask = activeLoadingTasks.get(docId);
  if (pendingTask) {
    activeLoadingTasks.delete(docId);
    try {
      await pendingTask.destroy();
    } catch {
      // Ignore cancellation errors
    }
  }

  const proxy = activePdfProxies.get(docId);
  if (proxy) {
    activePdfProxies.delete(docId);
    try {
      await proxy.cleanup();
      await proxy.loadingTask.destroy();
    } catch {
      // Ignore cleanup errors
    }
  }
}
