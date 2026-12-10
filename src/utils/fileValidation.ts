import type { ImportErrorCode } from '@/src/types';

export interface FileValidationResult {
  valid: boolean;
  code?: ImportErrorCode;
  reason?: string;
}

const PDF_EXTENSION_REGEX = /\.pdf$/i;

export function hasPdfExtension(fileName: string): boolean {
  return PDF_EXTENSION_REGEX.test(fileName.trim());
}

/**
 * Checks whether the provided leading bytes contain the `%PDF-` signature
 * within the first 1024 bytes (matching PDF spec allowance for leading whitespace/BOM).
 */
export function hasValidPdfSignature(bytes: Uint8Array): boolean {
  if (bytes.length < 5) return false;
  const maxOffset = Math.min(bytes.length - 5, 1024);
  for (let i = 0; i <= maxOffset; i++) {
    if (
      bytes[i] === 0x25 && // %
      bytes[i + 1] === 0x50 && // P
      bytes[i + 2] === 0x44 && // D
      bytes[i + 3] === 0x46 && // F
      bytes[i + 4] === 0x2d // -
    ) {
      return true;
    }
  }
  return false;
}

export async function validateBrowserPdfFile(
  file: File
): Promise<FileValidationResult> {
  if (!hasPdfExtension(file.name)) {
    return {
      valid: false,
      code: 'invalid-extension',
      reason: 'Unsupported file type. Only .pdf documents can be imported.',
    };
  }

  if (file.size === 0) {
    return {
      valid: false,
      code: 'empty-file',
      reason: 'This file is empty (0 bytes) and does not contain a valid PDF.',
    };
  }

  if (file.size < 64) {
    return {
      valid: false,
      code: 'corrupted',
      reason: 'This file is too small to be a valid PDF document.',
    };
  }

  try {
    const headerSlice = await file.slice(0, 1024).arrayBuffer();
    const headerBytes = new Uint8Array(headerSlice);
    if (!hasValidPdfSignature(headerBytes)) {
      return {
        valid: false,
        code: 'invalid-header',
        reason: 'Missing %PDF- header signature. The file may be corrupted or misnamed.',
      };
    }
    return { valid: true };
  } catch {
    return {
      valid: false,
      code: 'unreadable',
      reason: 'Could not read the selected file from disk.',
    };
  }
}
