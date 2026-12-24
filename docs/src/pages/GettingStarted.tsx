import { Link } from 'react-router-dom';
import { Callout } from '@/components/Callout';
import { DocLayout } from '@/components/DocLayout';

export function GettingStarted() {
  return (
    <DocLayout>
      <section className="space-y-3">
        <h2 className="text-xl font-semibold text-[var(--docs-text)]">What is PDFusion?</h2>
        <p>
          PDFusion is an offline-first Linux desktop PDF toolkit built with Tauri 2, Rust (<code>lopdf</code> 0.34), React 19, TypeScript, and PDF.js. It replaces browser-based PDF converters for users who need to merge, split, organize, permanently redact, flatten, inspect metadata, sanitize, and compress PDF files without uploading documents to external servers.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-xl font-semibold text-[var(--docs-text)]">Who should use it?</h2>
        <ul className="list-disc space-y-1.5 pl-6">
          <li><strong>Privacy-conscious individuals</strong> handling contracts, tax records, IDs, or medical forms on Linux.</li>
          <li><strong>Legal, finance, and operations teams</strong> that need verifiable permanent redaction instead of visual black rectangles.</li>
          <li><strong>Developers and Linux desktop users</strong> who prefer a lightweight native <code>.deb</code> utility over heavy office suites or cloud services.</li>
        </ul>
      </section>

      <section className="space-y-3">
        <h2 className="text-xl font-semibold text-[var(--docs-text)]">Application interface</h2>
        <p>
          The desktop shell uses a sidebar with dedicated workspaces for every PDF operation, a top bar for navigation and status, and light/dark theme support:
        </p>
        <ul className="list-disc space-y-1.5 pl-6">
          <li><strong>Dashboard (<code>/</code>)</strong> — Import local PDFs via native dialog or drag-and-drop, manage recent files, and jump to tools.</li>
          <li><strong>Multi-Document Workspace (<code>/workspace</code>)</strong> — Work across multiple open PDFs at once with drag-and-drop assembly.</li>
          <li><strong>Viewer (<code>/viewer</code>)</strong> — Render pages locally on canvas using PDF.js with thumbnails, zoom, and session-only password unlock.</li>
          <li><strong>Dedicated Tool Views</strong> — Merge, Split, Organize, Redact, Compress, Metadata &amp; Security, and Flatten.</li>
          <li><strong>History, Settings &amp; About</strong> — Operation logs, export queue, default folder preferences, temp-file cleanup, and Ghostscript status.</li>
        </ul>
      </section>

      <section className="space-y-3">
        <h2 className="text-xl font-semibold text-[var(--docs-text)]">Typical workflow</h2>
        <ol className="list-decimal space-y-1.5 pl-6">
          <li>Import one or more local <code>.pdf</code> files (or pick them from the Recent list).</li>
          <li>If a file is encrypted, unlock it with its password for the active session. Passwords are not logged to error reports.</li>
          <li>Preview pages via PDF.js and configure your operation (order, ranges, redaction boxes, preset, or metadata changes).</li>
          <li>Choose a new destination file path and export. PDFusion writes to a temporary file first, validates the output structure, and moves it into place only when verification succeeds.</li>
          <li>Track the result in <Link to="/features/history" className="text-[var(--docs-accent)] underline">History</Link>.</li>
        </ol>
      </section>

      <Callout variant="info" title="Important current limitations">
        <ul className="list-disc space-y-1 pl-5">
          <li>Target platform is Linux (<code>x86_64</code> / <code>amd64</code> Debian/Ubuntu distributions). Windows and macOS installers are not configured.</li>
          <li>PDF compression and Ghostscript print-flattening require system Ghostscript (<code>gs &gt;= 9.50</code>) to be installed separately.</li>
          <li>OCR (text recognition on scanned PDFs) is not included; compression is explicitly OCR-free.</li>
          <li>Digital signature creation is not supported, and modifying signed PDFs invalidates existing cryptographic signatures.</li>
        </ul>
      </Callout>

      <div className="mt-8 rounded-xl border border-[var(--docs-border)] bg-[var(--docs-elevated)] p-4">
        <p className="text-sm text-[var(--docs-text-secondary)]">
          Next: follow the{' '}
          <Link to="/installation" className="font-semibold text-[var(--docs-accent)] hover:underline">
            Installation guide
          </Link>{' '}
          to install the Debian package on Ubuntu or Debian.
        </p>
      </div>
    </DocLayout>
  );
}
