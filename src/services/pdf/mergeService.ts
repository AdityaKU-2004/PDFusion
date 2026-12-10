import { invoke } from '@tauri-apps/api/core';
import { save as saveNativeDialog } from '@tauri-apps/plugin-dialog';
import { isTauriRuntime } from '@/src/services/tauriBridge';
import type {
  MergePageReference,
  MergePdfsRequest,
  MergePreviewInfo,
  MergeProgressEvent,
  MergeResultSummary,
  MergeSourceBatchPayload,
  MergeSourceDocument,
  MergeValidationResult,
  OutputValidationReport,
} from '@/src/types';

/**
 * Groups the ordered page references into consecutive source batches so exact output order
 * and repeated page numbers (1-based) are preserved for the Rust lopdf merger.
 */
export function buildMergeRequestPayload(
  orderedPages: MergePageReference[],
  sourceDocuments: MergeSourceDocument[],
  outputPath: string,
  overwrite: boolean
): MergePdfsRequest {
  const docMap = new Map(sourceDocuments.map((d) => [d.documentId, d]));
  const sources: MergeSourceBatchPayload[] = [];

  for (const page of orderedPages) {
    const srcDoc = docMap.get(page.sourceDocumentId);
    if (!srcDoc) continue;

    const lastBatch = sources[sources.length - 1];
    if (
      lastBatch &&
      lastBatch.documentId === page.sourceDocumentId &&
      lastBatch.filePath === srcDoc.filePath
    ) {
      lastBatch.pages.push(page.originalPageNumber);
    } else {
      sources.push({
        documentId: page.sourceDocumentId,
        filePath: srcDoc.filePath,
        pages: [page.originalPageNumber],
        password: srcDoc.sessionPassword,
      });
    }
  }

  return {
    outputPath,
    overwrite,
    sources,
  };
}

export async function pickMergeSavePath(
  defaultFileName: string,
  defaultDir?: string
): Promise<string | null> {
  if (!isTauriRuntime()) {
    return null;
  }

  const normalizedName = defaultFileName.toLowerCase().endsWith('.pdf')
    ? defaultFileName
    : `${defaultFileName}.pdf`;

  const baseDir =
    defaultDir && !defaultDir.startsWith('~') ? defaultDir.replace(/\/+$/, '') : '';
  const defaultPath = baseDir ? `${baseDir}/${normalizedName}` : normalizedName;

  const selected = await saveNativeDialog({
    title: 'Export Merged PDF',
    defaultPath,
    filters: [{ name: 'PDF Document', extensions: ['pdf'] }],
  });

  if (!selected) return null;
  return selected.toLowerCase().endsWith('.pdf') ? selected : `${selected}.pdf`;
}

export async function validateMergeSourcesBackend(
  request: MergePdfsRequest
): Promise<MergeValidationResult> {
  if (!isTauriRuntime()) {
    return {
      valid: request.sources.some((s) => s.pages.length > 0),
      totalInputPages: request.sources.reduce((sum, s) => sum + s.pages.length, 0),
      errors: [],
    };
  }
  return invoke<MergeValidationResult>('validate_merge_sources', { request });
}

export async function getMergePreviewInfoBackend(
  request: MergePdfsRequest
): Promise<MergePreviewInfo> {
  return invoke<MergePreviewInfo>('get_merge_preview_info', { request });
}

export async function executeRustMerge(
  request: MergePdfsRequest,
  onProgress: (event: MergeProgressEvent) => void
): Promise<MergeResultSummary> {
  if (!isTauriRuntime()) {
    throw new Error(
      'Native PDF merging with lopdf requires the Tauri desktop runtime (run "npx @tauri-apps/cli dev"). Preview and workspace editing work directly in browser mode.'
    );
  }

  const { listen } = await import('@tauri-apps/api/event');
  const unlisten = await listen<MergeProgressEvent>('merge-progress', (event) => {
    onProgress(event.payload);
  });

  try {
    return await invoke<MergeResultSummary>('merge_pdfs', { request });
  } finally {
    unlisten();
  }
}

export async function cancelRustMerge(): Promise<void> {
  if (!isTauriRuntime()) return;
  try {
    await invoke<boolean>('cancel_merge_operation');
  } catch {
    // Ignore if merge already finished
  }
}

export async function validateOutputPdfBackend(
  outputPath: string,
  expectedPages: number
): Promise<OutputValidationReport> {
  return invoke<OutputValidationReport>('validate_output_pdf', {
    outputPath,
    expectedPages,
  });
}

export async function revealFileInFolder(filePath: string): Promise<void> {
  if (!isTauriRuntime()) {
    throw new Error('Opening OS file manager is available in Tauri desktop mode.');
  }
  await invoke('show_in_folder', { path: filePath });
}
