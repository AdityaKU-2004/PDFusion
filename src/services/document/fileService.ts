import { invoke } from '@tauri-apps/api/core';
import { open as openNativeDialog } from '@tauri-apps/plugin-dialog';
import { isTauriRuntime } from '@/src/services/tauriBridge';
import type { ImportErrorCode, PdfDocumentRecord } from '@/src/types';

export interface RustPdfValidationResult {
  valid: boolean;
  code: ImportErrorCode | null;
  reason: string | null;
  fileName: string;
  sizeBytes: number;
}

export interface RustPdfFileInfo {
  fileName: string;
  filePath: string;
  sizeBytes: number;
  modifiedTimestampMs: number | null;
}

export type PickPdfResult =
  | { kind: 'paths'; paths: string[] }
  | { kind: 'files'; files: File[] }
  | { kind: 'cancelled' };

export async function pickPdfFiles(multiple = true): Promise<PickPdfResult> {
  if (isTauriRuntime()) {
    const selected = await openNativeDialog({
      multiple,
      directory: false,
      title: multiple ? 'Import PDF Documents' : 'Select PDF Document',
      filters: [{ name: 'PDF Documents', extensions: ['pdf'] }],
    });

    if (!selected) {
      return { kind: 'cancelled' };
    }

    const paths = Array.isArray(selected) ? selected : [selected];
    return paths.length > 0 ? { kind: 'paths', paths } : { kind: 'cancelled' };
  }

  return new Promise<PickPdfResult>((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.pdf,application/pdf';
    input.multiple = multiple;
    input.style.display = 'none';

    let settled = false;
    const finish = (result: PickPdfResult) => {
      if (settled) return;
      settled = true;
      window.removeEventListener('focus', handleWindowFocus);
      input.remove();
      resolve(result);
    };

    const handleWindowFocus = () => {
      // Allow change event to fire first if user selected files
      window.setTimeout(() => {
        if (!settled && (!input.files || input.files.length === 0)) {
          finish({ kind: 'cancelled' });
        }
      }, 300);
    };

    input.addEventListener('change', () => {
      const files = input.files ? Array.from(input.files) : [];
      finish(files.length > 0 ? { kind: 'files', files } : { kind: 'cancelled' });
    });

    input.addEventListener('cancel', () => finish({ kind: 'cancelled' }));
    window.addEventListener('focus', handleWindowFocus, { once: true });

    document.body.appendChild(input);
    input.click();
  });
}

export async function validateTauriPdfFile(
  path: string
): Promise<RustPdfValidationResult> {
  return invoke<RustPdfValidationResult>('validate_pdf_file', { path });
}

export async function getTauriPdfFileInfo(
  path: string
): Promise<RustPdfFileInfo> {
  return invoke<RustPdfFileInfo>('get_pdf_file_info', { path });
}

export async function checkTauriFileExists(path: string): Promise<boolean> {
  if (!isTauriRuntime()) return true;
  try {
    return await invoke<boolean>('check_file_exists', { path });
  } catch {
    return false;
  }
}

export async function fetchRecentDocumentsFromBackend(): Promise<
  PdfDocumentRecord[] | null
> {
  if (!isTauriRuntime()) return null;
  try {
    return await invoke<PdfDocumentRecord[]>('get_recent_documents');
  } catch {
    return null;
  }
}

export async function persistRecentDocumentToBackend(
  record: PdfDocumentRecord
): Promise<void> {
  if (!isTauriRuntime()) return;
  try {
    await invoke('save_recent_document', { document: record });
  } catch {
    // Store fallback in localStorage remains active
  }
}

export async function deleteRecentDocumentFromBackend(
  id: string
): Promise<void> {
  if (!isTauriRuntime()) return;
  try {
    await invoke('remove_recent_document', { id });
  } catch {
    // Ignore non-fatal sync error
  }
}

export function extractFileNameFromPath(filePath: string): string {
  const normalized = filePath.replace(/\\/g, '/');
  const parts = normalized.split('/');
  return parts[parts.length - 1] || filePath;
}
