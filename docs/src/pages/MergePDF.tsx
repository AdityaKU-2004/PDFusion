import { Callout } from '@/components/Callout';
import { DocLayout } from '@/components/DocLayout';

export function MergePDF() {
  return (
    <DocLayout>
      <p>
        The <strong>Merge PDF</strong> tool combines pages from multiple source documents into a single validated PDF using the native Rust <code>lopdf</code> backend. Inherited page attributes (such as <code>MediaBox</code> and resources) and annotations are preserved while unreachable objects from unselected pages are pruned cleanly.
      </p>

      <section className="space-y-3">
        <h2 className="text-xl font-semibold text-[var(--docs-text)]">How to merge PDFs</h2>
        <ol className="list-decimal space-y-1.5 pl-6">
          <li>Open <strong>Merge PDF</strong> from the sidebar.</li>
          <li>Add two or more local PDF files using the native file dialog or drag-and-drop.</li>
          <li>If any source file is encrypted, enter its password for the active session so its pages can be read.</li>
          <li>Reorder whole documents or switch to page-level selection to choose, reorder, or repeat specific pages from each source file.</li>
          <li>Review the output preview summary (total page count and document order).</li>
          <li>Select an output path and click export. PDFusion writes to a temporary file, validates page counts and dimensions, and atomically saves the final <code>.pdf</code>.</li>
        </ol>
      </section>

      <section className="space-y-3">
        <h2 className="text-xl font-semibold text-[var(--docs-text)]">Key implementation details</h2>
        <ul className="list-disc space-y-1.5 pl-6">
          <li><strong>Custom page ordering &amp; repetition</strong> — Pages can be placed in any order and repeated across the merged output without mutating the source document.</li>
          <li><strong>Object pruning &amp; clean XRef table</strong> — Unreferenced objects are removed, IDs are renumbered cleanly, and output files use a classic cross-reference table.</li>
          <li><strong>Cancellable progress</strong> — Long merges emit progress updates to the UI and check a cancellation flag before committing the output file.</li>
        </ul>
      </section>

      <Callout variant="warning" title="Common merge errors">
        <ul className="list-disc space-y-1 pl-5">
          <li><strong>Locked or encrypted input</strong> — Unlock the PDF with its password before merging.</li>
          <li><strong>Same source and destination path</strong> — PDFusion refuses to overwrite an active input file. Choose a new filename or directory.</li>
          <li><strong>Corrupt or non-PDF input</strong> — Only valid <code>.pdf</code> files passing header checks can be imported.</li>
        </ul>
      </Callout>
    </DocLayout>
  );
}
