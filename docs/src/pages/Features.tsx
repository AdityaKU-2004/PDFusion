import { Link } from 'react-router-dom';
import { DocLayout } from '@/components/DocLayout';

const FEATURE_MATRIX = [
  {
    tool: 'Merge PDFs',
    path: '/features/merge',
    engine: 'Rust (lopdf)',
    gs: 'No',
    summary: 'Combine multiple PDFs, select/reorder/repeat pages, validate output.',
  },
  {
    tool: 'Split PDFs',
    path: '/features/split',
    engine: 'Rust (lopdf)',
    gs: 'No',
    summary: 'Extract pages or split by ranges, every page, interval, or equal groups.',
  },
  {
    tool: 'Organize PDF',
    path: '/features/organize',
    engine: 'Rust (lopdf)',
    gs: 'No',
    summary: 'Visual reorder, rotate, duplicate, delete, undo/redo.',
  },
  {
    tool: 'Permanent Redaction',
    path: '/features/redact',
    engine: 'Rust (lopdf)',
    gs: 'No',
    summary: 'Stream-level text, vector, and image scrub with post-write verification.',
  },
  {
    tool: 'PDF Compression',
    path: '/features/compress',
    engine: 'Ghostscript',
    gs: 'Yes (>= 9.50)',
    summary: 'Lossless, Low, Balanced, High, Maximum, and Custom presets.',
  },
  {
    tool: 'Metadata & Sanitization',
    path: '/features/metadata',
    engine: 'Rust (lopdf)',
    gs: 'No',
    summary: 'Info/XMP editing, security inspection, attachment/script checks, sanitize.',
  },
  {
    tool: 'Multi-Document Workspace',
    path: '/features/workspace',
    engine: 'Rust + PDF.js',
    gs: 'No',
    summary: 'Side-by-side assembly, cross-document copy/move, crash recovery.',
  },
  {
    tool: 'Flatten PDF',
    path: '/features/flatten',
    engine: 'lopdf / Ghostscript',
    gs: 'Print mode only',
    summary: 'Native interactive flatten or Ghostscript print-flatten.',
  },
  {
    tool: 'History & Export Queue',
    path: '/features/history',
    engine: 'Local store + Rust',
    gs: 'No',
    summary: 'Unified export queue, searchable logs, CSV/JSON export.',
  },
];

export function Features() {
  return (
    <DocLayout>
      <p>
        Every capability listed below exists in the PDFusion <code>v1.0.0</code> desktop application. Core structural PDF operations run directly in the bundled Rust <code>lopdf</code> backend; only OCR-free compression and the optional print-flatten mode invoke system Ghostscript.
      </p>

      <div className="my-6 overflow-x-auto rounded-xl border border-[var(--docs-border)]">
        <table className="w-full border-collapse text-left text-sm">
          <thead className="border-b border-[var(--docs-border)] bg-[var(--docs-elevated)] text-xs font-semibold text-[var(--docs-text)]">
            <tr>
              <th className="px-4 py-3">Tool</th>
              <th className="px-4 py-3">Engine</th>
              <th className="px-4 py-3">Ghostscript?</th>
              <th className="px-4 py-3">Summary</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--docs-border)]">
            {FEATURE_MATRIX.map((row) => (
              <tr key={row.tool} className="hover:bg-[var(--docs-elevated)]/50">
                <td className="px-4 py-3 font-medium whitespace-nowrap">
                  <Link to={row.path} className="text-[var(--docs-accent)] hover:underline">
                    {row.tool}
                  </Link>
                </td>
                <td className="px-4 py-3 font-mono text-xs text-[var(--docs-text-secondary)] whitespace-nowrap">
                  {row.engine}
                </td>
                <td className="px-4 py-3 text-xs text-[var(--docs-text-secondary)] whitespace-nowrap">
                  {row.gs}
                </td>
                <td className="px-4 py-3 text-[var(--docs-text-secondary)]">{row.summary}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <section className="space-y-3">
        <h2 className="text-xl font-semibold text-[var(--docs-text)]">Also included in the desktop app</h2>
        <ul className="list-disc space-y-1.5 pl-6">
          <li><strong>Document Viewer (<code>/viewer</code>)</strong> — Local PDF.js canvas rendering, page thumbnail navigation, zoom controls, metadata summary, and session-only encrypted PDF unlock.</li>
          <li><strong>Settings &amp; Diagnostics (<code>/settings</code>)</strong> — Light/dark theme, default export directory, temporary file retention/cleanup, thumbnail cache control, and sanitized diagnostic export.</li>
          <li><strong>About &amp; System Status (<code>/about</code>)</strong> — Runtime details, version identifier, and built-in architecture/live-workflow SVG diagrams.</li>
        </ul>
      </section>
    </DocLayout>
  );
}
