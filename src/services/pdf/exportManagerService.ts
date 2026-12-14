import { invoke } from '@tauri-apps/api/core';
import { open, save } from '@tauri-apps/plugin-dialog';
import { isTauriRuntime } from '@/src/services/tauriBridge';
import { useExportStore, useNotificationStore } from '@/src/stores';
import type {
  DiagnosticReportResult,
  ExportJobOutputInfo,
  ExportOperationKind,
  ExportOutputOptions,
  OutputValidationReportExtended,
  ValidatePdfOutputRequest,
} from '@/src/types';
import { formatExportOperationLabel } from '@/src/types';
import { parseStructuredAppError } from '@/src/utils/errorMessages';
import { formatFileSize } from '@/src/utils/format';

export async function validatePdfOutputBackend(
  request: ValidatePdfOutputRequest
): Promise<OutputValidationReportExtended> {
  if (!isTauriRuntime()) {
    return {
      valid: false,
      outputPath: request.outputPath,
      fileSizeBytes: 0,
      pageCount: 0,
      expectedPageCount: request.expectedPageCount ?? null,
      headerValid: false,
      structureParseable: false,
      readable: false,
      dimensionsPreserved: false,
      operationVerified: false,
      warnings: [
        'Full disk & PDF structure verification runs inside the Tauri desktop runtime.',
      ],
      checks: [
        {
          name: 'Desktop Runtime',
          passed: false,
          detail: 'Browser preview cannot inspect local output paths on disk.',
        },
      ],
    };
  }
  return invoke<OutputValidationReportExtended>('validate_pdf_output', {
    request,
  });
}

export async function getOutputValidationReportBackend(
  outputPath: string
): Promise<OutputValidationReportExtended | null> {
  if (!isTauriRuntime() || !outputPath.trim()) return null;
  try {
    return await invoke<OutputValidationReportExtended>(
      'get_output_validation_report',
      { outputPath }
    );
  } catch {
    return null;
  }
}

export async function pickDirectoryNative(
  title = 'Choose Export Folder',
  defaultPath?: string
): Promise<string | null> {
  if (!isTauriRuntime()) return null;
  const picked = await open({
    directory: true,
    multiple: false,
    title,
    defaultPath:
      defaultPath && !defaultPath.startsWith('~') ? defaultPath : undefined,
  });
  return typeof picked === 'string' && picked.length > 0 ? picked : null;
}

export async function pickDiagnosticSavePath(
  defaultDir?: string
): Promise<string | null> {
  if (!isTauriRuntime()) return null;
  const stamp = new Date().toISOString().slice(0, 10);
  const picked = await save({
    title: 'Export Sanitized Diagnostic Report',
    defaultPath:
      defaultDir && !defaultDir.startsWith('~')
        ? `${defaultDir.replace(/\/+$/, '')}/pdfusion_diagnostics_${stamp}.json`
        : `pdfusion_diagnostics_${stamp}.json`,
    filters: [{ name: 'Diagnostic JSON Report', extensions: ['json'] }],
  });
  return picked ?? null;
}

export async function generateDiagnosticReportBackend(
  outputPath: string,
  recentErrors: string[],
  notes?: string
): Promise<DiagnosticReportResult> {
  if (!isTauriRuntime()) {
    throw new Error(
      'Diagnostic file export is available in the Tauri desktop runtime.'
    );
  }
  return invoke<DiagnosticReportResult>('generate_diagnostic_report', {
    request: {
      outputPath,
      recentErrors,
      notes,
    },
  });
}

/**
 * Records a completed synchronous tool export in the Unified Export Manager
 * with output verification details and emits a deduplicated notification.
 */
export function recordDirectToolExportSuccess(params: {
  operation: ExportOperationKind;
  sourceNames: string[];
  sourcePaths: string[];
  outputFileName: string;
  outputDirectory: string;
  outputPath: string;
  outputPaths?: string[];
  pageCount: number;
  sizeBytes: number;
  verified: boolean;
  warnings?: string[];
  estimatedSizeBytes?: number;
  options?: Partial<ExportOutputOptions>;
  validationReport?: OutputValidationReportExtended | null;
}): void {
  const store = useExportStore.getState();
  const existing = store.enqueueExportJob({
    operation: params.operation,
    sourceNames: params.sourceNames,
    sourcePaths: params.sourcePaths,
    outputFileName: params.outputFileName,
    outputDirectory: params.outputDirectory,
    outputPath: params.outputPath,
    estimatedSizeBytes: params.estimatedSizeBytes,
    options: params.options,
    autoStart: false,
  });

  const outputInfo: ExportJobOutputInfo = {
    outputPath: params.outputPath,
    outputFileName: params.outputFileName,
    outputPaths:
      params.outputPaths && params.outputPaths.length > 0
        ? params.outputPaths
        : [params.outputPath],
    outputDirectory: params.outputDirectory,
    totalPages: params.pageCount,
    pageCount: params.pageCount,
    totalSizeBytes: params.sizeBytes,
    fileSizeBytes: params.sizeBytes,
    originalSizeBytes: params.estimatedSizeBytes,
    verified: params.verified,
    validationReport: params.validationReport ?? undefined,
    warnings: params.warnings ?? [],
  };

  store.updateJobState(existing.id, {
    status: params.verified ? 'completed' : 'failed',
    stage: params.verified ? 'completed' : 'failed',
    indeterminate: false,
    progressPercent: params.verified ? 100 : 95,
    progressMessage: params.verified
      ? 'Completed and verified'
      : 'Output verification could not be confirmed.',
    startedAt: existing.createdAt,
    completedAt: new Date().toISOString(),
    outputInfo,
    error: params.verified
      ? null
      : parseStructuredAppError(
          'Output validation failed.',
          'Output PDF validation failed.'
        ),
  });

  useNotificationStore.getState().notify({
    tone: params.verified ? 'success' : 'warning',
    title: `${formatExportOperationLabel(params.operation)} ${
      params.verified ? 'Verified' : 'Warning'
    }`,
    message: `${params.outputFileName} (${params.pageCount} pages · ${formatFileSize(params.sizeBytes)})`,
    dedupeKey: `export-done:${params.operation}:${params.outputPath}`,
  });
}

export function recordDirectToolExportFailure(params: {
  operation: ExportOperationKind;
  sourceNames: string[];
  sourcePaths: string[];
  outputFileName: string;
  outputDirectory: string;
  outputPath: string;
  error: unknown;
}): void {
  const structured = parseStructuredAppError(
    params.error,
    `${formatExportOperationLabel(params.operation)} failed.`
  );
  const cancelled = structured.category === 'Cancelled';
  const store = useExportStore.getState();

  const existing = store.enqueueExportJob({
    operation: params.operation,
    sourceNames: params.sourceNames,
    sourcePaths: params.sourcePaths,
    outputFileName: params.outputFileName,
    outputDirectory: params.outputDirectory,
    outputPath: params.outputPath,
    autoStart: false,
  });

  store.updateJobState(existing.id, {
    status: cancelled ? 'cancelled' : 'failed',
    stage: cancelled ? 'cancelled' : 'failed',
    indeterminate: false,
    progressMessage: structured.userMessage,
    startedAt: existing.createdAt,
    completedAt: new Date().toISOString(),
    error: cancelled ? null : structured,
  });

  useNotificationStore.getState().notify({
    tone: cancelled ? 'info' : 'error',
    title: cancelled
      ? `${formatExportOperationLabel(params.operation)} Cancelled`
      : `${formatExportOperationLabel(params.operation)} Failed`,
    message: structured.userMessage,
    dedupeKey: `export-err:${params.operation}:${structured.userMessage}`,
  });
}
