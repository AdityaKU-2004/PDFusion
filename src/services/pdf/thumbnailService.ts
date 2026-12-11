import {
  RenderingCancelledException,
  type PDFDocumentProxy,
} from 'pdfjs-dist';
import type { RotationAngle } from '@/src/types';

export interface ThumbnailRenderResult {
  dataUrl: string;
}

export async function renderPageThumbnailToCanvas(
  pdfDoc: PDFDocumentProxy,
  pageNumber: number,
  canvas: HTMLCanvasElement,
  targetWidth = 156,
  signal?: AbortSignal,
  additionalRotation = 0
): Promise<void> {
  if (signal?.aborted) return;

  const page = await pdfDoc.getPage(pageNumber);
  if (signal?.aborted) {
    page.cleanup();
    return;
  }

  const effectiveRotation =
    (((page.rotate || 0) + additionalRotation) % 360 + 360) % 360;
  const baseViewport = page.getViewport({
    scale: 1,
    rotation: effectiveRotation,
  });
  const scale = targetWidth / Math.max(1, baseViewport.width);
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const viewport = page.getViewport({ scale, rotation: effectiveRotation });

  canvas.width = Math.max(1, Math.floor(viewport.width * dpr));
  canvas.height = Math.max(1, Math.floor(viewport.height * dpr));
  canvas.style.width = `${Math.floor(viewport.width)}px`;
  canvas.style.height = `${Math.floor(viewport.height)}px`;

  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) {
    page.cleanup();
    return;
  }

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, viewport.width, viewport.height);

  const task = page.render({
    canvas,
    canvasContext: ctx,
    viewport,
  });

  const abortListener = () => {
    try {
      task.cancel();
    } catch {
      // Ignore
    }
  };
  signal?.addEventListener('abort', abortListener, { once: true });

  try {
    await task.promise;
  } catch (err) {
    if (!(err instanceof RenderingCancelledException)) {
      throw err;
    }
  } finally {
    signal?.removeEventListener('abort', abortListener);
    page.cleanup();
  }
}

export async function extractPageBaseRotations(
  pdfDoc: PDFDocumentProxy
): Promise<Record<number, RotationAngle>> {
  const result: Record<number, RotationAngle> = {};
  for (let p = 1; p <= pdfDoc.numPages; p++) {
    try {
      const page = await pdfDoc.getPage(p);
      const norm = (((page.rotate || 0) % 360) + 360) % 360;
      result[p] =
        norm === 90 || norm === 180 || norm === 270 ? norm : 0;
      page.cleanup();
    } catch {
      result[p] = 0;
    }
  }
  return result;
}

export async function generateCoverThumbnailDataUrl(
  pdfDoc: PDFDocumentProxy,
  targetWidth = 108
): Promise<string | null> {
  try {
    const page = await pdfDoc.getPage(1);
    const baseViewport = page.getViewport({ scale: 1 });
    const scale = targetWidth / Math.max(1, baseViewport.width);
    const viewport = page.getViewport({ scale });

    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.floor(viewport.width));
    canvas.height = Math.max(1, Math.floor(viewport.height));

    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) {
      page.cleanup();
      return null;
    }

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    await page.render({
      canvas,
      canvasContext: ctx,
      viewport,
    }).promise;

    const dataUrl = canvas.toDataURL('image/jpeg', 0.72);
    page.cleanup();
    canvas.width = 0;
    canvas.height = 0;
    return dataUrl;
  } catch {
    return null;
  }
}
