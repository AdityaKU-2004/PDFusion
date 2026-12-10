import React, { useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { renderPageThumbnailToCanvas } from '@/src/services/pdf/thumbnailService';

interface MergePageThumbnailProps {
  pdfDoc: PDFDocumentProxy | null;
  pageNumber: number;
  width?: number;
  className?: string;
}

export const MergePageThumbnail: React.FC<MergePageThumbnailProps> = ({
  pdfDoc,
  pageNumber,
  width = 160,
  className = '',
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [inView, setInView] = useState(false);
  const [renderedKey, setRenderedKey] = useState<string | null>(null);

  const docKey = pdfDoc ? `${pdfDoc.fingerprints[0] ?? 'pdf'}-${pageNumber}-${width}` : null;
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
    renderPageThumbnailToCanvas(pdfDoc, pageNumber, canvas, width, controller.signal)
      .then(() => {
        if (!controller.signal.aborted) {
          setRenderedKey(docKey);
        }
      })
      .catch(() => {
        // Keep fallback frame visible on cancelled or failed render
      });

    return () => {
      controller.abort();
    };
  }, [docKey, inView, pageNumber, pdfDoc, renderedKey, width]);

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
