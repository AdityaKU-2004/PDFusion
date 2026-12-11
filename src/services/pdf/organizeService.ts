import { invoke } from '@tauri-apps/api/core';
import { save as saveNativeDialog } from '@tauri-apps/plugin-dialog';
import { isTauriRuntime } from '@/src/services/tauriBridge';
import type {
  OrganizePdfRequest,
  OrganizeProgressEvent,
  OrganizeResultSummary,
  RotationAngle,
} from '@/src/types';

export async function pickOrganizeSaveFile(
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
    title: 'Export Organized PDF',
    defaultPath,
    filters: [{ name: 'PDF Document', extensions: ['pdf'] }],
  });

  if (!selected) return null;
  return selected.toLowerCase().endsWith('.pdf') ? selected : `${selected}.pdf`;
}

export async function fetchSourcePageRotationsBackend(
  path: string,
  password?: string
): Promise<Record<number, RotationAngle> | null> {
  if (!isTauriRuntime()) return null;
  try {
    const pairs = await invoke<Array<[number, number]>>(
      'get_pdf_page_rotations',
      { path, password }
    );
    const map: Record<number, RotationAngle> = {};
    for (const [pageNum, rot] of pairs) {
      const norm = ((rot % 360) + 360) % 360;
      map[pageNum] =
        norm === 90 || norm === 180 || norm === 270 ? norm : 0;
    }
    return map;
  } catch {
    return null;
  }
}

export async function executeRustOrganize(
  request: OrganizePdfRequest,
  onProgress: (event: OrganizeProgressEvent) => void
): Promise<OrganizeResultSummary> {
  if (!isTauriRuntime()) {
    throw new Error(
      'Native PDF page reorganization with lopdf requires the Tauri desktop runtime (run "npx @tauri-apps/cli dev"). Reordering, rotation previews, undo/redo, and workspace editing work directly in browser mode.'
    );
  }

  const { listen } = await import('@tauri-apps/api/event');
  const unlisten = await listen<OrganizeProgressEvent>(
    'organize-progress',
    (evt) => {
      onProgress(evt.payload);
    }
  );

  try {
    return await invoke<OrganizeResultSummary>('organize_pdf_pages', {
      request,
    });
  } finally {
    unlisten();
  }
}

export async function cancelRustOrganize(): Promise<void> {
  if (!isTauriRuntime()) return;
  try {
    await invoke<boolean>('cancel_organize_operation');
  } catch {
    // Ignore if already finished
  }
}
