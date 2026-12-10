import type { PDFDocumentProxy } from 'pdfjs-dist';
import type { PdfMetadata } from '@/src/types';

function cleanString(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * Parses PDF date strings like "D:20261206164000-08'00'" into readable localized timestamps.
 */
export function formatPdfDate(raw: unknown): string | null {
  const str = cleanString(raw);
  if (!str) return null;

  const match = str.match(
    /^(?:D:)?(\d{4})(\d{2})?(\d{2})?(\d{2})?(\d{2})?(\d{2})?/
  );
  if (!match) return str;

  const year = Number(match[1]);
  const month = Number(match[2] ?? '01') - 1;
  const day = Number(match[3] ?? '01');
  const hour = Number(match[4] ?? '00');
  const minute = Number(match[5] ?? '00');
  const second = Number(match[6] ?? '00');

  const date = new Date(year, month, day, hour, minute, second);
  if (Number.isNaN(date.getTime())) return str;

  return new Intl.DateTimeFormat('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export const EMPTY_PDF_METADATA: PdfMetadata = {
  title: null,
  author: null,
  subject: null,
  creator: null,
  producer: null,
  creationDate: null,
  modificationDate: null,
  pdfVersion: null,
};

export async function extractPdfMetadata(
  pdfDoc: PDFDocumentProxy
): Promise<PdfMetadata> {
  try {
    const { info } = await pdfDoc.getMetadata();
    const record = (info ?? {}) as Record<string, unknown>;

    return {
      title: cleanString(record.Title),
      author: cleanString(record.Author),
      subject: cleanString(record.Subject),
      creator: cleanString(record.Creator),
      producer: cleanString(record.Producer),
      creationDate: formatPdfDate(record.CreationDate),
      modificationDate: formatPdfDate(record.ModDate),
      pdfVersion: cleanString(record.PDFFormatVersion),
    };
  } catch {
    return { ...EMPTY_PDF_METADATA };
  }
}
