import { CodeBlock } from '@/components/CodeBlock';
import { DocLayout } from '@/components/DocLayout';

export function Troubleshooting() {
  return (
    <DocLayout>
      <p>
        Use the diagnostic checks below to resolve common installation, launch, Ghostscript, and document-processing issues on Ubuntu and Debian Linux.
      </p>

      <section className="space-y-3">
        <h2 className="text-xl font-semibold text-[var(--docs-text)]">Debian installation or missing system libraries</h2>
        <p>
          If <code>dpkg -i</code> reports missing dependencies (such as <code>libwebkit2gtk-4.1</code> or <code>libgtk-3</code>), resolve them with <code>apt</code>:
        </p>
        <CodeBlock
          code={`sudo apt-get update
sudo apt-get install -f
dpkg -s pdfusion | grep -E "Status|Version|Architecture"`}
        />
        <p className="text-sm text-[var(--docs-text-secondary)]">
          If <code>libwebkit2gtk-4.1</code> cannot be found at all, verify you are running Ubuntu 22.04+ or Debian 12+: <code>lsb_release -a</code>.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-xl font-semibold text-[var(--docs-text)]">Application does not launch</h2>
        <p>Run PDFusion directly from a terminal to see any missing library or display-server errors:</p>
        <CodeBlock
          code={`which pdfusion
pdfusion
ldd /usr/bin/pdfusion | grep "not found"`}
        />
      </section>

      <section className="space-y-3">
        <h2 className="text-xl font-semibold text-[var(--docs-text)]">Ghostscript not installed or compression fails</h2>
        <p>Check the installed Ghostscript version:</p>
        <CodeBlock
          code={`which gs
gs --version`}
        />
        <p>
          PDFusion recommends Ghostscript <code>9.50</code> or newer. Install or upgrade it with <code>sudo apt-get update &amp;&amp; sudo apt-get install -y ghostscript</code>. If compression fails on a specific file, confirm the source PDF is unlocked and writable output space is available.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-xl font-semibold text-[var(--docs-text)]">Invalid PDF, password-protected PDF, or merge/split errors</h2>
        <ul className="list-disc space-y-1.5 pl-6">
          <li><strong>Unsupported file type</strong> — Only files with a valid <code>.pdf</code> extension and PDF header can be imported.</li>
          <li><strong>Encrypted PDF</strong> — Enter the document password when prompted so PDFusion can unlock it for the session.</li>
          <li><strong>Out-of-range page numbers</strong> — Double-check that split ranges use 1-based page numbers within the document&apos;s actual page count.</li>
          <li><strong>Corrupted output rejected</strong> — If post-write validation fails, PDFusion discards the temporary file rather than leaving a broken PDF. Try inspecting the source file or running Ghostscript print-flatten if supported.</li>
        </ul>
      </section>

      <section className="space-y-3">
        <h2 className="text-xl font-semibold text-[var(--docs-text)]">Export or permission errors</h2>
        <ul className="list-disc space-y-1.5 pl-6">
          <li>Ensure the destination folder exists and is writable (not read-only media or a root-owned directory).</li>
          <li>Choose a different output filename than the source PDF; PDFusion blocks overwriting active input files.</li>
          <li>Check available disk space with <code>df -h</code> and clean stale temporary files from <strong>Settings</strong>.</li>
        </ul>
      </section>
    </DocLayout>
  );
}
