import React, { useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { renderPageThumbnailToCanvas } from '@/src/services/pdf/thumbnailService';

interface SplitPageThumbProps {
  pdfDoc: PDFDocumentProxy | null;
  pageNumber: number;
  width?: number;
  additionalRotation?: number;
  className?: string;
}

export const SplitPageThumb: React.FC<SplitPageThumbProps> = ({
  pdfDoc,
  pageNumber,
  width = 160,
  additionalRotation = 0,
  className = '',
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [inView, setInView] = useState(false);
  const [renderedKey, setRenderedKey] = useState<string | null>(null);

  const docKey = pdfDoc
    ? `${pdfDoc.fingerprints[0] ?? 'pdf'}-${pageNumber}-${width}-${additionalRotation}`
    : null;
  const isRendered = Boolean(docKey && renderedKey === docKey);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setInView(true);
          observer.disconnect();
        }
      },
      { rootMargin: '260px 0px' }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!inView || !pdfDoc || !canvas || !docKey || renderedKey === docKey) {
      return;
    }

    const controller = new AbortController();
    renderPageThumbnailToCanvas(
      pdfDoc,
      pageNumber,
      canvas,
      width,
      controller.signal,
      additionalRotation
    )
      .then(() => {
        if (!controller.signal.aborted) {
          setRenderedKey(docKey);
        }
      })
      .catch(() => {
        // Retain fallback page number on cancelled render
      });

    return () => {
      controller.abort();
    };
  }, [additionalRotation, docKey, inView, pageNumber, pdfDoc, renderedKey, width]);

  return (
    <div
      ref={containerRef}
      className={`relative flex items-center justify-center overflow-hidden bg-white ${className}`}
    >
      <canvas ref={canvasRef} className="block max-h-full max-w-full" />
      {!isRendered ? (
        <span className="font-mono-tabular absolute text-xs text-slate-400">
          {pageNumber}
        </span>
      ) : null}
    </div>
  );
};
