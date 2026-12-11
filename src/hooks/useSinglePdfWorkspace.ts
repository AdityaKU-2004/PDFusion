import { useCallback, useEffect, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import {
  importBrowserPdfFiles,
  importTauriPdfPaths,
} from '@/src/services/document/documentService';
import { pickPdfFiles } from '@/src/services/document/fileService';
import {
  getActivePdfProxy,
  loadPdfDocument,
} from '@/src/services/pdf/pdfLoader';
import { useDocumentsStore, useUIStore } from '@/src/stores';
import type { PdfDocumentRecord } from '@/src/types';

interface UseSinglePdfWorkspaceOptions {
  currentDocumentId: string | null;
  sessionPassword?: string;
  onDocumentSelected: (
    record: PdfDocumentRecord,
    proxy: PDFDocumentProxy,
    password?: string
  ) => void | Promise<void>;
}

export function useSinglePdfWorkspace({
  currentDocumentId,
  sessionPassword,
  onDocumentSelected,
}: UseSinglePdfWorkspaceOptions) {
  const documents = useDocumentsStore((s) => s.documents);
  const upsertDocuments = useDocumentsStore((s) => s.upsertDocuments);
  const setImportErrors = useDocumentsStore((s) => s.setImportErrors);
  const setIsImporting = useDocumentsStore((s) => s.setIsImporting);
  const showToast = useUIStore((s) => s.showToast);

  const [pdfProxy, setPdfProxy] = useState<PDFDocumentProxy | null>(null);
  const [passwordPendingDoc, setPasswordPendingDoc] =
    useState<PdfDocumentRecord | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  // Hydrate PDF.js proxy whenever persisted workspace documentId changes
  useEffect(() => {
    if (!currentDocumentId) {
      setPdfProxy(null);
      return;
    }

    const existingCached = getActivePdfProxy(currentDocumentId);
    if (existingCached) {
      setPdfProxy(existingCached);
      return;
    }

    const record = documents.find((d) => d.id === currentDocumentId);
    if (!record) {
      setPdfProxy(null);
      return;
    }

    let cancelled = false;
    void loadPdfDocument(record, { password: sessionPassword })
      .then((loaded) => {
        if (!cancelled) {
          setPdfProxy(loaded);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setPdfProxy(null);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [currentDocumentId, documents, sessionPassword]);

  const handleImportOutcome = useCallback(
    async (
      imported: PdfDocumentRecord[],
      passwordPending: PdfDocumentRecord[],
      errors: ReturnType<typeof useDocumentsStore.getState>['importErrors']
    ) => {
      if (errors.length > 0) {
        setImportErrors(errors);
      }

      if (imported.length > 0) {
        upsertDocuments(imported);
        const primary = imported[0];
        const proxy = getActivePdfProxy(primary.id) ?? (await loadPdfDocument(primary));
        setPdfProxy(proxy);
        await onDocumentSelected(primary, proxy);
        if (imported.length > 1) {
          showToast(
            `Loaded "${primary.name}" (this workspace operates on one PDF at a time).`,
            'info'
          );
        } else {
          showToast(`Loaded "${primary.name}".`, 'success');
        }
        return;
      }

      if (passwordPending.length > 0) {
        setPasswordError(null);
        setPasswordPendingDoc(passwordPending[0]);
      }
    },
    [onDocumentSelected, setImportErrors, showToast, upsertDocuments]
  );

  const pickSinglePdf = useCallback(async () => {
    const picked = await pickPdfFiles(false);
    if (picked.kind === 'cancelled') return;

    setIsImporting(true);
    try {
      if (picked.kind === 'paths') {
        const outcome = await importTauriPdfPaths(picked.paths.slice(0, 1), documents);
        await handleImportOutcome(
          outcome.imported,
          outcome.passwordPending,
          outcome.errors
        );
      } else {
        const outcome = await importBrowserPdfFiles(
          picked.files.slice(0, 1),
          documents
        );
        await handleImportOutcome(
          outcome.imported,
          outcome.passwordPending,
          outcome.errors
        );
      }
    } finally {
      setIsImporting(false);
    }
  }, [documents, handleImportOutcome, setIsImporting]);

  const importBrowserFile = useCallback(
    async (files: File[]) => {
      if (files.length === 0) return;
      setIsImporting(true);
      try {
        const outcome = await importBrowserPdfFiles(files.slice(0, 1), documents);
        await handleImportOutcome(
          outcome.imported,
          outcome.passwordPending,
          outcome.errors
        );
      } finally {
        setIsImporting(false);
      }
    },
    [documents, handleImportOutcome, setIsImporting]
  );

  const importTauriPath = useCallback(
    async (paths: string[]) => {
      if (paths.length === 0) return;
      setIsImporting(true);
      try {
        const outcome = await importTauriPdfPaths(paths.slice(0, 1), documents);
        await handleImportOutcome(
          outcome.imported,
          outcome.passwordPending,
          outcome.errors
        );
      } finally {
        setIsImporting(false);
      }
    },
    [documents, handleImportOutcome, setIsImporting]
  );

  const selectExistingLibraryDoc = useCallback(
    async (doc: PdfDocumentRecord) => {
      try {
        const proxy = getActivePdfProxy(doc.id) ?? (await loadPdfDocument(doc));
        setPdfProxy(proxy);
        await onDocumentSelected(doc, proxy);
        showToast(`Loaded "${doc.name}".`, 'success');
      } catch (err) {
        showToast(
          err instanceof Error
            ? err.message
            : `Unable to load "${doc.name}".`,
          'info'
        );
      }
    },
    [onDocumentSelected, showToast]
  );

  const submitPassword = useCallback(
    async (password: string) => {
      if (!passwordPendingDoc) return;
      try {
        const proxy = await loadPdfDocument(passwordPendingDoc, { password });
        const unlocked: PdfDocumentRecord = {
          ...passwordPendingDoc,
          pageCount: proxy.numPages,
          loadingStatus: 'ready',
          validationStatus: 'valid',
        };
        setPdfProxy(proxy);
        upsertDocuments([unlocked]);
        await onDocumentSelected(unlocked, proxy, password);
        setPasswordPendingDoc(null);
        setPasswordError(null);
        showToast(`Unlocked "${unlocked.name}".`, 'success');
      } catch {
        setPasswordError('Incorrect password. Please try again.');
      }
    },
    [onDocumentSelected, passwordPendingDoc, showToast, upsertDocuments]
  );

  const cancelPassword = useCallback(() => {
    setPasswordPendingDoc(null);
    setPasswordError(null);
  }, []);

  return {
    pdfProxy,
    passwordPrompt: passwordPendingDoc
      ? {
          open: true,
          docId: passwordPendingDoc.id,
          fileName: passwordPendingDoc.name,
          attemptCount: 0,
          errorMessage: passwordError,
        }
      : null,
    pickSinglePdf,
    importBrowserFile,
    importTauriPath,
    selectExistingLibraryDoc,
    submitPassword,
    cancelPassword,
  };
}
