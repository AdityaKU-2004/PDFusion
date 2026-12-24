import { Callout } from '@/components/Callout';
import { DocLayout } from '@/components/DocLayout';

export function RedactPDF() {
  return (
    <DocLayout>
      <p>
        PDFusion performs <strong>permanent redaction</strong> in the Rust backend—not cosmetic black boxes placed over live text. Underlying PDF content-stream operators, intersecting vector paths, and covered image pixel regions are scrubbed, unreachable objects are removed, and the saved output is verified before it is kept.
      </p>

      <div className="my-6 overflow-hidden rounded-2xl border border-[var(--docs-border)] bg-[#070A10]">
        <img
          src={`${import.meta.env.BASE_URL}diagrams/redaction-live.svg`}
          alt="Animated diagram of PDFusion's permanent redaction and verification pipeline"
          className="block h-auto w-full"
        />
      </div>

      <section className="space-y-3">
        <h2 className="text-xl font-semibold text-[var(--docs-text)]">Why visual black rectangles are unsafe</h2>
        <p>
          Drawing a black rectangle in a viewer or annotation tool only hides text visually. Anyone opening the file can still select, copy, search, or extract the original text, metadata, or embedded images underneath. True redaction must rewrite the underlying PDF objects and remove historical revisions (<code>/Prev</code>) that could still retain old content.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-xl font-semibold text-[var(--docs-text)]">How to permanently redact a PDF</h2>
        <ol className="list-decimal space-y-1.5 pl-6">
          <li>Open <strong>Redact PDF</strong> and load a local PDF document.</li>
          <li>Draw manual redaction regions over sensitive areas, or use search-assisted matching to locate text regions across pages.</li>
          <li>Review all marked regions in the page sidebar and adjust coordinates if needed.</li>
          <li>Choose an output path (separate from the original source file) and apply permanent redaction.</li>
          <li>Wait for post-write verification to complete. PDFusion confirms residual target text, metadata cleanup, and object graph integrity before keeping the output file.</li>
        </ol>
      </section>

      <section className="space-y-3">
        <h2 className="text-xl font-semibold text-[var(--docs-text)]">What the engine removes &amp; verifies</h2>
        <ul className="list-disc space-y-1.5 pl-6">
          <li><strong>Text &amp; vector scrubbing</strong> — Content-stream operators intersecting redaction boxes are rewritten and removed.</li>
          <li><strong>Image region redaction</strong> — Pixels inside redacted regions are masked in embedded image streams (partial-image redaction).</li>
          <li><strong>Clean document rebuild</strong> — Removes <code>/Prev</code> incremental history, strips metadata/attachments when requested, prunes unreachable objects, and writes a classic ASCII XRef table.</li>
          <li><strong>Fail-closed verification</strong> — If verification detects residual sensitive text or orphaned objects, the unsafe temporary output is discarded and an error is returned.</li>
          <li><strong>Rasterization fallback</strong> — Available when complex vector/content structures require flattening to guarantee safe removal.</li>
        </ul>
      </section>

      <Callout variant="security" title="Security limitations & best practice">
        <ul className="list-disc space-y-1 pl-5">
          <li>Always visually inspect and text-search the exported PDF before sharing high-stakes documents.</li>
          <li>PDFusion does not perform OCR on scanned images; text inside scanned pages must be covered with manual image-region boxes.</li>
          <li>Redacting a digitally signed PDF breaks the cryptographic signature because document bytes are permanently rebuilt.</li>
        </ul>
      </Callout>
    </DocLayout>
  );
}
