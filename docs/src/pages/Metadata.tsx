import { Callout } from '@/components/Callout';
import { DocLayout } from '@/components/DocLayout';

export function Metadata() {
  return (
    <DocLayout>
      <p>
        The <strong>Metadata &amp; Security</strong> tool inspects hidden document properties, detects potential security risks, edits supported metadata fields, and deeply sanitizes PDFs locally using Rust and <code>lopdf</code>.
      </p>

      <section className="space-y-3">
        <h2 className="text-xl font-semibold text-[var(--docs-text)]">Inspection capabilities</h2>
        <ul className="list-disc space-y-1.5 pl-6">
          <li><strong>Document Info dictionary</strong> — View and edit standard fields (title, author, subject, keywords, creator, producer, and dates).</li>
          <li><strong>XMP metadata packets</strong> — Inspect embedded XML metadata and detect mismatches/conflicts between Info dictionary and XMP entries.</li>
          <li><strong>Encryption &amp; permissions</strong> — Inspect whether the PDF is encrypted and what permission flags are set.</li>
          <li><strong>Digital signatures</strong> — Detect existing signature fields and dictionaries so you know before modifying a signed file.</li>
          <li><strong>Attachments &amp; embedded scripts</strong> — Detect <code>/EmbeddedFiles</code> attachments as well as indirect <code>/OpenAction</code> and <code>/Names</code> JavaScript entries.</li>
        </ul>
      </section>

      <section className="space-y-3">
        <h2 className="text-xl font-semibold text-[var(--docs-text)]">Removal &amp; deep sanitization</h2>
        <p>
          You can preview exactly what will be removed before running cleanup. Deep sanitization strips selected Info metadata, XMP metadata streams, embedded attachments, and JavaScript/action triggers, then writes a clean validated PDF to a new destination path.
        </p>
      </section>

      <Callout variant="warning" title="Signed PDF limitations">
        Editing metadata, removing attachments, or sanitizing a digitally signed PDF alters the underlying file bytes and invalidates existing cryptographic signatures. PDFusion warns you before modifying signed documents.
      </Callout>
    </DocLayout>
  );
}
