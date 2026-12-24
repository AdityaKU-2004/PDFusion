import { Callout } from '@/components/Callout';
import { DocLayout } from '@/components/DocLayout';

export function FlattenPDF() {
  return (
    <DocLayout>
      <p>
        <strong>Flattening</strong> turns interactive PDF elements—such as AcroForm fields, markup annotations, and optional content layers (OCG)—into static page content so documents look consistent across viewers and cannot be accidentally edited as live forms.
      </p>

      <section className="space-y-3">
        <h2 className="text-xl font-semibold text-[var(--docs-text)]">Two flatten engine modes</h2>
        <ul className="list-disc space-y-1.5 pl-6">
          <li>
            <strong>Native Interactive Flatten (<code>native_interactive</code>)</strong> — Uses Rust (<code>lopdf</code>) with zero external dependencies. Can selectively flatten AcroForm fields, flatten annotations, preserve clickable link annotations, and flatten optional content layers.
          </li>
          <li>
            <strong>Ghostscript Print Flatten (<code>ghostscript_print</code>)</strong> — Optional mode requiring system Ghostscript (<code>gs &gt;= 9.50</code>). Re-renders the PDF through Ghostscript print output for maximum visual lock-in when needed.
          </li>
        </ul>
      </section>

      <section className="space-y-3">
        <h2 className="text-xl font-semibold text-[var(--docs-text)]">Pre-flatten inspection</h2>
        <p>
          Before flattening, PDFusion inspects the source document and reports page count, form field count, annotation count, link annotation count, presence of <code>AcroForm</code>, <code>XFA</code>, optional content layers, digital signatures, encryption status, and Ghostscript availability.
        </p>
      </section>

      <Callout variant="warning" title="Signed PDFs & XFA forms">
        Flattening modifies page streams and removes interactive dictionaries, which invalidates existing digital signatures—PDFusion requires explicit confirmation (<code>confirmSignedModification</code>) before proceeding. Dynamic XFA forms are detected during inspection; complex XFA layouts may require Ghostscript print-flatten or reviewing output carefully after flattening.
      </Callout>
    </DocLayout>
  );
}
