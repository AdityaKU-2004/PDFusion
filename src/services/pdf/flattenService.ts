import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { save } from '@tauri-apps/plugin-dialog';
import { isTauriRuntime } from '@/src/services/tauriBridge';
import type {
  FlattenInspectionReport,
  FlattenPdfRequest,
  FlattenPdfResult,
  FlattenProgressEvent,
  PdfDocumentRecord,
} from '@/src/types';

export function buildDefaultFlattenOutputName(sourceName: string): string {
  const base = sourceName.replace(/\.pdf$/i, '').trim() || 'Document';
  return `${base}_Flattened.pdf`;
}

export async function pickFlattenSavePath(
  defaultFileName: string,
  defaultDir?: string
): Promise<string | null> {
  if (!isTauriRuntime()) {
    return null;
  }

  const baseDir =
    defaultDir && !defaultDir.startsWith('~') ? defaultDir.replace(/\/+$/, '') : '';
  const defaultPath = baseDir ? `${baseDir}/${defaultFileName}` : defaultFileName;

  const selected = await save({
    title: 'Save Flattened PDF',
    defaultPath,
    filters: [{ name: 'PDF Document', extensions: ['pdf'] }],
  });

  if (!selected) return null;
  return selected.toLowerCase().endsWith('.pdf') ? selected : `${selected}.pdf`;
}

export async function inspectFlattenTargetsBackend(
  record: PdfDocumentRecord,
  password?: string
): Promise<FlattenInspectionReport> {
  if (!isTauriRuntime() || record.sourceKind !== 'tauri-path') {
    return {
      filePath: record.filePath,
      pageCount: record.pageCount || 1,
      formFieldCount: 0,
      annotationCount: 0,
      linkAnnotationCount: 0,
      hasAcroform: false,
      hasXfa: false,
      hasOptionalContentLayers: false,
      hasSignatures: false,
      encrypted: false,
      unlocked: true,
      ghostscriptAvailable: false,
    };
  }

  return invoke<FlattenInspectionReport>('inspect_flatten_targets', {
    path: record.filePath,
    password: password ?? null,
  });
}

export async function flattenPdfBackend(
  request: FlattenPdfRequest,
  onProgress?: (event: FlattenProgressEvent) => void
): Promise<FlattenPdfResult> {
  if (!isTauriRuntime()) {
    throw new Error(
      'Flattening PDF files locally requires the PDFusion Tauri desktop application.'
    );
  }

  const unlisten = await listen<FlattenProgressEvent>('flatten-progress', (ev) => {
    if (!request.jobId || ev.payload.jobId === request.jobId) {
      onProgress?.(ev.payload);
    }
  });

  try {
    return await invoke<FlattenPdfResult>('flatten_pdf', { request });
  } finally {
    unlisten();
  }
}

export async function cancelFlattenBackend(): Promise<boolean> {
  if (!isTauriRuntime()) return false;
  try {
    return await invoke<boolean>('cancel_flatten_operation');
  } catch {
    return false;
  }
}
