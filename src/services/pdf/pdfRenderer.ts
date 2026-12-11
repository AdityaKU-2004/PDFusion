import {
  RenderingCancelledException,
  type PDFPageProxy,
  type RenderTask,
} from 'pdfjs-dist';

export interface RenderPageHandle {
  promise: Promise<void>;
  cancel: () => void;
}

export function renderPdfPageToCanvas(
  page: PDFPageProxy,
  canvas: HTMLCanvasElement,
  scale: number,
  additionalRotation = 0
): RenderPageHandle {
  const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
  const effectiveRotation = (((page.rotate || 0) + additionalRotation) % 360 + 360) % 360;
  const viewport = page.getViewport({ scale, rotation: effectiveRotation });

  canvas.width = Math.max(1, Math.floor(viewport.width * dpr));
  canvas.height = Math.max(1, Math.floor(viewport.height * dpr));
  canvas.style.width = `${Math.floor(viewport.width)}px`;
  canvas.style.height = `${Math.floor(viewport.height)}px`;

  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) {
    return {
      promise: Promise.reject(new Error('Could not acquire 2D canvas context.')),
      cancel: () => {},
    };
  }

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, viewport.width, viewport.height);

  const renderTask: RenderTask = page.render({
    canvas,
    canvasContext: ctx,
    viewport,
  });

  const promise = renderTask.promise.catch((error: unknown) => {
    if (error instanceof RenderingCancelledException) {
      return;
    }
    throw error;
  });

  return {
    promise,
    cancel: () => {
      try {
        renderTask.cancel();
      } catch {
        // Ignore if task already finished
      }
    },
  };
}
