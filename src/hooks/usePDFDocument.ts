import { useEffect, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import {
  PdfPasswordRequiredError,
  getActivePdfProxy,
  loadPdfDocument,
} from '@/src/services/pdf/pdfLoader';
import { useViewerStore } from '@/src/stores';
import type { PdfDocumentRecord } from '@/src/types';

export interface UsePdfDocumentResult {
  pdfDoc: PDFDocumentProxy | null;
  loading: boolean;
  progress: number;
  error: string | null;
}

export function usePDFDocument(
  record: PdfDocumentRecord | undefined
): UsePdfDocumentResult {
  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(() =>
    record ? getActivePdfProxy(record.id) ?? null : null
  );
  const [loading, setLoading] = useState<boolean>(false);
  const [progress, setProgress] = useState<number>(0);
  const [error, setError] = useState<string | null>(null);
  const setDocLoadProgress = useViewerStore((s) => s.setDocLoadProgress);

  useEffect(() => {
    if (!record) {
      setPdfDoc(null);
      setLoading(false);
      setError(null);
      return;
    }

    const existing = getActivePdfProxy(record.id);
    if (existing) {
      setPdfDoc(existing);
      setLoading(false);
      setProgress(100);
      setError(null);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setProgress(10);
    setError(null);

    loadPdfDocument(record, {
      onProgress: (pct) => {
        if (!cancelled) {
          setProgress(pct);
          setDocLoadProgress(record.id, pct);
        }
      },
    })
      .then((proxy) => {
        if (cancelled) return;
        setPdfDoc(proxy);
        setLoading(false);
        setProgress(100);
        setDocLoadProgress(record.id, null);
      })
      .catch((err) => {
        if (cancelled) return;
        setLoading(false);
        setDocLoadProgress(record.id, null);
        if (err instanceof PdfPasswordRequiredError) {
          setError('Password required to view this PDF.');
        } else {
          setError(
            err instanceof Error
              ? err.message
              : 'Failed to load PDF document.'
          );
        }
      });

    return () => {
      cancelled = true;
    };
  }, [record, setDocLoadProgress]);

  return { pdfDoc, loading, progress, error };
}
