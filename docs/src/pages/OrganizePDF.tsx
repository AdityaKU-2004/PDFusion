import { DocLayout } from '@/components/DocLayout';

export function OrganizePDF() {
  return (
    <DocLayout>
      <p>
        The <strong>Organize PDF</strong> tool provides a visual page grid rendered with PDF.js so you can rearrange, rotate, duplicate, or remove pages before exporting a clean rebuilt PDF via the Rust backend.
      </p>

      <section className="space-y-3">
        <h2 className="text-xl font-semibold text-[var(--docs-text)]">Available page operations</h2>
        <ul className="list-disc space-y-1.5 pl-6">
          <li><strong>Thumbnail preview</strong> — Inspect every page visually before modifying the order.</li>
          <li><strong>Drag-and-drop reordering</strong> — Move single or selected pages into a new sequence.</li>
          <li><strong>Rotation</strong> — Rotate individual or selected pages in <code>90°</code>, <code>180°</code>, or <code>270°</code> increments (normalized safely in PDF coordinates).</li>
          <li><strong>Duplication</strong> — Create copies of any page directly within the organized output.</li>
          <li><strong>Deletion</strong> — Remove unwanted blank, cover, or draft pages.</li>
          <li><strong>Undo / Redo</strong> — Step backward and forward through your page organization edits before exporting.</li>
        </ul>
      </section>

      <section className="space-y-3">
        <h2 className="text-xl font-semibold text-[var(--docs-text)]">Export behavior</h2>
        <p>
          Exporting writes a fresh PDF containing only the remaining pages in the displayed order and rotation. The source file on disk is never modified in place; the output passes structural and page-count verification before replacing the target path.
        </p>
      </section>
    </DocLayout>
  );
}
