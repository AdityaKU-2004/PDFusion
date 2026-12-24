import { Callout } from '@/components/Callout';
import { CodeBlock } from '@/components/CodeBlock';
import { DocLayout } from '@/components/DocLayout';

const PRESETS = [
  { name: 'Lossless Optimization', dpi: 'No downsampling', codec: 'Flate', quality: '100', note: 'Structural & stream optimization only.' },
  { name: 'Low Compression', dpi: '300 / 300 / 600', codec: 'JPEG / CCITT4', quality: '92', note: 'Print & archive fidelity.' },
  { name: 'Balanced Compression', dpi: '200 / 200 / 300', codec: 'JPEG / CCITT4', quality: '82', note: 'Recommended everyday balance.' },
  { name: 'High Compression', dpi: '150 / 150 / 200', codec: 'JPEG / CCITT4', quality: '70', note: 'Compact web & email delivery; drops color profiles.' },
  { name: 'Maximum Compression', dpi: '96 / 96 / 150', codec: 'JPEG / CCITT4', quality: '52', note: 'Smallest footprint; drops color profiles, noticeably lower image sharpness.' },
];

export function CompressPDF() {
  return (
    <DocLayout>
      <p>
        PDFusion&apos;s <strong>OCR-Free Compressor</strong> reduces PDF file sizes locally by invoking system <strong>Ghostscript</strong> directly (without a shell wrapper, using <code>-dSAFER</code> and <code>-f</code>). Text remains selectable without running OCR.
      </p>

      <Callout variant="warning" title="Ghostscript is required for compression">
        PDF compression does not run without system Ghostscript installed. All other PDFusion tools (Merge, Split, Organize, Redact, Metadata/Sanitize, Native Flatten, Workspace, and Viewer) work without it.
      </Callout>

      <section className="space-y-3">
        <h2 className="text-xl font-semibold text-[var(--docs-text)]">Check or install Ghostscript</h2>
        <CodeBlock
          code={`# Check if Ghostscript is already installed (recommended >= 9.50)
gs --version

# Install on Ubuntu / Debian
sudo apt-get update && sudo apt-get install -y ghostscript`}
        />
        <p className="text-sm text-[var(--docs-text-secondary)]">
          If Ghostscript is missing when you open <strong>Compress PDF</strong>, PDFusion detects its absence at runtime and displays an inline installation guide instead of crashing.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-xl font-semibold text-[var(--docs-text)]">Built-in presets (verified from source)</h2>
        <p>
          DPI values below list <code>color / grayscale / monochrome</code> targets from <code>compression_presets.rs</code>. You can also switch to <strong>Custom Settings</strong> to tune DPI, image compression algorithm, JPEG quality, compatibility level, and annotation/bookmark preservation manually.
        </p>
        <div className="overflow-x-auto rounded-xl border border-[var(--docs-border)]">
          <table className="w-full border-collapse text-left text-sm">
            <thead className="border-b border-[var(--docs-border)] bg-[var(--docs-elevated)] text-xs font-semibold text-[var(--docs-text)]">
              <tr>
                <th className="px-4 py-3">Preset</th>
                <th className="px-4 py-3">DPI (C / G / M)</th>
                <th className="px-4 py-3">Codec</th>
                <th className="px-4 py-3">JPEG Q</th>
                <th className="px-4 py-3">Notes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--docs-border)] tabular-nums">
              {PRESETS.map((p) => (
                <tr key={p.name}>
                  <td className="px-4 py-3 font-medium text-[var(--docs-text)] whitespace-nowrap">{p.name}</td>
                  <td className="px-4 py-3 font-mono text-xs text-[var(--docs-text-secondary)] whitespace-nowrap">{p.dpi}</td>
                  <td className="px-4 py-3 font-mono text-xs text-[var(--docs-text-secondary)] whitespace-nowrap">{p.codec}</td>
                  <td className="px-4 py-3 font-mono text-xs text-[var(--docs-text-secondary)]">{p.quality}</td>
                  <td className="px-4 py-3 text-xs text-[var(--docs-text-secondary)]">{p.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-xl font-semibold text-[var(--docs-text)]">Output validation &amp; larger-output protection</h2>
        <p>
          After Ghostscript finishes, PDFusion checks the output file size, validates PDF structure and page count, and handles cancellation safely by terminating the job and cleaning up temporary files. If a compressed file turns out larger than the original (common with already-optimized PDFs), PDFusion warns you and lets you avoid saving an inflated copy.
        </p>
      </section>
    </DocLayout>
  );
}
