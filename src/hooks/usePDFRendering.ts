import { useEffect, useState, type RefObject } from 'react';
import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';
import {
  renderPdfPageToCanvas,
  type RenderPageHandle,
} from '@/src/services/pdf/pdfRenderer';

export interface UsePdfRenderingResult {
  rendering: boolean;
  renderError: string | null;
  pageDimensions: { width: number; height: number } | null;
}

export function usePDFRendering(
  pdfDoc: PDFDocumentProxy | null,
  pageNumber: number,
  scale: number,
  canvasRef: RefObject<HTMLCanvasElement | null>,
  additionalRotation = 0
): UsePdfRenderingResult {
  const [rendering, setRendering] = useState(false);
  const [renderError, setRenderError] = useState<string | null>(null);
  const [pageDimensions, setPageDimensions] = useState<{
    width: number;
    height: number;
  } | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!pdfDoc || !canvas || pageNumber < 1 || pageNumber > pdfDoc.numPages) {
      return;
    }

    let cancelled = false;
    let activeRender: RenderPageHandle | null = null;
    let activePage: PDFPageProxy | null = null;

    setRendering(true);
    setRenderError(null);

    pdfDoc
      .getPage(pageNumber)
      .then((page) => {
        if (cancelled) {
          page.cleanup();
          return;
        }
        activePage = page;
        const effectiveRotation =
          (((page.rotate || 0) + additionalRotation) % 360 + 360) % 360;
        const baseViewport = page.getViewport({
          scale: 1,
          rotation: effectiveRotation,
        });
        setPageDimensions({
          width: baseViewport.width,
          height: baseViewport.height,
        });

        activeRender = renderPdfPageToCanvas(
          page,
          canvas,
          scale,
          additionalRotation
        );
        return activeRender.promise;
      })
      .then(() => {
        if (!cancelled) {
          setRendering(false);
        }
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setRendering(false);
        setRenderError(
          err instanceof Error
            ? err.message
            : 'Unable to render this PDF page.'
        );
      });

    return () => {
      cancelled = true;
      activeRender?.cancel();
      activePage?.cleanup();
    };
  }, [pdfDoc, pageNumber, scale, canvasRef, additionalRotation]);

  return { rendering, renderError, pageDimensions };
}
