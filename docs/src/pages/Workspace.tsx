import { DocLayout } from '@/components/DocLayout';

export function Workspace() {
  return (
    <DocLayout>
      <p>
        The <strong>Multi-Document Workspace</strong> lets you open several PDFs side by side as crisp PDF.js thumbnails and assemble new documents across files without bouncing between separate Merge and Split steps.
      </p>

      <section className="space-y-3">
        <h2 className="text-xl font-semibold text-[var(--docs-text)]">Key capabilities</h2>
        <ul className="list-disc space-y-1.5 pl-6">
          <li><strong>Multi-file import</strong> — Load multiple local PDFs into one visual workspace session.</li>
          <li><strong>Drag-and-drop assembly</strong> — Reorder pages smoothly within the same document or across loaded PDFs (powered by <code>@dnd-kit</code>).</li>
          <li><strong>Copy &amp; move pages</strong> — Duplicate selected pages into another document or move them cleanly without changing the source files on disk.</li>
          <li><strong>Per-page rotation</strong> — Rotate pages while assembling your final deck.</li>
          <li><strong>Zoom &amp; thumbnail caching</strong> — Adjust thumbnail scale for quick visual scanning across large documents.</li>
          <li><strong>Crash-safe workspace recovery</strong> — Workspace state snapshots are stored locally so interrupted multi-document sessions can be recovered.</li>
        </ul>
      </section>

      <section className="space-y-3">
        <h2 className="text-xl font-semibold text-[var(--docs-text)]">Exporting workspace results</h2>
        <p>
          Exporting invokes the Rust backend to assemble the final page references into a clean, validated PDF written atomically to your chosen output path. Source PDFs remain strictly read-only.
        </p>
      </section>
    </DocLayout>
  );
}
