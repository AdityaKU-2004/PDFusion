import type { SplitMode, SplitOutputGroup } from '@/src/types';

export interface ParsedRangeToken {
  label: string;
  pages: number[];
}

export interface FrontendRangeParseResult {
  valid: boolean;
  groups: ParsedRangeToken[];
  duplicates: number[];
  error: string | null;
  warning: string | null;
}

export function stripPdfExtension(name: string): string {
  return name.replace(/\.pdf$/i, '').trim() || 'Document';
}

export function padNumber(n: number, width = 3): string {
  return String(n).padStart(width, '0');
}

export function normalizePdfFilename(name: string): string {
  const cleaned = name.trim().replace(/[\\/:*?"<>|]/g, '_');
  if (!cleaned) return 'PDFusion_Output.pdf';
  return cleaned.toLowerCase().endsWith('.pdf') ? cleaned : `${cleaned}.pdf`;
}

/**
 * Parses 1-based comma-separated page ranges (e.g., "1-5, 8-12, 15") for live preview.
 * Authoritative validation and parsing are performed again in Rust (`page_range_parser.rs`).
 */
export function parseFrontendPageRanges(
  rawInput: string,
  totalPages: number,
  preserveEnteredOrder: boolean
): FrontendRangeParseResult {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return {
      valid: false,
      groups: [],
      duplicates: [],
      error: 'Enter one or more page numbers or ranges (for example: 1-5, 8-12, 15).',
      warning: null,
    };
  }

  if (totalPages <= 0) {
    return {
      valid: false,
      groups: [],
      duplicates: [],
      error: 'Source document has no readable pages.',
      warning: null,
    };
  }

  const tokens = trimmed.split(',').map((t) => t.trim());
  if (tokens.some((t) => t.length === 0)) {
    return {
      valid: false,
      groups: [],
      duplicates: [],
      error: 'Remove empty commas in the page range expression.',
      warning: null,
    };
  }

  const seen = new Set<number>();
  const duplicateSet = new Set<number>();
  const rawGroups: ParsedRangeToken[] = [];

  for (const token of tokens) {
    if (token.includes('-')) {
      const parts = token.split('-').map((p) => p.trim());
      if (parts.length !== 2 || !/^\d+$/.test(parts[0]) || !/^\d+$/.test(parts[1])) {
        return {
          valid: false,
          groups: [],
          duplicates: [],
          error: `Malformed page range "${token}". Use start-end like 1-5.`,
          warning: null,
        };
      }
      const start = Number(parts[0]);
      const end = Number(parts[1]);
      if (start <= 0 || end <= 0) {
        return {
          valid: false,
          groups: [],
          duplicates: [],
          error: `Page numbers must start at 1 (invalid range "${token}").`,
          warning: null,
        };
      }
      if (start > end) {
        return {
          valid: false,
          groups: [],
          duplicates: [],
          error: `Reversed range "${token}": start page (${start}) cannot exceed end page (${end}).`,
          warning: null,
        };
      }
      if (end > totalPages) {
        return {
          valid: false,
          groups: [],
          duplicates: [],
          error: `Range "${token}" exceeds the document's ${totalPages} pages.`,
          warning: null,
        };
      }

      const pages: number[] = [];
      for (let p = start; p <= end; p++) {
        if (seen.has(p)) duplicateSet.add(p);
        seen.add(p);
        pages.push(p);
      }
      rawGroups.push({ label: token, pages });
    } else {
      if (!/^\d+$/.test(token)) {
        return {
          valid: false,
          groups: [],
          duplicates: [],
          error: `Invalid page number "${token}". Only positive integers and ranges are allowed.`,
          warning: null,
        };
      }
      const page = Number(token);
      if (page <= 0) {
        return {
          valid: false,
          groups: [],
          duplicates: [],
          error: `Page numbers must be 1 or higher (invalid "${token}").`,
          warning: null,
        };
      }
      if (page > totalPages) {
        return {
          valid: false,
          groups: [],
          duplicates: [],
          error: `Page ${page} exceeds the document's ${totalPages} pages.`,
          warning: null,
        };
      }
      if (seen.has(page)) duplicateSet.add(page);
      seen.add(page);
      rawGroups.push({ label: token, pages: [page] });
    }
  }

  const duplicates = Array.from(duplicateSet).sort((a, b) => a - b);
  const warning =
    duplicates.length > 0
      ? `Duplicate page references detected: ${duplicates.join(', ')}. Each part retains its own copy.`
      : null;

  const finalGroups = preserveEnteredOrder
    ? rawGroups
    : [...rawGroups].sort((a, b) => a.pages[0] - b.pages[0]);

  return {
    valid: true,
    groups: finalGroups,
    duplicates,
    error: null,
    warning,
  };
}

export interface BuildGroupsParams {
  mode: SplitMode;
  totalPages: number;
  selectedPages: number[];
  pageRangesInput: string;
  preserveRangeOrder: boolean;
  splitInterval: number;
  groupCount: number;
  filenamePrefix: string;
  customExtractedName: string;
}

export interface BuildGroupsOutcome {
  groups: SplitOutputGroup[];
  error: string | null;
  warning: string | null;
}

export function buildSplitOutputGroups(params: BuildGroupsParams): BuildGroupsOutcome {
  const {
    mode,
    totalPages,
    selectedPages,
    pageRangesInput,
    preserveRangeOrder,
    splitInterval,
    groupCount,
    filenamePrefix,
    customExtractedName,
  } = params;

  if (totalPages <= 0) {
    return { groups: [], error: null, warning: null };
  }

  const cleanPrefix = filenamePrefix.trim() || 'PDFusion';

  if (mode === 'selected') {
    const validSelected = selectedPages.filter((p) => p >= 1 && p <= totalPages);
    if (validSelected.length === 0) {
      return {
        groups: [],
        error: 'Select at least one page from the thumbnail grid to extract.',
        warning: null,
      };
    }

    const name = normalizePdfFilename(
      customExtractedName.trim() || `${cleanPrefix}_Extracted.pdf`
    );

    return {
      groups: [
        {
          id: 'group-extracted-1',
          name,
          pages: validSelected,
          selected: true,
        },
      ],
      error: null,
      warning: null,
    };
  }

  if (mode === 'ranges') {
    const parsed = parseFrontendPageRanges(
      pageRangesInput,
      totalPages,
      preserveRangeOrder
    );
    if (!parsed.valid) {
      return { groups: [], error: parsed.error, warning: parsed.warning };
    }

    const groups: SplitOutputGroup[] = parsed.groups.map((g, idx) => ({
      id: `group-range-${idx + 1}`,
      name: normalizePdfFilename(`${cleanPrefix}_Part_${padNumber(idx + 1, 3)}.pdf`),
      pages: g.pages,
      selected: true,
    }));

    return { groups, error: null, warning: parsed.warning };
  }

  if (mode === 'every-page') {
    const groups: SplitOutputGroup[] = [];
    for (let p = 1; p <= totalPages; p++) {
      groups.push({
        id: `group-page-${p}`,
        name: normalizePdfFilename(`${cleanPrefix}_Page_${padNumber(p, 3)}.pdf`),
        pages: [p],
        selected: true,
      });
    }
    return { groups, error: null, warning: null };
  }

  if (mode === 'interval') {
    const interval = Math.floor(splitInterval);
    if (!Number.isFinite(interval) || interval < 1) {
      return {
        groups: [],
        error: 'Interval must be at least 1 page per part.',
        warning: null,
      };
    }
    if (interval > totalPages) {
      return {
        groups: [
          {
            id: 'group-interval-1',
            name: normalizePdfFilename(`${cleanPrefix}_Part_001.pdf`),
            pages: Array.from({ length: totalPages }, (_, i) => i + 1),
            selected: true,
          },
        ],
        error: null,
        warning: `Interval (${interval}) exceeds total pages (${totalPages}); 1 part will be generated.`,
      };
    }

    const groups: SplitOutputGroup[] = [];
    let partIndex = 1;
    for (let start = 1; start <= totalPages; start += interval) {
      const end = Math.min(totalPages, start + interval - 1);
      const pages: number[] = [];
      for (let p = start; p <= end; p++) pages.push(p);
      groups.push({
        id: `group-interval-${partIndex}`,
        name: normalizePdfFilename(`${cleanPrefix}_Part_${padNumber(partIndex, 3)}.pdf`),
        pages,
        selected: true,
      });
      partIndex += 1;
    }

    const hasIncompleteFinal = totalPages % interval !== 0;
    return {
      groups,
      error: null,
      warning: hasIncompleteFinal
        ? `Final part contains ${totalPages % interval} remaining ${
            totalPages % interval === 1 ? 'page' : 'pages'
          }.`
        : null,
    };
  }

  // equal-groups
  const count = Math.floor(groupCount);
  if (!Number.isFinite(count) || count < 1) {
    return {
      groups: [],
      error: 'Number of groups must be at least 1.',
      warning: null,
    };
  }
  const effectiveGroups = Math.min(count, totalPages);
  const baseSize = Math.floor(totalPages / effectiveGroups);
  const remainder = totalPages % effectiveGroups;

  const groups: SplitOutputGroup[] = [];
  let cursor = 1;
  for (let i = 0; i < effectiveGroups; i++) {
    const size = baseSize + (i < remainder ? 1 : 0);
    const pages: number[] = [];
    for (let k = 0; k < size; k++) {
      pages.push(cursor++);
    }
    groups.push({
      id: `group-equal-${i + 1}`,
      name: normalizePdfFilename(`${cleanPrefix}_Part_${padNumber(i + 1, 3)}.pdf`),
      pages,
      selected: true,
    });
  }

  return {
    groups,
    error: null,
    warning:
      count > totalPages
        ? `Requested ${count} groups for ${totalPages} pages; adjusted to ${effectiveGroups} groups of 1 page each.`
        : remainder > 0
          ? `Distributed ${remainder} remainder ${
              remainder === 1 ? 'page' : 'pages'
            } evenly across the first ${remainder} ${
              remainder === 1 ? 'group' : 'groups'
            }.`
          : null,
  };
}
