import type { PDFDocumentProxy } from 'pdfjs-dist';
import { getActivePdfProxy } from '@/src/services/pdf/pdfLoader';
import type { RotationAngle, WorkspaceThumbnailSize } from '@/src/types';
import { normalizeWorkspaceRotation } from '@/src/utils/workspaceIndexing';

export type ThumbnailWidthBucket = 'sm' | 'md' | 'lg';

const BUCKET_WIDTH_PX: Record<ThumbnailWidthBucket, number> = {
  sm: 156,
  md: 232,
  lg: 328,
};

const MAX_CACHE_ENTRIES = 360;
const MAX_CONCURRENT_RENDERS = 3;

interface CachedThumbEntry {
  url: string;
  isObjectUrl: boolean;
  docId: string;
  width: number;
  height: number;
  byteSize: number;
}

interface QueuedRenderTask {
  key: string;
  docId: string;
  pageNumber: number;
  effectiveRotation: RotationAngle;
  bucket: ThumbnailWidthBucket;
  signal: AbortSignal;
  resolve: (result: CachedThumbEntry) => void;
  reject: (reason: unknown) => void;
}

const thumbnailCache = new Map<string, CachedThumbEntry>();
const pendingRequests = new Map<string, Promise<CachedThumbEntry>>();
const renderQueue: QueuedRenderTask[] = [];
let activeRenderCount = 0;

export function getThumbnailBucket(
  size: WorkspaceThumbnailSize,
  zoomScale: number
): ThumbnailWidthBucket {
  const effective =
    (size === 'small' ? 140 : size === 'large' ? 260 : 196) * zoomScale;
  if (effective < 175) return 'sm';
  if (effective < 255) return 'md';
  return 'lg';
}

export function buildThumbnailCacheKey(
  docId: string,
  pageNumber: number,
  effectiveRotation: RotationAngle,
  bucket: ThumbnailWidthBucket
): string {
  return `${docId}:${pageNumber}:${effectiveRotation}:${bucket}`;
}

function evictEntry(key: string, entry: CachedThumbEntry): void {
  if (entry.isObjectUrl && entry.url.startsWith('blob:')) {
    try {
      URL.revokeObjectURL(entry.url);
    } catch {
      // Ignore already revoked object URL
    }
  }
  thumbnailCache.delete(key);
}

function setCachedEntry(key: string, entry: CachedThumbEntry): void {
  if (thumbnailCache.has(key)) {
    const prev = thumbnailCache.get(key);
    if (prev && prev.url !== entry.url) {
      evictEntry(key, prev);
    } else {
      thumbnailCache.delete(key);
    }
  }

  thumbnailCache.set(key, entry);

  while (thumbnailCache.size > MAX_CACHE_ENTRIES) {
    const oldestKey = thumbnailCache.keys().next().value;
    if (!oldestKey) break;
    const oldest = thumbnailCache.get(oldestKey);
    if (oldest) evictEntry(oldestKey, oldest);
    else thumbnailCache.delete(oldestKey);
  }
}

export function getCachedThumbnailUrl(key: string): CachedThumbEntry | null {
  const hit = thumbnailCache.get(key);
  if (!hit) return null;
  // Touch LRU order
  thumbnailCache.delete(key);
  thumbnailCache.set(key, hit);
  return hit;
}

export function clearDocumentThumbnails(docId: string): void {
  for (const [key, entry] of thumbnailCache.entries()) {
    if (entry.docId === docId) {
      evictEntry(key, entry);
    }
  }
  for (let i = renderQueue.length - 1; i >= 0; i -= 1) {
    if (renderQueue[i].docId === docId) {
      const [removed] = renderQueue.splice(i, 1);
      removed.reject(new DOMException('Document closed', 'AbortError'));
    }
  }
}

export function clearAllWorkspaceThumbnails(): void {
  for (const [key, entry] of thumbnailCache.entries()) {
    evictEntry(key, entry);
  }
  while (renderQueue.length > 0) {
    const task = renderQueue.pop();
    task?.reject(new DOMException('Cache cleared', 'AbortError'));
  }
}

export function getWorkspaceThumbnailCacheStats(): {
  entryCount: number;
  estimatedBytes: number;
} {
  let estimatedBytes = 0;
  for (const entry of thumbnailCache.values()) {
    estimatedBytes += entry.byteSize;
  }
  return {
    entryCount: thumbnailCache.size,
    estimatedBytes,
  };
}

async function renderThumbnailFromProxy(
  proxy: PDFDocumentProxy,
  docId: string,
  pageNumber: number,
  effectiveRotation: RotationAngle,
  bucket: ThumbnailWidthBucket,
  signal: AbortSignal
): Promise<CachedThumbEntry> {
  if (signal.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }

  const page = await proxy.getPage(pageNumber);
  const canvas = document.createElement('canvas');

  try {
    if (signal.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }

    const baseViewport = page.getViewport({ scale: 1, rotation: effectiveRotation });
    const targetCssWidth = BUCKET_WIDTH_PX[bucket];
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const scale = (targetCssWidth / Math.max(1, baseViewport.width)) * dpr;
    const viewport = page.getViewport({ scale, rotation: effectiveRotation });

    canvas.width = Math.max(1, Math.floor(viewport.width));
    canvas.height = Math.max(1, Math.floor(viewport.height));

    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) {
      throw new Error('2D canvas context is unavailable.');
    }

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const renderTask = page.render({
      canvas,
      canvasContext: ctx,
      viewport,
    });

    const onAbort = () => {
      renderTask.cancel();
    };
    signal.addEventListener('abort', onAbort, { once: true });

    try {
      await renderTask.promise;
    } finally {
      signal.removeEventListener('abort', onAbort);
    }

    if (signal.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }

    const blobUrl = await new Promise<CachedThumbEntry>((resolve) => {
      if (typeof canvas.toBlob === 'function') {
        canvas.toBlob(
          (blob) => {
            if (blob) {
              resolve({
                url: URL.createObjectURL(blob),
                isObjectUrl: true,
                docId,
                width: Math.round(baseViewport.width),
                height: Math.round(baseViewport.height),
                byteSize: blob.size,
              });
            } else {
              const dataUrl = canvas.toDataURL('image/jpeg', 0.86);
              resolve({
                url: dataUrl,
                isObjectUrl: false,
                docId,
                width: Math.round(baseViewport.width),
                height: Math.round(baseViewport.height),
                byteSize: dataUrl.length,
              });
            }
          },
          'image/webp',
          0.86
        );
      } else {
        const dataUrl = canvas.toDataURL('image/jpeg', 0.86);
        resolve({
          url: dataUrl,
          isObjectUrl: false,
          docId,
          width: Math.round(baseViewport.width),
          height: Math.round(baseViewport.height),
          byteSize: dataUrl.length,
        });
      }
    });

    return blobUrl;
  } finally {
    canvas.width = 0;
    canvas.height = 0;
    try {
      page.cleanup();
    } catch {
      // Ignore cleanup failures
    }
  }
}

function drainQueue(): void {
  while (activeRenderCount < MAX_CONCURRENT_RENDERS && renderQueue.length > 0) {
    // Prefer most recently visible queued item (LIFO improves fast scrolling responsiveness)
    const task = renderQueue.pop();
    if (!task) break;

    if (task.signal.aborted) {
      task.reject(new DOMException('Aborted', 'AbortError'));
      continue;
    }

    const cached = getCachedThumbnailUrl(task.key);
    if (cached) {
      task.resolve(cached);
      continue;
    }

    const proxy = getActivePdfProxy(task.docId);
    if (!proxy) {
      task.reject(new Error('Document session proxy is not loaded yet.'));
      continue;
    }

    activeRenderCount += 1;
    void renderThumbnailFromProxy(
      proxy,
      task.docId,
      task.pageNumber,
      task.effectiveRotation,
      task.bucket,
      task.signal
    )
      .then((entry) => {
        setCachedEntry(task.key, entry);
        task.resolve(entry);
      })
      .catch((err) => {
        task.reject(err);
      })
      .finally(() => {
        activeRenderCount = Math.max(0, activeRenderCount - 1);
        drainQueue();
      });
  }
}

export function requestWorkspaceThumbnail(params: {
  docId: string;
  pageNumber: number;
  baseRotation: RotationAngle;
  rotationDelta: RotationAngle;
  bucket: ThumbnailWidthBucket;
  signal: AbortSignal;
}): Promise<CachedThumbEntry> {
  const effectiveRotation = normalizeWorkspaceRotation(
    params.baseRotation + params.rotationDelta
  );
  const key = buildThumbnailCacheKey(
    params.docId,
    params.pageNumber,
    effectiveRotation,
    params.bucket
  );

  const cached = getCachedThumbnailUrl(key);
  if (cached) {
    return Promise.resolve(cached);
  }

  const existingPending = pendingRequests.get(key);
  if (existingPending) {
    return existingPending;
  }

  const promise = new Promise<CachedThumbEntry>((resolve, reject) => {
    renderQueue.push({
      key,
      docId: params.docId,
      pageNumber: params.pageNumber,
      effectiveRotation,
      bucket: params.bucket,
      signal: params.signal,
      resolve,
      reject,
    });
    drainQueue();
  }).finally(() => {
    pendingRequests.delete(key);
  });

  pendingRequests.set(key, promise);
  return promise;
}

export async function inspectPdfPageDimensionsFromProxy(
  proxy: PDFDocumentProxy
): Promise<
  Array<{
    pageNumber: number;
    widthPt: number;
    heightPt: number;
    rotation: number;
  }>
> {
  const total = proxy.numPages;
  const results: Array<{
    pageNumber: number;
    widthPt: number;
    heightPt: number;
    rotation: number;
  }> = [];

  for (let p = 1; p <= total; p += 1) {
    const page = await proxy.getPage(p);
    try {
      const vp = page.getViewport({ scale: 1 });
      const baseRotate = normalizeWorkspaceRotation(page.rotate || 0);
      const swapped = baseRotate === 90 || baseRotate === 270;
      results.push({
        pageNumber: p,
        widthPt: swapped ? vp.height : vp.width,
        heightPt: swapped ? vp.width : vp.height,
        rotation: baseRotate,
      });
    } finally {
      try {
        page.cleanup();
      } catch {
        // Ignore cleanup failures
      }
    }
  }
  return results;
}
