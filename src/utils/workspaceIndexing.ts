import type { RotationAngle } from '@/src/types';

/**
 * Centralized 1-based UI page numbering <-> 0-based internal array index utilities.
 * UI displays and accepts 1-based page numbers everywhere.
 */
export function toZeroBasedIndex(pageNumberOneBased: number): number {
  return Math.max(0, Math.trunc(pageNumberOneBased) - 1);
}

export function toOneBasedPageNumber(zeroBasedIndex: number): number {
  return Math.max(1, Math.trunc(zeroBasedIndex) + 1);
}

export function clampOneBasedPage(
  pageNumberOneBased: number,
  totalPages: number
): number {
  if (totalPages <= 0) return 1;
  return Math.min(totalPages, Math.max(1, Math.trunc(pageNumberOneBased)));
}

export function normalizeWorkspaceRotation(degrees: number): RotationAngle {
  const norm = ((Math.round(degrees) % 360) + 360) % 360;
  if (norm === 90 || norm === 180 || norm === 270) return norm;
  if (norm >= 45 && norm < 135) return 90;
  if (norm >= 135 && norm < 225) return 180;
  if (norm >= 225 && norm < 315) return 270;
  return 0;
}

/**
 * Parses human-friendly 1-based page ranges such as "1, 3-5, 8".
 */
export function parseWorkspacePageRanges(
  rawInput: string,
  totalPages: number
): { pageNumbers: number[]; error?: string } {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return { pageNumbers: [], error: 'Enter page numbers or ranges (e.g. 1-3, 5).' };
  }
  if (totalPages <= 0) {
    return { pageNumbers: [], error: 'No pages available in active document.' };
  }

  const seen = new Set<number>();
  const ordered: number[] = [];
  const tokens = trimmed.split(',').map((part) => part.trim()).filter(Boolean);

  for (const token of tokens) {
    if (/^\d+$/.test(token)) {
      const page = Number.parseInt(token, 10);
      if (page < 1 || page > totalPages) {
        return {
          pageNumbers: [],
          error: `Page ${page} is out of bounds (1–${totalPages}).`,
        };
      }
      if (!seen.has(page)) {
        seen.add(page);
        ordered.push(page);
      }
      continue;
    }

    const rangeMatch = token.match(/^(\d+)\s*-\s*(\d+)$/);
    if (!rangeMatch) {
      return {
        pageNumbers: [],
        error: `Invalid range syntax "${token}". Use e.g. 1-4, 7.`,
      };
    }

    const start = Number.parseInt(rangeMatch[1], 10);
    const end = Number.parseInt(rangeMatch[2], 10);
    if (start < 1 || end < 1 || start > totalPages || end > totalPages) {
      return {
        pageNumbers: [],
        error: `Range ${start}-${end} exceeds document pages (1–${totalPages}).`,
      };
    }
    if (start > end) {
      return {
        pageNumbers: [],
        error: `Range ${start}-${end} must start with a smaller page number.`,
      };
    }
    for (let p = start; p <= end; p += 1) {
      if (!seen.has(p)) {
        seen.add(p);
        ordered.push(p);
      }
    }
  }

  return { pageNumbers: ordered };
}

export interface FormattedPageDimensions {
  widthPt: number;
  heightPt: number;
  widthIn: string;
  heightIn: string;
  widthMm: string;
  heightMm: string;
  orientation: 'Portrait' | 'Landscape' | 'Square';
}

export function formatWorkspaceDimensions(
  rawWidthPt: number,
  rawHeightPt: number,
  effectiveRotation: number
): FormattedPageDimensions {
  const safeW = rawWidthPt > 0 ? rawWidthPt : 612;
  const safeH = rawHeightPt > 0 ? rawHeightPt : 792;
  const normRot = normalizeWorkspaceRotation(effectiveRotation);
  const rotated = normRot === 90 || normRot === 270;
  const widthPt = rotated ? safeH : safeW;
  const heightPt = rotated ? safeW : safeH;

  const widthInNum = widthPt / 72;
  const heightInNum = heightPt / 72;
  const widthMmNum = widthInNum * 25.4;
  const heightMmNum = heightInNum * 25.4;

  const orientation: 'Portrait' | 'Landscape' | 'Square' =
    Math.abs(widthPt - heightPt) < 2
      ? 'Square'
      : widthPt > heightPt
        ? 'Landscape'
        : 'Portrait';

  return {
    widthPt: Math.round(widthPt),
    heightPt: Math.round(heightPt),
    widthIn: widthInNum.toFixed(2),
    heightIn: heightInNum.toFixed(2),
    widthMm: widthMmNum.toFixed(0),
    heightMm: heightMmNum.toFixed(0),
    orientation,
  };
}

export function stripPdfExtension(fileName: string): string {
  return fileName.replace(/\.pdf$/i, '').trim() || 'Document';
}

export function buildDefaultWorkspaceExportName(
  docName: string,
  mode: 'selected' | 'extracted' | 'organized'
): string {
  const base = stripPdfExtension(docName);
  switch (mode) {
    case 'selected':
      return `${base}_Selected_Pages.pdf`;
    case 'extracted':
      return `${base}_Extracted.pdf`;
    case 'organized':
    default:
      return `${base}_Organized.pdf`;
  }
}
