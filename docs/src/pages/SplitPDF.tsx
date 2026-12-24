import { Callout } from '@/components/Callout';
import { CodeBlock } from '@/components/CodeBlock';
import { DocLayout } from '@/components/DocLayout';

export function SplitPDF() {
  return (
    <DocLayout>
      <p>
        The <strong>Split PDF</strong> tool extracts individual pages into a single new file or splits a document into multiple validated PDFs inside a target folder. All extraction and splitting runs locally through <code>lopdf</code>.
      </p>

      <section className="space-y-3">
        <h2 className="text-xl font-semibold text-[var(--docs-text)]">Supported split modes</h2>
        <ul className="list-disc space-y-1.5 pl-6">
          <li><strong>Extract Selected Pages</strong> — Save chosen 1-based page numbers into a single new PDF in your selected order.</li>
          <li><strong>Split by Custom Ranges</strong> — Create one output PDF per comma-separated range group (for example, chapters or appendices).</li>
          <li><strong>Split Every Page</strong> — Export each page as its own single-page PDF file.</li>
          <li><strong>Split by Fixed Interval</strong> — Group pages into chunks of <em>N</em> pages each (for example, every 5 pages).</li>
          <li><strong>Split into Equal Groups</strong> — Divide the document as evenly as possible into a target number of output files.</li>
        </ul>
      </section>

      <section className="space-y-3">
        <h2 className="text-xl font-semibold text-[var(--docs-text)]">Page-range syntax examples</h2>
        <p>
          Range expressions use 1-based page numbers separated by commas, with hyphens for continuous ranges:
        </p>
        <CodeBlock
          language="text"
          title="Valid range expressions (for a 10-page PDF)"
          code={`1-3, 7, 9-10    # Creates 3 PDFs: pages [1,2,3], [7], [9,10]
1-5, 6-10       # Splits a 10-page document into two halves
4, 2, 1         # Extracts single-page groups in specified order (when preserve order is enabled)`}
        />
        <p className="text-sm text-[var(--docs-text-secondary)]">
          Before writing files, PDFusion validates the configuration (<code>validate_split_configuration</code>), flags out-of-range page numbers, detects duplicate pages across groups, and previews the resolved output filenames.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-xl font-semibold text-[var(--docs-text)]">Editing preview groups &amp; exporting</h2>
        <p>
          After previewing the split plan, you can rename or adjust output groups before exporting. Each generated PDF is written atomically and verified for valid PDF structure, expected page count, and positive <code>MediaBox</code> dimensions.
        </p>
      </section>

      <Callout variant="info" title="Source protection">
        Your original source PDF is opened read-only and is never modified. If the output directory already contains matching filenames, enable overwrite confirmation or pick a different filename prefix or folder.
      </Callout>
    </DocLayout>
  );
}
