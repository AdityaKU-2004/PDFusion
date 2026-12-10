import { useCallback, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  importBrowserPdfFiles,
  importTauriPdfPaths,
  unlockPasswordProtectedPdf,
  verifyDocumentAvailable,
  type ImportBatchOutcome,
} from '@/src/services/document/documentService';
import { pickPdfFiles } from '@/src/services/document/fileService';
import {
  PdfPasswordRequiredError,
  closePdfDocument,
  getActivePdfProxy,
  loadPdfDocument,
} from '@/src/services/pdf/pdfLoader';
import {
  useDocumentsStore,
  useUIStore,
  useViewerStore,
} from '@/src/stores';
import type { PdfDocumentRecord } from '@/src/types';

export interface ImportInvocationOptions {
  openInViewer?: boolean;
}

export function useDocumentImport() {
  const navigate = useNavigate();
  const documents = useDocumentsStore((s) => s.documents);
  const upsertDocuments = useDocumentsStore((s) => s.upsertDocuments);
  const setIsImporting = useDocumentsStore((s) => s.setIsImporting);
  const setImportErrors = useDocumentsStore((s) => s.setImportErrors);
  const markDocumentUnavailable = useDocumentsStore(
    (s) => s.markDocumentUnavailable
  );
  const markDocumentOpened = useDocumentsStore((s) => s.markDocumentOpened);

  const openTab = useViewerStore((s) => s.openTab);
  const setPasswordPrompt = useViewerStore((s) => s.setPasswordPrompt);
  const showToast = useUIStore((s) => s.showToast);

  // In-memory queue of password-protected documents awaiting user unlock (never persisted)
  const pendingPasswordQueueRef = useRef<PdfDocumentRecord[]>([]);
  const [activePendingDoc, setActivePendingDoc] =
    useState<PdfDocumentRecord | null>(null);

  const advancePasswordQueue = useCallback(
    (queue: PdfDocumentRecord[]) => {
      pendingPasswordQueueRef.current = queue;
      if (queue.length > 0) {
        const nextDoc = queue[0];
        setActivePendingDoc(nextDoc);
        setPasswordPrompt({
          open: true,
          docId: nextDoc.id,
          fileName: nextDoc.name,
          attemptCount: 0,
          errorMessage: null,
        });
      } else {
        setActivePendingDoc(null);
        setPasswordPrompt(null);
      }
    },
    [setPasswordPrompt]
  );

  const processBatchOutcome = useCallback(
    (outcome: ImportBatchOutcome, openInViewer = true) => {
      if (outcome.imported.length > 0) {
        upsertDocuments(outcome.imported);
        if (openInViewer) {
          for (const doc of outcome.imported) {
            openTab(doc.id);
          }
          navigate('/viewer');
        }
        showToast(
          `Imported ${outcome.imported.length} PDF ${
            outcome.imported.length === 1 ? 'document' : 'documents'
          }.`,
          'success'
        );
      }

      if (outcome.errors.length > 0) {
        setImportErrors(outcome.errors);
      }

      if (outcome.passwordPending.length > 0) {
        const combinedQueue = [
          ...pendingPasswordQueueRef.current,
          ...outcome.passwordPending,
        ];
        advancePasswordQueue(combinedQueue);
      }
    },
    [
      advancePasswordQueue,
      navigate,
      openTab,
      setImportErrors,
      showToast,
      upsertDocuments,
    ]
  );

  const importBrowserFiles = useCallback(
    async (files: File[], options: ImportInvocationOptions = { openInViewer: true }) => {
      if (files.length === 0) return;
      setIsImporting(true);
      try {
        const outcome = await importBrowserPdfFiles(files, documents);
        processBatchOutcome(outcome, options.openInViewer ?? true);
      } finally {
        setIsImporting(false);
      }
    },
    [documents, processBatchOutcome, setIsImporting]
  );

  const importTauriPaths = useCallback(
    async (paths: string[], options: ImportInvocationOptions = { openInViewer: true }) => {
      if (paths.length === 0) return;
      setIsImporting(true);
      try {
        const outcome = await importTauriPdfPaths(paths, documents);
        processBatchOutcome(outcome, options.openInViewer ?? true);
      } finally {
        setIsImporting(false);
      }
    },
    [documents, processBatchOutcome, setIsImporting]
  );

  const browseAndImport = useCallback(
    async (options: ImportInvocationOptions = { openInViewer: true }) => {
      const picked = await pickPdfFiles(true);
      if (picked.kind === 'cancelled') return;
      if (picked.kind === 'paths') {
        await importTauriPaths(picked.paths, options);
      } else {
        await importBrowserFiles(picked.files, options);
      }
    },
    [importBrowserFiles, importTauriPaths]
  );

  const openExistingDocument = useCallback(
    async (doc: PdfDocumentRecord) => {
      const available = await verifyDocumentAvailable(doc);
      if (!available) {
        markDocumentUnavailable(doc.id);
        showToast(
          `"${doc.name}" is unavailable at its previous location. Use Locate to re-select it.`,
          'info'
        );
        return false;
      }

      if (!getActivePdfProxy(doc.id)) {
        try {
          await loadPdfDocument(doc);
        } catch (err) {
          if (err instanceof PdfPasswordRequiredError) {
            advancePasswordQueue([doc, ...pendingPasswordQueueRef.current]);
            return false;
          }
          setImportErrors([
            {
              id: doc.id,
              fileName: doc.name,
              filePath: doc.filePath,
              code: 'corrupted',
              reason:
                err instanceof Error
                  ? err.message
                  : 'Unable to reopen this PDF document.',
            },
          ]);
          return false;
        }
      }

      markDocumentOpened(doc.id);
      openTab(doc.id);
      navigate('/viewer');
      return true;
    },
    [
      advancePasswordQueue,
      markDocumentOpened,
      markDocumentUnavailable,
      navigate,
      openTab,
      setImportErrors,
      showToast,
    ]
  );

  const relinkMissingDocument = useCallback(
    async (missingDoc: PdfDocumentRecord) => {
      const picked = await pickPdfFiles(false);
      if (picked.kind === 'cancelled') return;

      if (picked.kind === 'paths') {
        await importTauriPaths(picked.paths, { openInViewer: true });
      } else {
        await importBrowserFiles(picked.files, { openInViewer: true });
      }
      // Remove stale unavailable entry if user replaced it with a newly picked file
      if (missingDoc.validationStatus === 'missing') {
        useDocumentsStore.getState().removeDocument(missingDoc.id);
      }
    },
    [importBrowserFiles, importTauriPaths]
  );

  const submitPasswordForPendingDoc = useCallback(
    async (password: string) => {
      const currentPrompt = useViewerStore.getState().passwordPrompt;
      const targetDoc =
        activePendingDoc ??
        pendingPasswordQueueRef.current.find(
          (d) => d.id === currentPrompt?.docId
        );
      if (!targetDoc) return;

      try {
        const unlocked = await unlockPasswordProtectedPdf(targetDoc, password);
        upsertDocuments([unlocked]);
        openTab(unlocked.id);
        navigate('/viewer');
        showToast(`Unlocked "${unlocked.name}".`, 'success');

        const remaining = pendingPasswordQueueRef.current.filter(
          (d) => d.id !== targetDoc.id
        );
        advancePasswordQueue(remaining);
      } catch (err) {
        if (err instanceof PdfPasswordRequiredError) {
          setPasswordPrompt({
            open: true,
            docId: targetDoc.id,
            fileName: targetDoc.name,
            attemptCount: (currentPrompt?.attemptCount ?? 0) + 1,
            errorMessage: 'Incorrect password. Please check and try again.',
          });
          return;
        }

        const remaining = pendingPasswordQueueRef.current.filter(
          (d) => d.id !== targetDoc.id
        );
        advancePasswordQueue(remaining);
        setImportErrors([
          {
            id: targetDoc.id,
            fileName: targetDoc.name,
            filePath: targetDoc.filePath,
            code: 'corrupted',
            reason:
              err instanceof Error
                ? err.message
                : 'Failed to open encrypted PDF.',
          },
        ]);
      }
    },
    [
      activePendingDoc,
      advancePasswordQueue,
      navigate,
      openTab,
      setImportErrors,
      setPasswordPrompt,
      showToast,
      upsertDocuments,
    ]
  );

  const cancelPasswordPrompt = useCallback(() => {
    const currentPrompt = useViewerStore.getState().passwordPrompt;
    if (currentPrompt) {
      void closePdfDocument(currentPrompt.docId);
      const remaining = pendingPasswordQueueRef.current.filter(
        (d) => d.id !== currentPrompt.docId
      );
      advancePasswordQueue(remaining);
    } else {
      advancePasswordQueue([]);
    }
  }, [advancePasswordQueue]);

  return {
    browseAndImport,
    importBrowserFiles,
    importTauriPaths,
    openExistingDocument,
    relinkMissingDocument,
    submitPasswordForPendingDoc,
    cancelPasswordPrompt,
  };
}
