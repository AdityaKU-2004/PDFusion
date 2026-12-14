import { invoke } from '@tauri-apps/api/core';
import { isTauriRuntime } from '@/src/services/tauriBridge';
import type {
  WorkspaceDocumentEntry,
  WorkspaceRecoverySnapshot,
  WorkspaceThumbnailSize,
  WorkspaceViewMode,
} from '@/src/types';

const BROWSER_RECOVERY_KEY = 'pdfusion-workspace-recovery-v1';

export function buildWorkspaceRecoverySnapshot(params: {
  documents: WorkspaceDocumentEntry[];
  activeDocumentId: string | null;
  viewMode: WorkspaceViewMode;
  thumbnailSize: WorkspaceThumbnailSize;
  selectedPageIds: string[];
  pendingExportWarning: string | null;
}): WorkspaceRecoverySnapshot {
  return {
    version: 1,
    savedAt: new Date().toISOString(),
    activeDocumentId: params.activeDocumentId,
    viewMode: params.viewMode,
    thumbnailSize: params.thumbnailSize,
    pendingExportWarning: params.pendingExportWarning,
    selectedPageIds: params.selectedPageIds,
    // Strictly persist lightweight structural metadata and file paths (no passwords or binary PDFs)
    documents: params.documents
      .filter((doc) => doc.sourceKind === 'tauri-path' || Boolean(doc.filePath))
      .map((doc) => ({
        id: doc.id,
        name: doc.name,
        customLabel: doc.customLabel,
        filePath: doc.filePath,
        sizeBytes: doc.sizeBytes,
        originalPageCount: doc.originalPageCount,
        modified: doc.modified,
        existsOnDisk: !doc.fileMissing,
        pages: doc.pages.map((p) => ({
          id: p.id,
          sourceDocumentId: p.sourceDocumentId,
          sourceFilePath: p.sourceFilePath,
          sourceFileName: p.sourceFileName,
          sourcePageNumber: p.sourcePageNumber,
          baseRotation: p.baseRotation,
          rotationDelta: p.rotationDelta,
          widthPt: p.widthPt,
          heightPt: p.heightPt,
          isDuplicate: p.isDuplicate,
          isCrossDocument: p.isCrossDocument,
        })),
      })),
  };
}

export async function saveWorkspaceRecoverySnapshot(
  snapshot: WorkspaceRecoverySnapshot
): Promise<void> {
  if (isTauriRuntime()) {
    try {
      await invoke('save_workspace_snapshot', { snapshot });
    } catch {
      // Snapshot saving is best-effort and non-blocking
    }
    return;
  }

  try {
    if (snapshot.documents.length === 0 && !snapshot.pendingExportWarning) {
      window.localStorage.removeItem(BROWSER_RECOVERY_KEY);
    } else {
      window.localStorage.setItem(BROWSER_RECOVERY_KEY, JSON.stringify(snapshot));
    }
  } catch {
    // Ignore storage quota errors
  }
}

export async function getWorkspaceRecoveryState(): Promise<WorkspaceRecoverySnapshot | null> {
  if (isTauriRuntime()) {
    try {
      return await invoke<WorkspaceRecoverySnapshot | null>(
        'get_workspace_recovery_state'
      );
    } catch {
      return null;
    }
  }

  try {
    const raw = window.localStorage.getItem(BROWSER_RECOVERY_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as WorkspaceRecoverySnapshot;
    if (!parsed || !Array.isArray(parsed.documents)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export async function restoreWorkspaceRecoverySnapshot(): Promise<WorkspaceRecoverySnapshot | null> {
  if (isTauriRuntime()) {
    try {
      return await invoke<WorkspaceRecoverySnapshot | null>('restore_workspace');
    } catch {
      return null;
    }
  }
  return getWorkspaceRecoveryState();
}

export async function discardWorkspaceRecovery(): Promise<void> {
  if (isTauriRuntime()) {
    try {
      await invoke('discard_workspace_recovery');
    } catch {
      // Ignore cleanup errors
    }
    return;
  }

  try {
    window.localStorage.removeItem(BROWSER_RECOVERY_KEY);
  } catch {
    // Ignore storage errors
  }
}
