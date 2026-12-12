import { invoke } from '@tauri-apps/api/core';
import {
  open as openNativeDialog,
  save as saveNativeDialog,
} from '@tauri-apps/plugin-dialog';
import { isTauriRuntime } from '@/src/services/tauriBridge';
import {
  closePdfDocument,
  loadPdfDocument,
} from '@/src/services/pdf/pdfLoader';
import { validateTauriPdfFile, getTauriPdfFileInfo } from '@/src/services/document/fileService';
import type {
  CompressMultiplePdfsRequest,
  CompressPdfRequest,
  CompressedOutputValidation,
  CompressionBatchSummary,
  CompressionJobResult,
  CompressionPresetDefinition,
  CompressionProgressEvent,
  CompressionProgressSnapshot,
  CompressionSourceInfo,
  GhostscriptStatus,
} from '@/src/types';
import { COMPRESSION_PRESETS } from '@/src/utils/compressionPresets';

export async function checkGhostscriptBackend(): Promise<GhostscriptStatus> {
  if (!isTauriRuntime()) {
    return {
      installed: false,
      supported: false,
      version: null,
      executablePath: null,
      message:
        'Ghostscript process inspection runs in the PDFusion Linux desktop runtime (Tauri).',
      installInstructions:
        'Launch the desktop app with "npx @tauri-apps/cli dev". Ensure Ghostscript is installed on Ubuntu via:\n\nsudo apt update && sudo apt install -y ghostscript',
    };
  }
  return invoke<GhostscriptStatus>('check_ghostscript');
}

export async function getCompressionPresetsBackend(): Promise<
  CompressionPresetDefinition[]
> {
  if (!isTauriRuntime()) {
    return COMPRESSION_PRESETS;
  }
  return invoke<CompressionPresetDefinition[]>('get_compression_presets');
}

export async function getCompressionInfoBackend(
  sourcePath: string,
  password?: string
): Promise<CompressionSourceInfo> {
  if (!isTauriRuntime()) {
    throw new Error(
      'Native PDF structural inspection is available in the Tauri desktop runtime.'
    );
  }
  return invoke<CompressionSourceInfo>('get_compression_info', {
    request: {
      sourcePath,
      password,
    },
  });
}

export async function pickSingleCompressionSavePath(
  defaultFileName: string,
  defaultDir?: string
): Promise<string | null> {
  if (!isTauriRuntime()) return null;

  const normalized = defaultFileName.toLowerCase().endsWith('.pdf')
    ? defaultFileName
    : `${defaultFileName}.pdf`;
  const cleanDir =
    defaultDir && !defaultDir.startsWith('~') ? defaultDir.replace(/\/+$/, '') : '';
  const defaultPath = cleanDir ? `${cleanDir}/${normalized}` : normalized;

  const selected = await saveNativeDialog({
    title: 'Save Compressed PDF',
    defaultPath,
    filters: [{ name: 'PDF Document', extensions: ['pdf'] }],
  });

  if (!selected) return null;
  return selected.toLowerCase().endsWith('.pdf') ? selected : `${selected}.pdf`;
}

export async function pickBatchCompressionDirectory(
  defaultDir?: string
): Promise<string | null> {
  if (!isTauriRuntime()) return null;

  const selected = await openNativeDialog({
    directory: true,
    multiple: false,
    title: 'Select Output Folder for Compressed PDFs',
    defaultPath:
      defaultDir && !defaultDir.startsWith('~') ? defaultDir : undefined,
  });

  if (!selected || Array.isArray(selected)) return null;
  return selected;
}

/**
 * Verifies generated compressed PDF via PDF.js:
 * confirms PDF.js opens the file cleanly, page count matches original,
 * and first page renders to an offscreen canvas without error.
 */
export async function verifyCompressedPdfWithPdfJs(
  outputPath: string,
  expectedPages: number
): Promise<{
  pdfJsVerified: boolean;
  pdfJsRenderVerified: boolean;
  actualPages: number;
  error?: string;
}> {
  if (!isTauriRuntime()) {
    return {
      pdfJsVerified: false,
      pdfJsRenderVerified: false,
      actualPages: 0,
      error: 'Desktop runtime required for disk verification.',
    };
  }

  const probeDocId = `cmp-verify-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  try {
    const fileCheck = await validateTauriPdfFile(outputPath);
    if (!fileCheck.valid) {
      return {
        pdfJsVerified: false,
        pdfJsRenderVerified: false,
        actualPages: 0,
        error: fileCheck.reason ?? 'Generated PDF failed header check.',
      };
    }

    const fileInfo = await getTauriPdfFileInfo(outputPath);
    const proxy = await loadPdfDocument({
      id: probeDocId,
      name: fileInfo.fileName,
      filePath: fileInfo.filePath,
      sizeBytes: fileInfo.sizeBytes,
      sourceKind: 'tauri-path',
    });

    const actualPages = proxy.numPages;
    if (actualPages !== expectedPages) {
      return {
        pdfJsVerified: false,
        pdfJsRenderVerified: false,
        actualPages,
        error: `PDF.js page count mismatch: expected ${expectedPages}, found ${actualPages}.`,
      };
    }

    // Verify rendering page 1 succeeds cleanly
    const page = await proxy.getPage(1);
    const baseVp = page.getViewport({ scale: 1 });
    const scale = Math.min(1, 240 / Math.max(1, baseVp.width));
    const vp = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.floor(vp.width));
    canvas.height = Math.max(1, Math.floor(vp.height));
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) {
      page.cleanup();
      return {
        pdfJsVerified: true,
        pdfJsRenderVerified: false,
        actualPages,
        error: 'Canvas context unavailable for PDF.js render verification.',
      };
    }
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvas, canvasContext: ctx, viewport: vp }).promise;
    page.cleanup();
    canvas.width = 0;
    canvas.height = 0;

    return {
      pdfJsVerified: true,
      pdfJsRenderVerified: true,
      actualPages,
    };
  } catch (err) {
    return {
      pdfJsVerified: false,
      pdfJsRenderVerified: false,
      actualPages: 0,
      error:
        err instanceof Error
          ? err.message
          : 'PDF.js failed to read or render compressed output.',
    };
  } finally {
    await closePdfDocument(probeDocId);
  }
}

export async function validateCompressedPdfBackend(
  sourcePath: string,
  compressedPath: string,
  sourcePassword?: string
): Promise<CompressedOutputValidation> {
  if (!isTauriRuntime()) {
    throw new Error('Output PDF validation requires the Tauri desktop runtime.');
  }

  const rustValidation = await invoke<CompressedOutputValidation>(
    'validate_compressed_pdf',
    {
      request: {
        sourcePath,
        compressedPath,
        sourcePassword,
      },
    }
  );

  if (!rustValidation.valid) {
    return rustValidation;
  }

  const pdfJsCheck = await verifyCompressedPdfWithPdfJs(
    compressedPath,
    rustValidation.expectedPages
  );

  const valid =
    rustValidation.valid &&
    pdfJsCheck.pdfJsVerified &&
    pdfJsCheck.pdfJsRenderVerified;

  return {
    ...rustValidation,
    valid,
    pdfJsVerified: pdfJsCheck.pdfJsVerified,
    pdfJsRenderVerified: pdfJsCheck.pdfJsRenderVerified,
    message: valid
      ? rustValidation.message
      : pdfJsCheck.error ?? 'PDF.js post-compression verification failed.',
  };
}

export async function compressPdfBackend(
  request: CompressPdfRequest,
  expectedPages: number,
  onProgress: (event: CompressionProgressEvent) => void
): Promise<CompressionJobResult> {
  if (!isTauriRuntime()) {
    throw new Error(
      'Native PDF compression with Ghostscript requires the Tauri desktop runtime (run "npx @tauri-apps/cli dev").'
    );
  }

  const { listen } = await import('@tauri-apps/api/event');
  const unlisten = await listen<CompressionProgressEvent>(
    'compression-progress',
    (event) => {
      onProgress(event.payload);
    }
  );

  try {
    const result = await invoke<CompressionJobResult>('compress_pdf', {
      request,
    });

    if (result.status === 'completed' && result.outputPath) {
      const pdfJsCheck = await verifyCompressedPdfWithPdfJs(
        result.outputPath,
        expectedPages || result.validation?.expectedPages || 1
      );

      if (!pdfJsCheck.pdfJsVerified || !pdfJsCheck.pdfJsRenderVerified) {
        // Invalid output: discard bad output file and fail cleanly
        try {
          await discardCompressedOutputBackend(
            result.originalPath,
            result.outputPath
          );
        } catch {
          // Ignore cleanup errors
        }
        throw new Error(
          pdfJsCheck.error ??
            'Generated output failed PDF.js readability/render verification.'
        );
      }

      if (result.validation) {
        result.validation = {
          ...result.validation,
          pdfJsVerified: pdfJsCheck.pdfJsVerified,
          pdfJsRenderVerified: pdfJsCheck.pdfJsRenderVerified,
        };
      }
    }

    return result;
  } finally {
    unlisten();
  }
}

export async function compressMultiplePdfsBackend(
  request: CompressMultiplePdfsRequest,
  expectedPagesByDocId: Record<string, number>,
  onProgress: (event: CompressionProgressEvent) => void
): Promise<CompressionBatchSummary> {
  if (!isTauriRuntime()) {
    throw new Error(
      'Native batch PDF compression with Ghostscript requires the Tauri desktop runtime (run "npx @tauri-apps/cli dev").'
    );
  }

  const { listen } = await import('@tauri-apps/api/event');
  const unlisten = await listen<CompressionProgressEvent>(
    'compression-progress',
    (event) => {
      onProgress(event.payload);
    }
  );

  try {
    const summary = await invoke<CompressionBatchSummary>(
      'compress_multiple_pdfs',
      { request }
    );

    const verifiedResults: CompressionJobResult[] = [];
    for (const item of summary.results) {
      if (item.status === 'completed' && item.outputPath) {
        const expected =
          expectedPagesByDocId[item.documentId] ??
          item.validation?.expectedPages ??
          1;
        const pdfJsCheck = await verifyCompressedPdfWithPdfJs(
          item.outputPath,
          expected
        );

        if (!pdfJsCheck.pdfJsVerified || !pdfJsCheck.pdfJsRenderVerified) {
          try {
            await discardCompressedOutputBackend(
              item.originalPath,
              item.outputPath
            );
          } catch {
            // Ignore cleanup failure
          }
          verifiedResults.push({
            ...item,
            status: 'failed',
            errorMessage:
              pdfJsCheck.error ??
              'Generated PDF failed PDF.js readability or page render check.',
            validation: item.validation
              ? {
                  ...item.validation,
                  valid: false,
                  pdfJsVerified: pdfJsCheck.pdfJsVerified,
                  pdfJsRenderVerified: pdfJsCheck.pdfJsRenderVerified,
                }
              : null,
          });
          continue;
        }

        verifiedResults.push({
          ...item,
          validation: item.validation
            ? {
                ...item.validation,
                pdfJsVerified: pdfJsCheck.pdfJsVerified,
                pdfJsRenderVerified: pdfJsCheck.pdfJsRenderVerified,
              }
            : null,
        });
      } else {
        verifiedResults.push(item);
      }
    }

    return {
      ...summary,
      results: verifiedResults,
    };
  } finally {
    unlisten();
  }
}

export async function cancelCompressionBackend(): Promise<void> {
  if (!isTauriRuntime()) return;
  try {
    await invoke<boolean>('cancel_compression');
  } catch {
    // Ignore if worker already finished
  }
}

export async function getCompressionProgressBackend(): Promise<CompressionProgressSnapshot | null> {
  if (!isTauriRuntime()) return null;
  try {
    return await invoke<CompressionProgressSnapshot>('get_compression_progress');
  } catch {
    return null;
  }
}

export async function discardCompressedOutputBackend(
  sourcePath: string,
  outputPath: string
): Promise<boolean> {
  if (!isTauriRuntime()) return false;
  return invoke<boolean>('discard_compressed_file', {
    sourcePath,
    outputPath,
  });
}

export async function exportCompressedCopyBackend(
  compressedSourcePath: string,
  originalSourcePath: string,
  destinationPath: string,
  overwrite = true
): Promise<string> {
  if (!isTauriRuntime()) {
    throw new Error('Saving files to disk requires the Tauri desktop runtime.');
  }
  return invoke<string>('export_compressed_copy', {
    compressedSourcePath,
    originalSourcePath,
    destinationPath,
    overwrite,
  });
}
