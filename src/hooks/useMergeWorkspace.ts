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
import {
  useDocumentsStore,
  useMergeStore,
  useUIStore,
} from '@/src/stores';
import type { PdfDocumentRecord } from '@/src/types';

export function useMergeWorkspace() {
  const documents = useDocumentsStore((s) => s.documents);
  const upsertDocuments = useDocumentsStore((s) => s.upsertDocuments);
  const setImportErrors = useDocumentsStore((s) => s.setImportErrors);
  const setIsImporting = useDocumentsStore((s) => s.setIsImporting);

  const sourceDocuments = useMergeStore((s) => s.sourceDocuments);
  const addDocumentsToMerge = useMergeStore((s) => s.addDocuments);
  const showToast = useUIStore((s) => s.showToast);

  const [proxyMap, setProxyMap] = useState<Record<string, PDFDocumentProxy>>({});
  const [passwordQueue, setPasswordQueue] = useState<PdfDocumentRecord[]>([]);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  // Hydrate PDF.js document proxies once per unique sourceDocument in the merge workspace
  useEffect(() => {
    let cancelled = false;

    const hydrateProxies = async () => {
      for (const srcDoc of sourceDocuments) {
        if (proxyMap[srcDoc.documentId]) continue;

        const cached = getActivePdfProxy(srcDoc.documentId);
        if (cached) {
          if (!cancelled) {
            setProxyMap((prev) => ({ ...prev, [srcDoc.documentId]: cached }));
          }
          continue;
        }

        const record = documents.find((d) => d.id === srcDoc.documentId);
        if (!record) continue;

        try {
          const loaded = await loadPdfDocument(record, {
            password: srcDoc.sessionPassword,
          });
          if (!cancelled) {
            setProxyMap((prev) => ({ ...prev, [srcDoc.documentId]: loaded }));
          }
        } catch {
          // Proxy unavailable (e.g. browser session cleared or file moved)
        }
      }
    };

    void hydrateProxies();
    return () => {
      cancelled = true;
    };
  }, [documents, proxyMap, sourceDocuments]);

  const handleImportedRecords = useCallback(
    (
      imported: PdfDocumentRecord[],
      passwordPending: PdfDocumentRecord[],
      errors: ReturnType<typeof useDocumentsStore.getState>['importErrors']
    ) => {
      if (imported.length > 0) {
        upsertDocuments(imported);
        addDocumentsToMerge(imported);
        showToast(
          `Added ${imported.length} PDF ${
            imported.length === 1 ? 'document' : 'documents'
          } to Merge workspace.`,
          'success'
        );
      }

      if (errors.length > 0) {
        setImportErrors(errors);
      }

      if (passwordPending.length > 0) {
        setPasswordError(null);
        setPasswordQueue((prev) => [...prev, ...passwordPending]);
      }
    },
    [addDocumentsToMerge, setImportErrors, showToast, upsertDocuments]
  );

  const addPdfsViaPicker = useCallback(async () => {
    const picked = await pickPdfFiles(true);
    if (picked.kind === 'cancelled') return;

    setIsImporting(true);
    try {
      if (picked.kind === 'paths') {
        const outcome = await importTauriPdfPaths(picked.paths, documents);
        handleImportedRecords(
          outcome.imported,
          outcome.passwordPending,
          outcome.errors
        );
      } else {
        const outcome = await importBrowserPdfFiles(picked.files, documents);
        handleImportedRecords(
          outcome.imported,
          outcome.passwordPending,
          outcome.errors
        );
      }
    } finally {
      setIsImporting(false);
    }
  }, [documents, handleImportedRecords, setIsImporting]);

  const addBrowserFilesToMerge = useCallback(
    async (files: File[]) => {
      if (files.length === 0) return;
      setIsImporting(true);
      try {
        const outcome = await importBrowserPdfFiles(files, documents);
        handleImportedRecords(
          outcome.imported,
          outcome.passwordPending,
          outcome.errors
        );
      } finally {
        setIsImporting(false);
      }
    },
    [documents, handleImportedRecords, setIsImporting]
  );

  const addTauriPathsToMerge = useCallback(
    async (paths: string[]) => {
      if (paths.length === 0) return;
      setIsImporting(true);
      try {
        const outcome = await importTauriPdfPaths(paths, documents);
        handleImportedRecords(
          outcome.imported,
          outcome.passwordPending,
          outcome.errors
        );
      } finally {
        setIsImporting(false);
      }
    },
    [documents, handleImportedRecords, setIsImporting]
  );

  const addExistingLibraryDocToMerge = useCallback(
    async (doc: PdfDocumentRecord) => {
      try {
        const proxy = getActivePdfProxy(doc.id) ?? (await loadPdfDocument(doc));
        setProxyMap((prev) => ({ ...prev, [doc.id]: proxy }));
        addDocumentsToMerge([doc]);
        showToast(`Added "${doc.name}" to Merge workspace.`, 'success');
      } catch (err) {
        showToast(
          err instanceof Error
            ? err.message
            : `Unable to load "${doc.name}" for merging.`,
          'info'
        );
      }
    },
    [addDocumentsToMerge, showToast]
  );

  const submitMergePassword = useCallback(
    async (password: string) => {
      const target = passwordQueue[0];
      if (!target) return;

      try {
        const proxy = await loadPdfDocument(target, { password });
        const unlocked: PdfDocumentRecord = {
          ...target,
          pageCount: proxy.numPages,
          loadingStatus: 'ready',
          validationStatus: 'valid',
        };
        setProxyMap((prev) => ({ ...prev, [unlocked.id]: proxy }));
        upsertDocuments([unlocked]);
        addDocumentsToMerge([unlocked], { [unlocked.id]: password });
        setPasswordError(null);
        setPasswordQueue((prev) => prev.slice(1));
        showToast(`Unlocked and added "${unlocked.name}".`, 'success');
      } catch {
        setPasswordError('Incorrect password. Please try again.');
      }
    },
    [addDocumentsToMerge, passwordQueue, showToast, upsertDocuments]
  );

  const cancelMergePassword = useCallback(() => {
    setPasswordError(null);
    setPasswordQueue((prev) => prev.slice(1));
  }, []);

  return {
    proxyMap,
    passwordPrompt: passwordQueue[0]
      ? {
          open: true,
          docId: passwordQueue[0].id,
          fileName: passwordQueue[0].name,
          attemptCount: 0,
          errorMessage: passwordError,
        }
      : null,
    addPdfsViaPicker,
    addBrowserFilesToMerge,
    addTauriPathsToMerge,
    addExistingLibraryDocToMerge,
    submitMergePassword,
    cancelMergePassword,
  };
}
