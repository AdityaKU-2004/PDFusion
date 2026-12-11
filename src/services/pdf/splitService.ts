import { invoke } from '@tauri-apps/api/core';
import {
  open as openNativeDialog,
  save as saveNativeDialog,
} from '@tauri-apps/plugin-dialog';
import { isTauriRuntime } from '@/src/services/tauriBridge';
import type {
  SplitMode,
  SplitOutputGroup,
  SplitProgressEvent,
  SplitResultSummary,
  SplitValidationResult,
  ValidateGeneratedPdfsResult,
} from '@/src/types';

export async function pickSplitSaveFile(
  defaultFileName: string,
  defaultDir?: string
): Promise<string | null> {
  if (!isTauriRuntime()) return null;

  const cleanName = defaultFileName.toLowerCase().endsWith('.pdf')
    ? defaultFileName
    : `${defaultFileName}.pdf`;
  const cleanDir =
    defaultDir && !defaultDir.startsWith('~') ? defaultDir.replace(/\/+$/, '') : '';
  const defaultPath = cleanDir ? `${cleanDir}/${cleanName}` : cleanName;

  const selected = await saveNativeDialog({
    title: 'Export Extracted PDF',
    defaultPath,
    filters: [{ name: 'PDF Document', extensions: ['pdf'] }],
  });

  if (!selected) return null;
  return selected.toLowerCase().endsWith('.pdf') ? selected : `${selected}.pdf`;
}

export async function pickSplitOutputDirectory(
  defaultDir?: string
): Promise<string | null> {
  if (!isTauriRuntime()) return null;

  const selected = await openNativeDialog({
    directory: true,
    multiple: false,
    title: 'Select Output Folder for Split PDFs',
    defaultPath:
      defaultDir && !defaultDir.startsWith('~') ? defaultDir : undefined,
  });

  if (!selected || Array.isArray(selected)) return null;
  return selected;
}

export async function validateSplitConfigurationBackend(params: {
  sourcePath: string;
  password?: string;
  mode: SplitMode;
  selectedPages?: number[];
  rangeExpression?: string;
  preserveRangeOrder?: boolean;
  interval?: number;
  groupCount?: number;
  filenamePrefix?: string;
}): Promise<SplitValidationResult> {
  if (!isTauriRuntime()) {
    return {
      valid: true,
      totalOutputFiles: 1,
      totalOutputPages: params.selectedPages?.length ?? 0,
      duplicates: [],
      errors: [],
      resolvedGroups: [],
    };
  }

  return invoke<SplitValidationResult>('validate_split_configuration', {
    request: {
      sourcePath: params.sourcePath,
      password: params.password,
      mode: params.mode,
      selectedPages: params.selectedPages,
      rangeExpression: params.rangeExpression,
      preserveRangeOrder: params.preserveRangeOrder,
      interval: params.interval,
      groupCount: params.groupCount,
      filenamePrefix: params.filenamePrefix,
    },
  });
}

export interface ExecuteSplitParams {
  mode: SplitMode;
  sourcePath: string;
  password?: string;
  outputFilePath?: string;
  outputDirectory: string;
  filenamePrefix: string;
  rangeExpression: string;
  preserveRangeOrder: boolean;
  interval: number;
  groupCount: number;
  overwrite: boolean;
  groups: SplitOutputGroup[];
}

export async function executeRustSplit(
  params: ExecuteSplitParams,
  onProgress: (event: SplitProgressEvent) => void
): Promise<SplitResultSummary> {
  if (!isTauriRuntime()) {
    throw new Error(
      'Native PDF splitting with lopdf requires the Tauri desktop runtime (run "npx @tauri-apps/cli dev"). Split configuration and live PDF.js output previews work in browser preview.'
    );
  }

  const { listen } = await import('@tauri-apps/api/event');
  const unlisten = await listen<SplitProgressEvent>('split-progress', (evt) => {
    onProgress(evt.payload);
  });

  const customGroups = params.groups.map((g) => ({
    id: g.id,
    outputFileName: g.name,
    pages: g.pages,
  }));

  try {
    if (params.mode === 'selected' && customGroups.length === 1) {
      const onlyGroup = customGroups[0];
      const outputPath =
        params.outputFilePath?.trim() ||
        `${params.outputDirectory.replace(/\/+$/, '')}/${onlyGroup.outputFileName}`;

      return await invoke<SplitResultSummary>('extract_pdf_pages', {
        request: {
          sourcePath: params.sourcePath,
          outputPath,
          overwrite: params.overwrite,
          password: params.password,
          pages: onlyGroup.pages,
        },
      });
    }

    if (params.mode === 'ranges') {
      return await invoke<SplitResultSummary>('split_pdf_by_ranges', {
        request: {
          sourcePath: params.sourcePath,
          outputDirectory: params.outputDirectory,
          filenamePrefix: params.filenamePrefix,
          rangeExpression: params.rangeExpression,
          preserveRangeOrder: params.preserveRangeOrder,
          overwrite: params.overwrite,
          password: params.password,
          customGroups,
        },
      });
    }

    if (params.mode === 'every-page') {
      return await invoke<SplitResultSummary>('split_pdf_every_page', {
        request: {
          sourcePath: params.sourcePath,
          outputDirectory: params.outputDirectory,
          filenamePrefix: params.filenamePrefix,
          overwrite: params.overwrite,
          password: params.password,
          customGroups,
        },
      });
    }

    if (params.mode === 'interval') {
      return await invoke<SplitResultSummary>('split_pdf_by_interval', {
        request: {
          sourcePath: params.sourcePath,
          outputDirectory: params.outputDirectory,
          filenamePrefix: params.filenamePrefix,
          interval: params.interval,
          overwrite: params.overwrite,
          password: params.password,
          customGroups,
        },
      });
    }

    return await invoke<SplitResultSummary>('split_pdf_equal_groups', {
      request: {
        sourcePath: params.sourcePath,
        outputDirectory: params.outputDirectory,
        filenamePrefix: params.filenamePrefix,
        groupCount: params.groupCount,
        overwrite: params.overwrite,
        password: params.password,
        customGroups,
      },
    });
  } finally {
    unlisten();
  }
}

export async function validateGeneratedPdfsBackend(
  checks: Array<{ filePath: string; expectedPages: number }>
): Promise<ValidateGeneratedPdfsResult> {
  return invoke<ValidateGeneratedPdfsResult>('validate_generated_pdfs', {
    checks,
  });
}

export async function cancelRustSplit(): Promise<void> {
  if (!isTauriRuntime()) return;
  try {
    await invoke<boolean>('cancel_split_operation');
  } catch {
    // Ignore if already finished
  }
}
