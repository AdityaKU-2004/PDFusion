import type { PageViewport } from 'pdfjs-dist';

/**
 * Coordinate convention shared between PDFusion frontend & Rust backend:
 *
 * 1. Screen / DOM coordinates: origin at top-left of the rendered canvas/overlay CSS box,
 *    in CSS pixels (affected by zoom `scale`, never inflated by `devicePixelRatio`).
 * 2. Visual PDF points (`visualWidth x visualHeight`): origin at top-left of the visible
 *    page (CropBox after applying page `/Rotate` clockwise degrees) at `scale = 1.0`.
 *    Units = PDF points (1/72 inch).
 * 3. PDF User Space: raw unrotated PDF coordinates (bottom-left origin, `[x0, y0]` inside
 *    MediaBox/CropBox). Rust `pdf_coordinates.rs` converts between Visual PDF points and
 *    PDF User Space cleanly across 0/90/180/270 rotations and CropBox offsets.
 */

export interface VisualRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function clampVisualRect(
  rect: VisualRect,
  pageVisualWidth: number,
  pageVisualHeight: number,
  minSize = 2
): VisualRect {
  const rawX0 = Math.max(0, Math.min(pageVisualWidth, rect.x));
  const rawY0 = Math.max(0, Math.min(pageVisualHeight, rect.y));
  const rawX1 = Math.max(0, Math.min(pageVisualWidth, rect.x + rect.width));
  const rawY1 = Math.max(0, Math.min(pageVisualHeight, rect.y + rect.height));

  const x = Math.min(rawX0, rawX1);
  const y = Math.min(rawY0, rawY1);
  const width = Math.max(minSize, Math.min(pageVisualWidth - x, Math.abs(rawX1 - rawX0)));
  const height = Math.max(minSize, Math.min(pageVisualHeight - y, Math.abs(rawY1 - rawY0)));

  return {
    x: Number(x.toFixed(2)),
    y: Number(y.toFixed(2)),
    width: Number(width.toFixed(2)),
    height: Number(height.toFixed(2)),
  };
}

/**
 * Converts a rectangle drawn in CSS pixels on the PDF overlay (`scale`) into
 * zoom-independent visual PDF points (scale 1.0).
 */
export function screenRectToVisualPoints(
  screenRect: VisualRect,
  scale: number,
  pageVisualWidth: number,
  pageVisualHeight: number
): VisualRect {
  const safeScale = Math.max(0.05, scale);
  return clampVisualRect(
    {
      x: screenRect.x / safeScale,
      y: screenRect.y / safeScale,
      width: screenRect.width / safeScale,
      height: screenRect.height / safeScale,
    },
    pageVisualWidth,
    pageVisualHeight
  );
}

/**
 * Converts zoom-independent visual PDF points into screen CSS pixels for display at `scale`.
 */
export function visualPointsToScreenRect(
  visualRect: VisualRect,
  scale: number
): VisualRect {
  const safeScale = Math.max(0.05, scale);
  return {
    x: visualRect.x * safeScale,
    y: visualRect.y * safeScale,
    width: visualRect.width * safeScale,
    height: visualRect.height * safeScale,
  };
}

/**
 * Maps a DOM `DOMRect` (from `Range.getClientRects()`) relative to the overlay element's
 * `getBoundingClientRect()` into visual PDF points using either `viewport` or CSS dimensions.
 */
export function clientDomRectToVisualPoints(
  clientRect: DOMRect,
  containerRect: DOMRect,
  viewport: PageViewport
): VisualRect | null {
  if (clientRect.width < 1 || clientRect.height < 1 || containerRect.width <= 0 || containerRect.height <= 0) {
    return null;
  }

  // Normalize against rendered DOM container dimensions so browser zoom & DPR never skew mapping
  const relLeft = clientRect.left - containerRect.left;
  const relTop = clientRect.top - containerRect.top;
  const relRight = clientRect.right - containerRect.left;
  const relBottom = clientRect.bottom - containerRect.top;

  const baseWidth = viewport.width / viewport.scale;
  const baseHeight = viewport.height / viewport.scale;

  const scaleX = baseWidth / containerRect.width;
  const scaleY = baseHeight / containerRect.height;

  const x = Math.max(0, relLeft * scaleX);
  const y = Math.max(0, relTop * scaleY);
  const width = Math.max(2, (relRight - relLeft) * scaleX);
  const height = Math.max(2, (relBottom - relTop) * scaleY);

  return clampVisualRect({ x, y, width, height }, baseWidth, baseHeight);
}

/**
 * Merges horizontally adjacent / same-line selection fragments from `Range.getClientRects()`
 * into clean line-level boxes so wrapped multi-line selections do not create tiny per-word rects.
 */
export function mergeLineRects(rects: VisualRect[]): VisualRect[] {
  if (rects.length <= 1) return rects;

  const sorted = [...rects].sort((a, b) => a.y - b.y || a.x - b.x);
  const merged: VisualRect[] = [];

  for (const rect of sorted) {
    const last = merged[merged.length - 1];
    if (!last) {
      merged.push({ ...rect });
      continue;
    }

    const verticalOverlap =
      Math.min(last.y + last.height, rect.y + rect.height) -
      Math.max(last.y, rect.y);
    const minHeight = Math.min(last.height, rect.height);
    const sameLine = verticalOverlap >= minHeight * 0.45;
    const horizontalGap = rect.x - (last.x + last.width);

    if (sameLine && horizontalGap <= 28 && rect.x + rect.width >= last.x - 10) {
      const minX = Math.min(last.x, rect.x);
      const minY = Math.min(last.y, rect.y);
      const maxX = Math.max(last.x + last.width, rect.x + rect.width);
      const maxY = Math.max(last.y + last.height, rect.y + rect.height);
      last.x = Number(minX.toFixed(2));
      last.y = Number(minY.toFixed(2));
      last.width = Number((maxX - minX).toFixed(2));
      last.height = Number((maxY - minY).toFixed(2));
    } else {
      merged.push({ ...rect });
    }
  }

  return merged;
}
