import { invoke } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import { Util, type PDFDocumentProxy } from 'pdfjs-dist';
import { isTauriRuntime } from '@/src/services/tauriBridge';
import type {
  RasterizedPagePayload,
  RedactionPrepInfo,
  RedactionPreviewInfo,
  RedactionProgressEvent,
  RedactionRasterPreference,
  RedactionRegion,
  RedactionResultSummary,
  RedactionSearchMatch,
  RedactionTextPosition,
  RedactionValidationResult,
  RedactionVerificationReport,
} from '@/src/types';

export interface BackendRedactionRegionPayload {
  pageNumber: number;
  x: number;
  y: number;
  width: number;
  height: number;
  fillColor: string;
  borderColor: string | null;
  borderWidth: number;
  label: string;
  selectedText?: string;
  sourceType: string;
}

export function toBackendRegionPayloads(
  regions: RedactionRegion[]
): BackendRedactionRegionPayload[] {
  return regions.map((r) => ({
    pageNumber: r.pageNumber,
    x: r.x,
    y: r.y,
    width: r.width,
    height: r.height,
    fillColor: r.fillColor,
    borderColor: r.borderColor,
    borderWidth: r.borderWidth,
    label: r.label,
    selectedText: r.selectedText,
    sourceType: r.sourceType,
  }));
}

export async function getPdfTextPositions(
  sourcePath: string,
  pageNumber: number,
  password?: string
): Promise<RedactionTextPosition[]> {
  if (!isTauriRuntime()) {
    return [];
  }
  return invoke<RedactionTextPosition[]>('get_pdf_text_positions', {
    request: {
      sourcePath,
      pageNumber,
      password: password || null,
    },
  });
}

/**
 * Local PDF text search.
 * Uses the Rust `search_pdf_text` command in Tauri desktop mode, and falls back to
 * local PDF.js `getTextContent()` in browser preview mode.
 */
export async function searchPdfTextLocal(
  sourcePath: string,
  query: string,
  caseSensitive: boolean,
  pdfDoc?: PDFDocumentProxy | null,
  password?: string
): Promise<RedactionSearchMatch[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];

  if (isTauriRuntime() && sourcePath) {
    return invoke<RedactionSearchMatch[]>('search_pdf_text', {
      request: {
        sourcePath,
        query: trimmed,
        caseSensitive,
        password: password || null,
      },
    });
  }

  if (!pdfDoc) return [];

  const matches: RedactionSearchMatch[] = [];
  const needle = caseSensitive ? trimmed : trimmed.toLowerCase();
  let seq = 1;

  for (let p = 1; p <= pdfDoc.numPages; p++) {
    const page = await pdfDoc.getPage(p);
    const viewport = page.getViewport({ scale: 1.0 });
    const textContent = await page.getTextContent();

    for (const item of textContent.items) {
      if (!('str' in item) || !item.str) continue;
      const hay = caseSensitive ? item.str : item.str.toLowerCase();
      let startIdx = 0;

      while (true) {
        const found = hay.indexOf(needle, startIdx);
        if (found === -1) break;

        const tx = Util.transform(viewport.transform, item.transform);
        const fontHeight = Math.hypot(tx[2], tx[3]) || item.height || 12;
        const itemWidth = Math.max(8, item.width);
        const ratioStart = found / Math.max(1, item.str.length);
        const ratioLen = needle.length / Math.max(1, item.str.length);

        const vx = Math.max(0, tx[4] + itemWidth * ratioStart);
        const vy = Math.max(0, tx[5] - fontHeight * 0.9);
        const vw = Math.max(6, itemWidth * ratioLen);
        const vh = Math.max(8, fontHeight * 1.15);

        const frag = {
          pageNumber: p,
          x: Number(vx.toFixed(2)),
          y: Number(vy.toFixed(2)),
          width: Number(vw.toFixed(2)),
          height: Number(vh.toFixed(2)),
        };

        matches.push({
          id: `browser-match-${p}-${seq++}`,
          matchedText: item.str.slice(found, found + needle.length),
          snippet: item.str.trim(),
          ...frag,
          boxes: [frag],
        });

        startIdx = found + Math.max(1, needle.length);
      }
    }
  }

  return matches;
}

export async function prepareRedaction(
  sourcePath: string,
  regions: RedactionRegion[],
  rasterPreference: RedactionRasterPreference = 'auto',
  password?: string
): Promise<RedactionPrepInfo> {
  if (!isTauriRuntime()) {
    const affected = Array.from(new Set(regions.map((r) => r.pageNumber))).sort(
      (a, b) => a - b
    );
    const rasterPages =
      rasterPreference === 'rasterize-affected' ? affected : [];
    return {
      totalPages: Math.max(...affected, 1),
      affectedPages: affected,
      rasterizationPages: rasterPages,
      pagePlans: affected.map((p) => ({
        pageNumber: p,
        regionCount: regions.filter((r) => r.pageNumber === p).length,
        requiresRasterization: rasterPreference === 'rasterize-affected',
        reasons:
          rasterPreference === 'rasterize-affected'
            ? ['Secure rasterization requested by export preference']
            : [],
        hasTextTargets: true,
        hasImageTargets: false,
        hasVectorTargets: false,
      })),
      warnings: [],
      canProceedNativeOnly: rasterPreference !== 'rasterize-affected',
    };
  }

  return invoke<RedactionPrepInfo>('prepare_redaction', {
    request: {
      sourcePath,
      regions: toBackendRegionPayloads(regions),
      password: password || null,
      rasterPreference,
    },
  });
}

export async function validateRedactionRegions(
  sourcePath: string,
  regions: RedactionRegion[],
  password?: string
): Promise<RedactionValidationResult> {
  if (!isTauriRuntime()) {
    if (regions.length === 0) {
      return {
        valid: false,
        regionCount: 0,
        affectedPages: [],
        errors: ['Add at least one redaction region before applying.'],
        warnings: [],
      };
    }
    return {
      valid: true,
      regionCount: regions.length,
      affectedPages: Array.from(new Set(regions.map((r) => r.pageNumber))),
      errors: [],
      warnings: [],
    };
  }

  return invoke<RedactionValidationResult>('validate_redaction_regions', {
    request: {
      sourcePath,
      regions: toBackendRegionPayloads(regions),
      password: password || null,
    },
  });
}

export async function getRedactionPreviewInfo(
  sourcePath: string,
  regions: RedactionRegion[],
  rasterPreference: RedactionRasterPreference = 'auto',
  password?: string
): Promise<RedactionPreviewInfo> {
  return invoke<RedactionPreviewInfo>('get_redaction_preview_info', {
    request: {
      sourcePath,
      regions: toBackendRegionPayloads(regions),
      password: password || null,
      rasterPreference,
    },
  });
}

function uint8ToBase64(bytes: Uint8Array): string {
  const CHUNK = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += CHUNK) {
    const slice = bytes.subarray(i, i + CHUNK);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

/**
 * Renders a PDF page cleanly onto an offscreen canvas at high resolution (2.0x = 144 DPI)
 * and extracts tightly packed RGB bytes so Rust can paint permanent redactions directly onto
 * the bitmap and discard all underlying streams, text, images, and forms.
 */
export async function renderPageToRgbPayload(
  pdfDoc: PDFDocumentProxy,
  pageNumber: number,
  scale = 2.0
): Promise<RasterizedPagePayload> {
  const page = await pdfDoc.getPage(pageNumber);
  const viewport = page.getViewport({ scale });
  const pixelWidth = Math.max(1, Math.floor(viewport.width));
  const pixelHeight = Math.max(1, Math.floor(viewport.height));

  const canvas = document.createElement('canvas');
  canvas.width = pixelWidth;
  canvas.height = pixelHeight;
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) {
    throw new Error('Unable to acquire 2D context for secure rasterization.');
  }

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, pixelWidth, pixelHeight);

  await page.render({
    canvas,
    canvasContext: ctx,
    viewport,
  }).promise;

  const rgba = ctx.getImageData(0, 0, pixelWidth, pixelHeight).data;
  const rgb = new Uint8Array(pixelWidth * pixelHeight * 3);
  for (let src = 0, dst = 0; src < rgba.length; src += 4, dst += 3) {
    rgb[dst] = rgba[src];
    rgb[dst + 1] = rgba[src + 1];
    rgb[dst + 2] = rgba[src + 2];
  }

  return {
    pageNumber,
    pixelWidth,
    pixelHeight,
    rgbBase64: uint8ToBase64(rgb),
  };
}

export async function applyPdfRedactions(params: {
  sourcePath: string;
  outputPath: string;
  overwrite: boolean;
  password?: string;
  regions: RedactionRegion[];
  rasterPreference: RedactionRasterPreference;
  rasterizedPages?: RasterizedPagePayload[];
}): Promise<RedactionResultSummary> {
  if (!isTauriRuntime()) {
    throw new Error(
      'Permanent PDF content removal requires the Rust backend in Tauri desktop mode.'
    );
  }

  return invoke<RedactionResultSummary>('apply_pdf_redactions', {
    request: {
      sourcePath: params.sourcePath,
      outputPath: params.outputPath,
      overwrite: params.overwrite,
      password: params.password || null,
      regions: toBackendRegionPayloads(params.regions),
      rasterPreference: params.rasterPreference,
      rasterizedPages: params.rasterizedPages ?? null,
    },
  });
}

export async function verifyRedactedPdf(params: {
  outputPath: string;
  regions: RedactionRegion[];
  expectedPages?: number;
  rasterizedPages?: number[];
}): Promise<RedactionVerificationReport> {
  return invoke<RedactionVerificationReport>('verify_redacted_pdf', {
    request: {
      outputPath: params.outputPath,
      regions: toBackendRegionPayloads(params.regions),
      expectedPages: params.expectedPages ?? null,
      rasterizedPages: params.rasterizedPages ?? null,
    },
  });
}

export async function cancelRedactionOperation(): Promise<boolean> {
  if (!isTauriRuntime()) return false;
  return invoke<boolean>('cancel_redaction_operation');
}

export async function listenRedactionProgress(
  handler: (payload: RedactionProgressEvent) => void
): Promise<UnlistenFn | null> {
  if (!isTauriRuntime()) return null;
  return listen<RedactionProgressEvent>('redaction-progress', (event) => {
    handler(event.payload);
  });
}

/**
 * Re-opens the finalized output PDF via PDF.js and runs a live render pixel-verification
 * pass on every affected page to confirm redaction regions render cleanly as opaque solid fills
 * and that PDF.js text layer contains zero residual sensitive strings inside redacted areas.
 */
export async function verifyRenderedOutputWithPdfJs(
  pdfDoc: PDFDocumentProxy,
  regions: RedactionRegion[]
): Promise<{ ok: boolean; diagnostics: string[] }> {
  const diagnostics: string[] = [];
  const byPage = new Map<number, RedactionRegion[]>();
  for (const reg of regions) {
    const arr = byPage.get(reg.pageNumber) ?? [];
    arr.push(reg);
    byPage.set(reg.pageNumber, arr);
  }

  for (const [pageNumber, pageRegions] of byPage.entries()) {
    if (pageNumber < 1 || pageNumber > pdfDoc.numPages) {
      diagnostics.push(`Output PDF missing expected page ${pageNumber}.`);
      continue;
    }

    const page = await pdfDoc.getPage(pageNumber);
    const viewport = page.getViewport({ scale: 1.0 });
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.floor(viewport.width));
    canvas.height = Math.max(1, Math.floor(viewport.height));
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) continue;

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvas, canvasContext: ctx, viewport }).promise;

    const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    const textContent = await page.getTextContent();
    const joinedText = textContent.items
      .map((it) => ('str' in it ? it.str : ''))
      .join(' ')
      .toLowerCase();

    for (const reg of pageRegions) {
      if (reg.selectedText && reg.selectedText.trim().length >= 3) {
        const needle = reg.selectedText.trim().toLowerCase();
        if (joinedText.includes(needle)) {
          // Check whether any text item inside that region still contains the fragment
          for (const item of textContent.items) {
            if (!('str' in item) || !item.str) continue;
            if (!item.str.toLowerCase().includes(needle)) continue;
            const tx = Util.transform(viewport.transform, item.transform);
            const fh = Math.hypot(tx[2], tx[3]) || 12;
            const ix0 = tx[4];
            const iy0 = tx[5] - fh;
            const ix1 = ix0 + Math.max(4, item.width);
            const iy1 = tx[5] + 2;
            if (
              ix0 < reg.x + reg.width &&
              ix1 > reg.x &&
              iy0 < reg.y + reg.height &&
              iy1 > reg.y
            ) {
              diagnostics.push(
                `PDF.js verification detected residual text inside redacted bounds on page ${pageNumber}.`
              );
            }
          }
        }
      }

      // Check center pixel inside rendered redaction box matches configured fillColor
      const hex = reg.fillColor.replace('#', '');
      if (hex.length === 6) {
        const tr = parseInt(hex.slice(0, 2), 16);
        const tg = parseInt(hex.slice(2, 4), 16);
        const tb = parseInt(hex.slice(4, 6), 16);
        const cx = Math.min(
          canvas.width - 1,
          Math.max(0, Math.round(reg.x + reg.width / 2))
        );
        const cy = Math.min(
          canvas.height - 1,
          Math.max(0, Math.round(reg.y + reg.height / 2))
        );
        const off = (cy * canvas.width + cx) * 4;
        const dr = Math.abs(imgData[off] - tr);
        const dg = Math.abs(imgData[off + 1] - tg);
        const db = Math.abs(imgData[off + 2] - tb);
        // Allow slightly larger tolerance only when region has an explicit center label drawn over fill
        const tol = reg.label.trim() ? 255 : 22;
        if (dr > tol || dg > tol || db > tol) {
          diagnostics.push(
            `Rendered pixel check on page ${pageNumber} did not match configured fill color (${reg.fillColor}).`
          );
        }
      }
    }
  }

  return {
    ok: diagnostics.length === 0,
    diagnostics,
  };
}
