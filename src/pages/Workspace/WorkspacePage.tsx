import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import { sortableKeyboardCoordinates } from '@dnd-kit/sortable';
import { open as openNativeDialog } from '@tauri-apps/plugin-dialog';
import { AlertTriangle, FileText, RotateCcw, X } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/src/components/ui/Button';
import { PasswordDialog } from '@/src/components/dialogs/PasswordDialog';
import { ConfirmModal } from '@/src/components/ui/ConfirmModal';
import { WorkspaceCompareModal } from '@/src/components/workspace/WorkspaceCompareModal';
import { WorkspaceDocumentLibrary } from '@/src/components/workspace/WorkspaceDocumentLibrary';
import { WorkspaceExportModal } from '@/src/components/workspace/WorkspaceExportModal';
import { WorkspaceInspectorPanel } from '@/src/components/workspace/WorkspaceInspectorPanel';
import { WorkspacePreviewModal } from '@/src/components/workspace/WorkspacePreviewModal';
import { WorkspaceShortcutsModal } from '@/src/components/workspace/WorkspaceShortcutsModal';
import { WorkspaceThumbnailCanvas } from '@/src/components/workspace/WorkspaceThumbnailCanvas';
import { WorkspaceToolbar } from '@/src/components/workspace/WorkspaceToolbar';
import {
  importBrowserPdfFiles,
  importTauriPdfPaths,
} from '@/src/services/document/documentService';
import { checkTauriFileExists } from '@/src/services/document/fileService';
import {
  PdfPasswordRequiredError,
  assessLargePdfWarning,
  closePdfDocument,
  getActivePdfProxy,
  loadPdfDocument,
} from '@/src/services/pdf/pdfLoader';
import { fetchWorkspacePageReferences } from '@/src/services/pdf/workspaceService';
import {
  buildWorkspaceRecoverySnapshot,
  discardWorkspaceRecovery,
  getWorkspaceRecoveryState,
  restoreWorkspaceRecoverySnapshot,
  saveWorkspaceRecoverySnapshot,
} from '@/src/services/pdf/workspaceRecoveryService';
import {
  clearDocumentThumbnails,
  inspectPdfPageDimensionsFromProxy,
} from '@/src/services/pdf/workspaceThumbnailCache';
import { isTauriRuntime } from '@/src/services/tauriBridge';
import {
  useDocumentsStore,
  useExportStore,
  useNotificationStore,
  useUIStore,
  useViewerStore,
  useWorkspaceStore,
} from '@/src/stores';
import type {
  PasswordPromptState,
  PdfDocumentRecord,
  WorkspaceDocumentEntry,
  WorkspaceRecoverySnapshot,
} from '@/src/types';

export const WorkspacePage: React.FC = () => {
  const navigate = useNavigate();
  const libraryDocuments = useDocumentsStore((s) => s.documents);
  const upsertDocuments = useDocumentsStore((s) => s.upsertDocuments);
  const openViewerTab = useViewerStore((s) => s.openTab);
  const showToast = useUIStore((s) => s.showToast);

  const documents = useWorkspaceStore((s) => s.documents);
  const activeDocumentId = useWorkspaceStore((s) => s.activeDocumentId);
  const selectedPageIds = useWorkspaceStore((s) => s.selectedPageIds);
  const viewMode = useWorkspaceStore((s) => s.viewMode);
  const thumbnailSize = useWorkspaceStore((s) => s.thumbnailSize);
  const zoomScale = useWorkspaceStore((s) => s.zoomScale);
  const inspectorOpen = useWorkspaceStore((s) => s.inspectorOpen);
  const libraryOpen = useWorkspaceStore((s) => s.libraryOpen);
  const undoStack = useWorkspaceStore((s) => s.undoStack);
  const redoStack = useWorkspaceStore((s) => s.redoStack);
  const recentOperations = useWorkspaceStore((s) => s.recentOperations);

  const openDocumentInWorkspace = useWorkspaceStore(
    (s) => s.openDocumentInWorkspace
  );
  const closeDocument = useWorkspaceStore((s) => s.closeDocument);
  const setActiveDocument = useWorkspaceStore((s) => s.setActiveDocument);
  const reorderDocuments = useWorkspaceStore((s) => s.reorderDocuments);
  const renameDocumentLabel = useWorkspaceStore((s) => s.renameDocumentLabel);
  const markDocumentMissing = useWorkspaceStore((s) => s.markDocumentMissing);
  const setDocumentPassword = useWorkspaceStore((s) => s.setDocumentPassword);
  const updateDocumentPageMetadata = useWorkspaceStore(
    (s) => s.updateDocumentPageMetadata
  );

  const selectPage = useWorkspaceStore((s) => s.selectPage);
  const applySelectionPreset = useWorkspaceStore(
    (s) => s.applySelectionPreset
  );
  const selectPageRange = useWorkspaceStore((s) => s.selectPageRange);
  const reorderActivePages = useWorkspaceStore((s) => s.reorderActivePages);
  const movePagesToIndex = useWorkspaceStore((s) => s.movePagesToIndex);
  const rotatePages = useWorkspaceStore((s) => s.rotatePages);
  const deletePages = useWorkspaceStore((s) => s.deletePages);
  const duplicatePages = useWorkspaceStore((s) => s.duplicatePages);
  const copyPagesToDocument = useWorkspaceStore((s) => s.copyPagesToDocument);
  const movePagesToDocument = useWorkspaceStore((s) => s.movePagesToDocument);
  const undo = useWorkspaceStore((s) => s.undo);
  const redo = useWorkspaceStore((s) => s.redo);
  const discardDocumentChanges = useWorkspaceStore(
    (s) => s.discardDocumentChanges
  );
  const restoreRecoverySnapshot = useWorkspaceStore(
    (s) => s.restoreRecoverySnapshot
  );

  const activeExportIds = useExportStore((s) => s.activeExportIds);
  const notify = useNotificationStore((s) => s.notify);

  const setViewMode = useWorkspaceStore((s) => s.setViewMode);
  const setThumbnailSize = useWorkspaceStore((s) => s.setThumbnailSize);
  const zoomInGrid = useWorkspaceStore((s) => s.zoomInGrid);
  const zoomOutGrid = useWorkspaceStore((s) => s.zoomOutGrid);
  const resetGridFit = useWorkspaceStore((s) => s.resetGridFit);
  const setInspectorOpen = useWorkspaceStore((s) => s.setInspectorOpen);
  const setLibraryOpen = useWorkspaceStore((s) => s.setLibraryOpen);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const hydratingDocIdsRef = useRef<Set<string>>(new Set());

  const [loadedProxyVersion, setLoadedProxyVersion] = useState(0);
  const [refreshNonce, setRefreshNonce] = useState(0);
  const [activeDragId, setActiveDragId] = useState<string | null>(null);
  const [dragAltKey, setDragAltKey] = useState(false);
  const [recoveryBanner, setRecoveryBanner] =
    useState<WorkspaceRecoverySnapshot | null>(null);
  const [dismissedLargeDocId, setDismissedLargeDocId] = useState<string | null>(
    null
  );

  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewPageOneBased, setPreviewPageOneBased] = useState(1);

  const [compareOpen, setCompareOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [exportScope, setExportScope] = useState<
    'full-document' | 'selected-pages' | 'extract-pages'
  >('full-document');

  const [pendingCloseDoc, setPendingCloseDoc] =
    useState<WorkspaceDocumentEntry | null>(null);
  const [pendingDiscardDoc, setPendingDiscardDoc] =
    useState<WorkspaceDocumentEntry | null>(null);
  const [pendingDeleteIds, setPendingDeleteIds] = useState<string[] | null>(
    null
  );

  const [passwordPrompt, setPasswordPrompt] =
    useState<PasswordPromptState | null>(null);
  const [osDropActive, setOsDropActive] = useState(false);
  const osDropCounterRef = useRef(0);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const activeDoc = useMemo(
    () => documents.find((d) => d.id === activeDocumentId) ?? null,
    [documents, activeDocumentId]
  );

  const selectedPageSet = useMemo(
    () => new Set(selectedPageIds),
    [selectedPageIds]
  );

  const selectedPageEntries = useMemo(() => {
    if (!activeDoc) return [];
    const list: Array<{
      page: WorkspaceDocumentEntry['pages'][number];
      oneBasedIndex: number;
    }> = [];
    activeDoc.pages.forEach((page, idx) => {
      if (selectedPageSet.has(page.id)) {
        list.push({ page, oneBasedIndex: idx + 1 });
      }
    });
    return list;
  }, [activeDoc, selectedPageSet]);

  const hydrateWorkspaceDocProxy = useCallback(
    async (doc: WorkspaceDocumentEntry, explicitPassword?: string) => {
      if (hydratingDocIdsRef.current.has(doc.id)) return;
      if (getActivePdfProxy(doc.id)) return;

      hydratingDocIdsRef.current.add(doc.id);
      try {
        if (doc.sourceKind === 'tauri-path' && isTauriRuntime()) {
          const exists = await checkTauriFileExists(doc.filePath);
          if (!exists) {
            markDocumentMissing(doc.id, true);
            return;
          }
          markDocumentMissing(doc.id, false);
        }

        const pwd = explicitPassword ?? doc.sessionPassword;
        const proxy = await loadPdfDocument(
          {
            id: doc.id,
            name: doc.name,
            filePath: doc.filePath,
            sizeBytes: doc.sizeBytes,
            sourceKind: doc.sourceKind,
          },
          { password: pwd }
        );

        const backendPages =
          doc.sourceKind === 'tauri-path' && isTauriRuntime()
            ? await fetchWorkspacePageReferences(doc.filePath, pwd)
            : null;

        if (backendPages && backendPages.length > 0) {
          updateDocumentPageMetadata(doc.id, backendPages);
        } else {
          const proxyPages = await inspectPdfPageDimensionsFromProxy(proxy);
          updateDocumentPageMetadata(doc.id, proxyPages);
        }

        setLoadedProxyVersion((v) => v + 1);
      } catch (err) {
        if (err instanceof PdfPasswordRequiredError) {
          setPasswordPrompt({
            open: true,
            docId: doc.id,
            fileName: doc.customLabel ?? doc.name,
            attemptCount: err.code === 'incorrect-password' ? 1 : 0,
            errorMessage:
              err.code === 'incorrect-password'
                ? 'Incorrect password. Please try again.'
                : null,
          });
        }
      } finally {
        hydratingDocIdsRef.current.delete(doc.id);
      }
    },
    [markDocumentMissing, updateDocumentPageMetadata]
  );

  // Hydrate PDF.js proxies and check file existence for workspace documents (including startup persistence)
  useEffect(() => {
    for (const doc of documents) {
      if (!getActivePdfProxy(doc.id) && !doc.fileMissing) {
        void hydrateWorkspaceDocProxy(doc);
      }
    }
  }, [documents, hydrateWorkspaceDocProxy]);

  // Check crash/restart recovery snapshot once on Workspace mount
  useEffect(() => {
    let active = true;
    void getWorkspaceRecoveryState().then((snapshot) => {
      if (!active || !snapshot) return;
      const hasEdits = snapshot.documents.some((d) => d.modified);
      const hasMissingWorkspace =
        documents.length === 0 && snapshot.documents.length > 0;
      if (hasEdits || snapshot.pendingExportWarning || hasMissingWorkspace) {
        setRecoveryBanner(snapshot);
      }
    });
    return () => {
      active = false;
    };
    // Only inspect recovery state once when Workspace opens
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Debounce-save lightweight workspace layout recovery snapshot
  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (documents.length === 0 && activeExportIds.length === 0) {
        void discardWorkspaceRecovery();
        return;
      }
      const snapshot = buildWorkspaceRecoverySnapshot({
        documents,
        activeDocumentId,
        viewMode,
        thumbnailSize,
        selectedPageIds,
        pendingExportWarning:
          activeExportIds.length > 0
            ? 'An export was active when PDFusion closed.'
            : null,
      });
      void saveWorkspaceRecoverySnapshot(snapshot);
    }, 650);
    return () => window.clearTimeout(timer);
  }, [
    activeDocumentId,
    activeExportIds.length,
    documents,
    selectedPageIds,
    thumbnailSize,
    viewMode,
  ]);

  // Track Alt key while dragging pages for Copy vs Move onto Library documents
  useEffect(() => {
    const onKeyChange = (e: KeyboardEvent) => setDragAltKey(e.altKey);
    window.addEventListener('keydown', onKeyChange);
    window.addEventListener('keyup', onKeyChange);
    return () => {
      window.removeEventListener('keydown', onKeyChange);
      window.removeEventListener('keyup', onKeyChange);
    };
  }, []);

  const handleImportedOutcome = useCallback(
    async (
      imported: PdfDocumentRecord[],
      passwordPending: PdfDocumentRecord[],
      errors: Array<{ fileName: string; reason: string }>
    ) => {
      if (imported.length > 0) {
        upsertDocuments(imported);
        for (let i = 0; i < imported.length; i += 1) {
          const rec = imported[i];
          const backendPages =
            rec.sourceKind === 'tauri-path' && isTauriRuntime()
              ? await fetchWorkspacePageReferences(rec.filePath)
              : null;
          openDocumentInWorkspace(rec, {
            backendPages: backendPages ?? undefined,
            activate: i === imported.length - 1,
          });
        }
        setLoadedProxyVersion((v) => v + 1);
        showToast(
          `Opened ${imported.length} ${imported.length === 1 ? 'PDF' : 'PDFs'} in workspace.`,
          'success'
        );
      }

      if (passwordPending.length > 0) {
        const firstLocked = passwordPending[0];
        upsertDocuments(passwordPending);
        openDocumentInWorkspace(firstLocked, { activate: true });
        setPasswordPrompt({
          open: true,
          docId: firstLocked.id,
          fileName: firstLocked.name,
          attemptCount: 0,
          errorMessage: null,
        });
      }

      if (errors.length > 0) {
        showToast(`${errors[0].fileName}: ${errors[0].reason}`, 'info');
      }
    },
    [openDocumentInWorkspace, showToast, upsertDocuments]
  );

  const handleOpenFiles = useCallback(async () => {
    if (isTauriRuntime()) {
      const selected = await openNativeDialog({
        multiple: true,
        title: 'Open PDF Documents in Workspace',
        filters: [{ name: 'PDF Documents', extensions: ['pdf'] }],
      });
      if (!selected) return;
      const paths = Array.isArray(selected) ? selected : [selected];
      const outcome = await importTauriPdfPaths(paths, libraryDocuments);
      await handleImportedOutcome(
        outcome.imported,
        outcome.passwordPending,
        outcome.errors
      );
      return;
    }

    fileInputRef.current?.click();
  }, [handleImportedOutcome, libraryDocuments]);

  const handleBrowserFilesChosen = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const outcome = await importBrowserPdfFiles(
      Array.from(files),
      libraryDocuments
    );
    await handleImportedOutcome(
      outcome.imported,
      outcome.passwordPending,
      outcome.errors
    );
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleOpenFromLibrary = async (record: PdfDocumentRecord) => {
    const entry = openDocumentInWorkspace(record, { activate: true });
    await hydrateWorkspaceDocProxy(entry);
  };

  const handleSubmitPassword = async (password: string) => {
    if (!passwordPrompt) return;
    const doc = documents.find((d) => d.id === passwordPrompt.docId);
    if (!doc) {
      setPasswordPrompt(null);
      return;
    }
    try {
      const proxy = await loadPdfDocument(
        {
          id: doc.id,
          name: doc.name,
          filePath: doc.filePath,
          sizeBytes: doc.sizeBytes,
          sourceKind: doc.sourceKind,
        },
        { password }
      );
      setDocumentPassword(doc.id, password);
      const backendPages =
        doc.sourceKind === 'tauri-path' && isTauriRuntime()
          ? await fetchWorkspacePageReferences(doc.filePath, password)
          : await inspectPdfPageDimensionsFromProxy(proxy);
      if (backendPages) {
        updateDocumentPageMetadata(doc.id, backendPages);
      }
      setPasswordPrompt(null);
      setLoadedProxyVersion((v) => v + 1);
      showToast(`Unlocked ${doc.customLabel ?? doc.name}.`, 'success');
    } catch (err) {
      if (err instanceof PdfPasswordRequiredError) {
        setPasswordPrompt((prev) =>
          prev
            ? {
                ...prev,
                attemptCount: prev.attemptCount + 1,
                errorMessage:
                  err.code === 'incorrect-password'
                    ? 'Incorrect password. Please try again.'
                    : 'Password required to open document.',
              }
            : null
        );
      } else {
        setPasswordPrompt(null);
        showToast(
          err instanceof Error ? err.message : 'Unable to unlock PDF.',
          'info'
        );
      }
    }
  };

  const handleRequestCloseDoc = (doc: WorkspaceDocumentEntry) => {
    if (doc.modified) {
      setPendingCloseDoc(doc);
      return;
    }
    clearDocumentThumbnails(doc.id);
    void closePdfDocument(doc.id);
    closeDocument(doc.id);
  };

  const handleRequestDeletePages = useCallback(
    (pageIds: string[]) => {
      if (pageIds.length === 0) return;
      if (pageIds.length > 3) {
        setPendingDeleteIds(pageIds);
        return;
      }
      const res = deletePages(pageIds);
      if (!res.ok && res.error) showToast(res.error, 'info');
    },
    [deletePages, showToast]
  );

  const handleDuplicatePages = useCallback(
    (pageIds: string[]) => {
      const res = duplicatePages(pageIds);
      if (!res.ok && res.error) showToast(res.error, 'info');
    },
    [duplicatePages, showToast]
  );

  const handleRotatePages = useCallback(
    (pageIds: string[], delta: 90 | -90 | 180) => {
      const res = rotatePages(pageIds, delta);
      if (!res.ok && res.error) showToast(res.error, 'info');
    },
    [rotatePages, showToast]
  );

  const handleCopyToDoc = useCallback(
    (pageIds: string[], targetDocId: string) => {
      const res = copyPagesToDocument(pageIds, targetDocId);
      if (res.ok) {
        const target = documents.find((d) => d.id === targetDocId);
        showToast(
          `Copied ${pageIds.length} ${pageIds.length === 1 ? 'page' : 'pages'} to ${target?.customLabel ?? target?.name ?? 'target document'}.`,
          'success'
        );
      } else if (res.error) {
        showToast(res.error, 'info');
      }
    },
    [copyPagesToDocument, documents, showToast]
  );

  const handleMoveToDoc = useCallback(
    (pageIds: string[], targetDocId: string) => {
      const res = movePagesToDocument(pageIds, targetDocId);
      if (res.ok) {
        const target = documents.find((d) => d.id === targetDocId);
        showToast(
          `Moved ${pageIds.length} ${pageIds.length === 1 ? 'page' : 'pages'} to ${target?.customLabel ?? target?.name ?? 'target document'}.`,
          'success'
        );
      } else if (res.error) {
        showToast(res.error, 'info');
      }
    },
    [documents, movePagesToDocument, showToast]
  );

  // Global keyboard shortcuts when no modal or input is focused
  useEffect(() => {
    const anyModalOpen =
      previewOpen ||
      compareOpen ||
      shortcutsOpen ||
      exportModalOpen ||
      Boolean(passwordPrompt?.open) ||
      Boolean(pendingCloseDoc) ||
      Boolean(pendingDiscardDoc) ||
      Boolean(pendingDeleteIds);

    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditingField =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if (isEditingField) return;

      const mod = e.ctrlKey || e.metaKey;

      if (e.key === '?' && !anyModalOpen) {
        e.preventDefault();
        setShortcutsOpen(true);
        return;
      }

      if (anyModalOpen) return;

      if (mod && e.key.toLowerCase() === 'o') {
        e.preventDefault();
        void handleOpenFiles();
      } else if (mod && e.key.toLowerCase() === 'a' && activeDoc) {
        e.preventDefault();
        applySelectionPreset('all');
      } else if (mod && e.shiftKey && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        redo();
      } else if (mod && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        redo();
      } else if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        undo();
      } else if (mod && e.key.toLowerCase() === 'd' && selectedPageIds.length > 0) {
        e.preventDefault();
        handleDuplicatePages(selectedPageIds);
      } else if (mod && e.key.toLowerCase() === 'e' && activeDoc) {
        e.preventDefault();
        setExportScope(
          selectedPageIds.length > 0 ? 'selected-pages' : 'full-document'
        );
        setExportModalOpen(true);
      } else if (mod && (e.key === '=' || e.key === '+')) {
        e.preventDefault();
        zoomInGrid();
      } else if (mod && e.key === '-') {
        e.preventDefault();
        zoomOutGrid();
      } else if (
        (e.key === 'Delete' || e.key === 'Backspace') &&
        selectedPageIds.length > 0
      ) {
        e.preventDefault();
        handleRequestDeletePages(selectedPageIds);
      } else if (
        !mod &&
        e.key.toLowerCase() === 'r' &&
        selectedPageIds.length > 0
      ) {
        e.preventDefault();
        handleRotatePages(selectedPageIds, 90);
      } else if (e.key === 'Escape' && selectedPageIds.length > 0) {
        e.preventDefault();
        applySelectionPreset('none');
      } else if (
        (e.key === 'ArrowRight' || e.key === 'ArrowLeft') &&
        activeDoc &&
        activeDoc.pages.length > 0
      ) {
        e.preventDefault();
        const curIdx =
          selectedPageIds.length > 0
            ? activeDoc.pages.findIndex((p) => p.id === selectedPageIds[0])
            : -1;
        const nextIdx =
          e.key === 'ArrowRight'
            ? Math.min(activeDoc.pages.length - 1, curIdx + 1)
            : Math.max(0, curIdx <= 0 ? 0 : curIdx - 1);
        const nextPage = activeDoc.pages[nextIdx];
        if (nextPage) selectPage(nextPage.id);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    activeDoc,
    applySelectionPreset,
    compareOpen,
    exportModalOpen,
    handleDuplicatePages,
    handleOpenFiles,
    handleRequestDeletePages,
    handleRotatePages,
    passwordPrompt?.open,
    pendingCloseDoc,
    pendingDeleteIds,
    pendingDiscardDoc,
    previewOpen,
    redo,
    selectPage,
    selectedPageIds,
    shortcutsOpen,
    undo,
    zoomInGrid,
    zoomOutGrid,
  ]);

  const handleDragStart = (event: DragStartEvent) => {
    setActiveDragId(String(event.active.id));
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    setActiveDragId(null);
    if (!over) return;

    const activeId = String(active.id);
    const overId = String(over.id);

    // 1. Reorder documents in Left Library
    if (activeId.startsWith('ws-doc:') && overId.startsWith('ws-doc:')) {
      const srcDocId = activeId.replace('ws-doc:', '');
      const dstDocId = overId.replace('ws-doc:', '');
      const oldIdx = documents.findIndex((d) => d.id === srcDocId);
      const newIdx = documents.findIndex((d) => d.id === dstDocId);
      if (oldIdx >= 0 && newIdx >= 0 && oldIdx !== newIdx) {
        reorderDocuments(oldIdx, newIdx);
      }
      return;
    }

    // 2. Cross-document page drop onto Library Document card
    if (
      !activeId.startsWith('ws-doc:') &&
      (overId.startsWith('ws-doc-drop:') || overId.startsWith('ws-doc:'))
    ) {
      const targetDocId = overId
        .replace('ws-doc-drop:', '')
        .replace('ws-doc:', '');
      if (targetDocId && targetDocId !== activeDocumentId) {
        const dragIds = selectedPageSet.has(activeId)
          ? selectedPageIds
          : [activeId];
        if (dragAltKey) {
          handleCopyToDoc(dragIds, targetDocId);
        } else {
          handleMoveToDoc(dragIds, targetDocId);
        }
      }
      return;
    }

    // 3. Reorder pages inside Center Canvas
    if (
      activeDoc &&
      !activeId.startsWith('ws-doc:') &&
      !overId.startsWith('ws-doc')
    ) {
      const oldIdx = activeDoc.pages.findIndex((p) => p.id === activeId);
      const newIdx = activeDoc.pages.findIndex((p) => p.id === overId);
      if (oldIdx >= 0 && newIdx >= 0 && oldIdx !== newIdx) {
        if (selectedPageSet.has(activeId) && selectedPageIds.length > 1) {
          movePagesToIndex(selectedPageIds, newIdx);
        } else {
          reorderActivePages(oldIdx, newIdx);
        }
      }
    }
  };

  const handleOpenExportedPdf = async (outputPath: string) => {
    if (!isTauriRuntime()) return;
    const outcome = await importTauriPdfPaths([outputPath], libraryDocuments);
    if (outcome.imported.length > 0) {
      upsertDocuments(outcome.imported);
      openViewerTab(outcome.imported[0].id);
      navigate('/viewer');
    } else if (outcome.errors.length > 0) {
      showToast(outcome.errors[0].reason, 'info');
    }
  };

  const activeDocLoaded = useMemo(() => {
    if (!activeDoc) return false;
    void loadedProxyVersion;
    return Boolean(getActivePdfProxy(activeDoc.id));
  }, [activeDoc, loadedProxyVersion]);

  const draggedPageCount =
    activeDragId && !activeDragId.startsWith('ws-doc:')
      ? selectedPageSet.has(activeDragId)
        ? selectedPageIds.length
        : 1
      : 0;

  const compareInitial = useMemo(() => {
    const firstDoc = activeDoc ?? documents[0] ?? null;
    const secondDoc = documents.find((d) => d.id !== firstDoc?.id) ?? firstDoc;
    if (selectedPageEntries.length >= 2 && firstDoc) {
      return {
        leftDocId: firstDoc.id,
        leftPage: selectedPageEntries[0].oneBasedIndex,
        rightDocId: firstDoc.id,
        rightPage: selectedPageEntries[1].oneBasedIndex,
      };
    }
    return {
      leftDocId: firstDoc?.id ?? '',
      leftPage: selectedPageEntries[0]?.oneBasedIndex ?? 1,
      rightDocId: secondDoc?.id ?? '',
      rightPage:
        secondDoc && secondDoc.id === firstDoc?.id && firstDoc.pages.length > 1
          ? 2
          : 1,
    };
  }, [activeDoc, documents, selectedPageEntries]);

  return (
    <div
      onDragEnter={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          osDropCounterRef.current += 1;
          setOsDropActive(true);
        }
      }}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault();
        }
      }}
      onDragLeave={() => {
        if (osDropCounterRef.current > 0) {
          osDropCounterRef.current -= 1;
          if (osDropCounterRef.current === 0) setOsDropActive(false);
        }
      }}
      onDrop={(e) => {
        osDropCounterRef.current = 0;
        setOsDropActive(false);
        if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
          e.preventDefault();
          void handleBrowserFilesChosen(e.dataTransfer.files);
        }
      }}
      className="relative -m-4 flex h-[calc(100vh-4rem)] min-h-[540px] flex-col overflow-hidden sm:-m-6"
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="application/pdf"
        multiple
        className="hidden"
        onChange={(e) => void handleBrowserFilesChosen(e.target.files)}
      />

      {osDropActive ? (
        <div className="pointer-events-none absolute inset-0 z-40 flex items-center justify-center border-2 border-dashed border-[var(--accent-primary)] bg-[var(--accent-soft)]/80 backdrop-blur-[1px]">
          <p className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-card)] px-5 py-3 text-sm font-semibold text-[var(--text-primary)] shadow-[var(--shadow-elevated)]">
            Drop PDF files to open in Workspace
          </p>
        </div>
      ) : null}

      <WorkspaceToolbar
        hasActiveDoc={Boolean(activeDoc)}
        totalPages={activeDoc?.pages.length ?? 0}
        selectedCount={selectedPageIds.length}
        hasModifiedAny={Boolean(activeDoc?.modified)}
        hasMultipleDocs={documents.length > 1}
        canUndo={undoStack.length > 0}
        canRedo={redoStack.length > 0}
        undoLabel={undoStack[0]?.operation.summary}
        redoLabel={redoStack[0]?.operation.summary}
        viewMode={viewMode}
        thumbnailSize={thumbnailSize}
        zoomScale={zoomScale}
        libraryOpen={libraryOpen}
        inspectorOpen={inspectorOpen}
        onToggleLibrary={() => setLibraryOpen(!libraryOpen)}
        onToggleInspector={() => setInspectorOpen(!inspectorOpen)}
        onOpenFiles={() => void handleOpenFiles()}
        onSetViewMode={setViewMode}
        onSetThumbnailSize={setThumbnailSize}
        onZoomIn={zoomInGrid}
        onZoomOut={zoomOutGrid}
        onResetFit={resetGridFit}
        onRefreshThumbnails={() => {
          if (activeDoc) clearDocumentThumbnails(activeDoc.id);
          setRefreshNonce((n) => n + 1);
        }}
        onSelectPreset={applySelectionPreset}
        onSelectRange={selectPageRange}
        onUndo={() => undo()}
        onRedo={() => redo()}
        onOpenPreview={() => {
          setPreviewPageOneBased(selectedPageEntries[0]?.oneBasedIndex ?? 1);
          setPreviewOpen(true);
        }}
        onOpenCompare={() => setCompareOpen(true)}
        onDiscardActive={() => {
          if (activeDoc) setPendingDiscardDoc(activeDoc);
        }}
        onOpenExport={() => {
          setExportScope(
            selectedPageIds.length > 0 ? 'selected-pages' : 'full-document'
          );
          setExportModalOpen(true);
        }}
        onOpenShortcuts={() => setShortcutsOpen(true)}
      />

      {recoveryBanner ? (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] bg-[var(--bg-card)] px-4 py-2.5 text-xs">
          <div className="flex min-w-0 items-center gap-2.5">
            <RotateCcw className="h-4 w-4 shrink-0 text-[var(--accent-primary)]" />
            <div className="min-w-0">
              <p className="font-medium text-[var(--text-primary)]">
                Previous Workspace Session Found ({recoveryBanner.documents.length}{' '}
                {recoveryBanner.documents.length === 1 ? 'document' : 'documents'})
              </p>
              <p className="truncate text-[11px] text-[var(--text-secondary)]">
                {recoveryBanner.pendingExportWarning
                  ? `${recoveryBanner.pendingExportWarning} `
                  : ''}
                {recoveryBanner.documents.some((d) => !d.existsOnDisk)
                  ? 'Some referenced files were moved or deleted on disk.'
                  : 'Restore saved page order, rotations, and selections.'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                void discardWorkspaceRecovery();
                setRecoveryBanner(null);
              }}
            >
              Discard
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                void restoreWorkspaceRecoverySnapshot().then((snap) => {
                  const target = snap ?? recoveryBanner;
                  if (target) {
                    restoreRecoverySnapshot(target);
                    const missingCount = target.documents.filter(
                      (d) => !d.existsOnDisk
                    ).length;
                    notify({
                      tone: missingCount > 0 ? 'warning' : 'success',
                      title: 'Workspace Restored',
                      message:
                        missingCount > 0
                          ? `Restored workspace layout (${missingCount} missing file${missingCount === 1 ? '' : 's'} flagged).`
                          : 'Restored workspace layout and page edits.',
                    });
                  }
                  setRecoveryBanner(null);
                });
              }}
            >
              Restore Workspace
            </Button>
          </div>
        </div>
      ) : null}

      {activeDoc &&
      dismissedLargeDocId !== activeDoc.id &&
      assessLargePdfWarning(activeDoc.sizeBytes, activeDoc.pages.length).isLarge ? (
        <div className="flex items-center justify-between gap-3 border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 py-2 text-xs text-[var(--text-secondary)]">
          <div className="flex items-center gap-2 min-w-0">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[var(--warning-fg)]" />
            <span className="truncate">
              {
                assessLargePdfWarning(
                  activeDoc.sizeBytes,
                  activeDoc.pages.length
                ).advisory
              }
            </span>
          </div>
          <button
            type="button"
            onClick={() => setDismissedLargeDocId(activeDoc.id)}
            aria-label="Dismiss large PDF notice"
            className="rounded p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : null}

      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragStart={handleDragStart}
        onDragEnd={handleDragEnd}
      >
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden lg:flex-row">
          <WorkspaceDocumentLibrary
            documents={documents}
            activeDocumentId={activeDocumentId}
            isDraggingPage={draggedPageCount > 0}
            open={libraryOpen}
            onToggleOpen={() => setLibraryOpen(false)}
            onAddDocuments={() => void handleOpenFiles()}
            onSelectDocument={setActiveDocument}
            onRequestCloseDocument={handleRequestCloseDoc}
            onRenameDocumentLabel={renameDocumentLabel}
          />

          <WorkspaceThumbnailCanvas
            activeDoc={activeDoc}
            allDocs={documents}
            libraryDocuments={libraryDocuments}
            selectedPageIds={selectedPageIds}
            viewMode={viewMode}
            thumbnailSize={thumbnailSize}
            zoomScale={zoomScale}
            refreshNonce={refreshNonce}
            docLoaded={activeDocLoaded}
            isDraggingPage={draggedPageCount > 0}
            draggedPageId={
              activeDragId && !activeDragId.startsWith('ws-doc:')
                ? activeDragId
                : null
            }
            onOpenFiles={() => void handleOpenFiles()}
            onOpenFromLibrary={(doc) => void handleOpenFromLibrary(doc)}
            onUnlockDocument={(doc) =>
              setPasswordPrompt({
                open: true,
                docId: doc.id,
                fileName: doc.customLabel ?? doc.name,
                attemptCount: 0,
                errorMessage: null,
              })
            }
            onSelectPage={selectPage}
            onClearSelection={() => applySelectionPreset('none')}
            onPreviewPage={(oneBased) => {
              setPreviewPageOneBased(oneBased);
              setPreviewOpen(true);
            }}
            onCompareSelected={() => setCompareOpen(true)}
            onRotatePages={handleRotatePages}
            onDuplicatePages={handleDuplicatePages}
            onDeletePages={handleRequestDeletePages}
            onCopyToDocument={handleCopyToDoc}
            onMoveToDocument={handleMoveToDoc}
            onExportSelected={(ids) => {
              if (ids.length > 0 && !selectedPageSet.has(ids[0])) {
                selectPage(ids[0]);
              }
              setExportScope('selected-pages');
              setExportModalOpen(true);
            }}
          />

          <WorkspaceInspectorPanel
            open={inspectorOpen}
            activeDoc={activeDoc}
            selectedPages={selectedPageEntries}
            recentOperations={recentOperations}
            onClose={() => setInspectorOpen(false)}
            onPreviewPage={(oneBased) => {
              setPreviewPageOneBased(oneBased);
              setPreviewOpen(true);
            }}
            onRotateSelected={(delta) =>
              handleRotatePages(selectedPageIds, delta)
            }
            onDuplicateSelected={() => handleDuplicatePages(selectedPageIds)}
            onDeleteSelected={() => handleRequestDeletePages(selectedPageIds)}
            onExportSelected={() => {
              setExportScope('selected-pages');
              setExportModalOpen(true);
            }}
          />
        </div>

        <DragOverlay>
          {activeDragId ? (
            <div className="flex items-center gap-2 rounded-[var(--radius-md)] border border-[var(--accent-primary)] bg-[var(--bg-card)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)] shadow-[var(--shadow-elevated)]">
              <FileText className="h-4 w-4 text-[var(--accent-primary)]" />
              <span>
                {activeDragId.startsWith('ws-doc:')
                  ? 'Reordering document'
                  : draggedPageCount > 1
                    ? `${dragAltKey ? 'Copy' : 'Move'} ${draggedPageCount} pages`
                    : `${dragAltKey ? 'Copy' : 'Move'} page`}
              </span>
            </div>
          ) : null}
        </DragOverlay>
      </DndContext>

      <WorkspacePreviewModal
        open={previewOpen}
        initialOneBasedPage={previewPageOneBased}
        pages={activeDoc?.pages ?? []}
        documentName={activeDoc?.customLabel ?? activeDoc?.name ?? 'Document'}
        onClose={() => setPreviewOpen(false)}
        onRotatePage={(pageId, delta) => handleRotatePages([pageId], delta)}
        onExportCurrentDocument={() => {
          setPreviewOpen(false);
          setExportScope('full-document');
          setExportModalOpen(true);
        }}
      />

      <WorkspaceCompareModal
        open={compareOpen}
        documents={documents}
        initialLeftDocId={compareInitial.leftDocId}
        initialLeftPage={compareInitial.leftPage}
        initialRightDocId={compareInitial.rightDocId}
        initialRightPage={compareInitial.rightPage}
        onClose={() => setCompareOpen(false)}
      />

      <WorkspaceExportModal
        open={exportModalOpen}
        initialScope={exportScope}
        activeDoc={activeDoc}
        allDocs={documents}
        selectedPages={selectedPageEntries.map((e) => e.page)}
        onClose={() => setExportModalOpen(false)}
        onOpenExportedPdf={handleOpenExportedPdf}
      />

      <WorkspaceShortcutsModal
        open={shortcutsOpen}
        onClose={() => setShortcutsOpen(false)}
      />

      <PasswordDialog
        prompt={passwordPrompt}
        onSubmit={handleSubmitPassword}
        onCancel={() => setPasswordPrompt(null)}
      />

      <ConfirmModal
        open={Boolean(pendingCloseDoc)}
        title="Unsaved Workspace Changes"
        description={
          pendingCloseDoc
            ? `"${pendingCloseDoc.customLabel ?? pendingCloseDoc.name}" has unexported workspace edits. Close it from the workspace without saving a new PDF?`
            : ''
        }
        confirmLabel="Close Document"
        onConfirm={() => {
          if (pendingCloseDoc) {
            clearDocumentThumbnails(pendingCloseDoc.id);
            void closePdfDocument(pendingCloseDoc.id);
            closeDocument(pendingCloseDoc.id);
          }
          setPendingCloseDoc(null);
        }}
        onCancel={() => setPendingCloseDoc(null)}
      />

      <ConfirmModal
        open={Boolean(pendingDiscardDoc)}
        title="Revert Workspace Edits"
        description={
          pendingDiscardDoc
            ? `Discard all page order, rotation, duplicate, and deletion edits for "${pendingDiscardDoc.customLabel ?? pendingDiscardDoc.name}" and restore its original pages?`
            : ''
        }
        confirmLabel="Revert to Original"
        onConfirm={() => {
          if (pendingDiscardDoc) {
            discardDocumentChanges(pendingDiscardDoc.id);
            showToast('Reverted document to original page order.', 'info');
          }
          setPendingDiscardDoc(null);
        }}
        onCancel={() => setPendingDiscardDoc(null)}
      />

      <ConfirmModal
        open={Boolean(pendingDeleteIds)}
        title="Delete Selected Pages"
        description={`Remove ${pendingDeleteIds?.length ?? 0} selected pages from the workspace document? You can undo this anytime with Ctrl+Z.`}
        confirmLabel="Delete Pages"
        onConfirm={() => {
          if (pendingDeleteIds) {
            const res = deletePages(pendingDeleteIds);
            if (!res.ok && res.error) showToast(res.error, 'info');
          }
          setPendingDeleteIds(null);
        }}
        onCancel={() => setPendingDeleteIds(null)}
      />
    </div>
  );
};
