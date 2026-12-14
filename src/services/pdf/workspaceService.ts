import { invoke } from '@tauri-apps/api/core';
import {
  open as openNativeDialog,
  save as saveNativeDialog,
} from '@tauri-apps/plugin-dialog';
import { isTauriRuntime } from '@/src/services/tauriBridge';
import type {
  WorkspaceBackendPageInfo,
  WorkspaceDocumentEntry,
  WorkspaceDocumentInfoResponse,
  WorkspaceExportGroupInput,
  WorkspaceExportSummary,
  WorkspaceOperationValidationResult,
  WorkspacePageReference,
  WorkspacePageReferenceInput,
  WorkspaceProgressEvent,
} from '@/src/types';

export function buildBackendPageInputs(
  pages: WorkspacePageReference[],
  workspaceDocs: WorkspaceDocumentEntry[]
): WorkspacePageReferenceInput[] {
  const docById = new Map<string, WorkspaceDocumentEntry>();
  for (const doc of workspaceDocs) {
    docById.set(doc.id, doc);
  }

  return pages.map((page) => {
    const srcDoc = docById.get(page.sourceDocumentId);
    return {
      sourcePath: page.sourceFilePath,
      sourcePageNumber: page.sourcePageNumber,
      rotationDelta: page.rotationDelta,
      password: srcDoc?.sessionPassword,
    };
  });
}

export async function pickWorkspaceSaveFile(
  defaultFileName: string,
  defaultDir?: string
): Promise<string | null> {
  if (!isTauriRuntime()) return null;

  const cleanName = defaultFileName.toLowerCase().endsWith('.pdf')
    ? defaultFileName
    : `${defaultFileName}.pdf`;
  const cleanDir =
    defaultDir && !defaultDir.startsWith('~')
      ? defaultDir.replace(/\/+$/, '')
      : '';
  const defaultPath = cleanDir ? `${cleanDir}/${cleanName}` : cleanName;

  const selected = await saveNativeDialog({
    title: 'Export PDF from Workspace',
    defaultPath,
    filters: [{ name: 'PDF Document', extensions: ['pdf'] }],
  });

  if (!selected) return null;
  return selected.toLowerCase().endsWith('.pdf') ? selected : `${selected}.pdf`;
}

export async function pickWorkspaceOutputDirectory(
  defaultDir?: string
): Promise<string | null> {
  if (!isTauriRuntime()) return null;

  const cleanDir =
    defaultDir && !defaultDir.startsWith('~')
      ? defaultDir.replace(/\/+$/, '')
      : undefined;

  const selected = await openNativeDialog({
    directory: true,
    multiple: false,
    title: 'Select Export Folder',
    defaultPath: cleanDir,
  });

  if (!selected || Array.isArray(selected)) return null;
  return selected;
}

export async function fetchWorkspaceDocumentInfo(
  path: string,
  password?: string
): Promise<WorkspaceDocumentInfoResponse | null> {
  if (!isTauriRuntime()) return null;
  try {
    return await invoke<WorkspaceDocumentInfoResponse>(
      'get_workspace_document_info',
      { path, password }
    );
  } catch {
    return null;
  }
}

export async function fetchWorkspacePageReferences(
  path: string,
  password?: string
): Promise<WorkspaceBackendPageInfo[] | null> {
  if (!isTauriRuntime()) return null;
  try {
    return await invoke<WorkspaceBackendPageInfo[]>(
      'get_workspace_page_references',
      { path, password }
    );
  } catch {
    return null;
  }
}

export async function validateWorkspaceOperationBackend(
  pages: WorkspacePageReferenceInput[],
  outputPath: string | undefined,
  overwrite: boolean
): Promise<WorkspaceOperationValidationResult> {
  if (!isTauriRuntime()) {
    if (pages.length === 0) {
      return {
        valid: false,
        reason: 'At least one page reference is required.',
        warnings: [],
      };
    }
    return {
      valid: true,
      warnings: [
        'Browser preview active. Writing real PDF files requires the Tauri desktop runtime.',
      ],
    };
  }

  return invoke<WorkspaceOperationValidationResult>(
    'validate_workspace_operation',
    {
      request: {
        pages,
        outputPath: outputPath ?? null,
        overwrite,
      },
    }
  );
}

export async function validateWorkspaceExportBackend(
  pages: WorkspacePageReferenceInput[],
  outputPath: string | undefined,
  overwrite: boolean
): Promise<WorkspaceOperationValidationResult> {
  if (!isTauriRuntime()) {
    return validateWorkspaceOperationBackend(pages, outputPath, overwrite);
  }
  return invoke<WorkspaceOperationValidationResult>('validate_workspace_export', {
    request: {
      pages,
      outputPath: outputPath ?? null,
      overwrite,
    },
  });
}

async function runWithWorkspaceProgress<T>(
  runner: () => Promise<T>,
  onProgress: (event: WorkspaceProgressEvent) => void
): Promise<T> {
  if (!isTauriRuntime()) {
    throw new Error(
      'Native PDF export with lopdf requires the Tauri desktop runtime (run "npx @tauri-apps/cli dev"). Visual reordering, rotation previews, cross-document drafting, comparison, and undo/redo work directly in browser mode.'
    );
  }

  const { listen } = await import('@tauri-apps/api/event');
  const unlisten = await listen<WorkspaceProgressEvent>(
    'workspace-progress',
    (evt) => {
      onProgress(evt.payload);
    }
  );

  try {
    return await runner();
  } finally {
    unlisten();
  }
}

export async function executeApplyWorkspaceOperations(
  pages: WorkspacePageReferenceInput[],
  outputPath: string,
  overwrite: boolean,
  onProgress: (event: WorkspaceProgressEvent) => void
): Promise<WorkspaceExportSummary> {
  return runWithWorkspaceProgress(
    () =>
      invoke<WorkspaceExportSummary>('apply_workspace_page_operations', {
        request: {
          pages,
          outputPath,
          overwrite,
        },
      }),
    onProgress
  );
}

export async function executeExportWorkspacePages(
  pages: WorkspacePageReferenceInput[],
  outputPath: string,
  overwrite: boolean,
  onProgress: (event: WorkspaceProgressEvent) => void
): Promise<WorkspaceExportSummary> {
  return runWithWorkspaceProgress(
    () =>
      invoke<WorkspaceExportSummary>('export_workspace_pages', {
        request: {
          pages,
          outputPath,
          overwrite,
        },
      }),
    onProgress
  );
}

export async function executeBulkWorkspaceExport(
  outputDirectory: string,
  groups: WorkspaceExportGroupInput[],
  overwrite: boolean,
  onProgress: (event: WorkspaceProgressEvent) => void
): Promise<WorkspaceExportSummary> {
  return runWithWorkspaceProgress(
    () =>
      invoke<WorkspaceExportSummary>('export_workspace_document', {
        request: {
          outputDirectory,
          groups,
          overwrite,
        },
      }),
    onProgress
  );
}

export async function executeCopyPagesBetweenPdfs(
  params: {
    sourcePages: WorkspacePageReferenceInput[];
    targetBasePath: string;
    targetPassword?: string;
    insertIndex?: number;
    targetOutputPath: string;
    overwrite: boolean;
  },
  onProgress: (event: WorkspaceProgressEvent) => void
) {
  return runWithWorkspaceProgress(
    () =>
      invoke('copy_pages_between_pdfs', {
        request: {
          sourcePages: params.sourcePages,
          targetBasePath: params.targetBasePath,
          targetPassword: params.targetPassword ?? null,
          insertIndex: params.insertIndex ?? null,
          targetOutputPath: params.targetOutputPath,
          remainingSourcePages: null,
          sourceOutputPath: null,
          overwrite: params.overwrite,
        },
      }),
    onProgress
  );
}

export async function executeMovePagesBetweenPdfs(
  params: {
    sourcePages: WorkspacePageReferenceInput[];
    targetBasePath: string;
    targetPassword?: string;
    insertIndex?: number;
    targetOutputPath: string;
    remainingSourcePages?: WorkspacePageReferenceInput[];
    sourceOutputPath?: string;
    overwrite: boolean;
  },
  onProgress: (event: WorkspaceProgressEvent) => void
) {
  return runWithWorkspaceProgress(
    () =>
      invoke('move_pages_between_pdfs', {
        request: {
          sourcePages: params.sourcePages,
          targetBasePath: params.targetBasePath,
          targetPassword: params.targetPassword ?? null,
          insertIndex: params.insertIndex ?? null,
          targetOutputPath: params.targetOutputPath,
          remainingSourcePages: params.remainingSourcePages ?? null,
          sourceOutputPath: params.sourceOutputPath ?? null,
          overwrite: params.overwrite,
        },
      }),
    onProgress
  );
}

export async function cancelRustWorkspaceOperation(): Promise<void> {
  if (!isTauriRuntime()) return;
  try {
    await invoke<boolean>('cancel_workspace_operation');
  } catch {
    // Ignore if already finished
  }
}
