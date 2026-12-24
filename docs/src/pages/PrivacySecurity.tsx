import { Callout } from '@/components/Callout';
import { DocLayout } from '@/components/DocLayout';

export function PrivacySecurity() {
  return (
    <DocLayout>
      <p>
        This page separates <strong>verified application behaviors</strong> confirmed in the PDFusion codebase from inherent PDF format limitations so you can evaluate security accurately.
      </p>

      <div className="my-6 overflow-hidden rounded-2xl border border-[var(--docs-border)] bg-[#070A10]">
        <img
          src={`${import.meta.env.BASE_URL}diagrams/architecture.svg`}
          alt="PDFusion zero-cloud layered architecture diagram"
          className="block h-auto w-full"
        />
      </div>

      <section className="space-y-3">
        <h2 className="text-xl font-semibold text-[var(--docs-text)]">Verified guarantees in the codebase</h2>
        <ul className="list-disc space-y-1.5 pl-6">
          <li><strong>Local-first processing</strong> — All merge, split, organize, redaction, flatten, metadata, sanitization, and compression operations execute locally on your machine. No cloud service or user account is required.</li>
          <li><strong>No telemetry or uploads</strong> — Inspection of the frontend source confirms zero analytics SDKs, zero telemetry endpoints, and zero remote document upload calls.</li>
          <li><strong>Strict Content Security Policy</strong> — Configured in <code>src-tauri/tauri.conf.json</code> with <code>default-src &apos;self&apos;</code>, <code>script-src &apos;self&apos;</code>, <code>object-src &apos;none&apos;</code>, <code>base-uri &apos;self&apos;</code>, and <code>form-action &apos;self&apos;</code>. Only local assets and Tauri IPC endpoints are allowed.</li>
          <li><strong>Least-privilege Tauri capabilities</strong> — <code>src-tauri/capabilities/default.json</code> enables only core window/app/event IPC and native open/save dialogs—no unrestricted filesystem or shell plugins are granted to the webview.</li>
          <li><strong>Source document protection</strong> — Input files are validated for extension and PDF header, and canonical path checks prevent accidentally overwriting an active source file.</li>
          <li><strong>Atomic writes &amp; temp cleanup</strong> — Outputs are written to temporary files, validated structurally with <code>lopdf</code>, and moved into place only when verification succeeds. Stale scratch files are cleaned up on shutdown and via Settings.</li>
          <li><strong>Safe Ghostscript execution</strong> — When Ghostscript is invoked for compression or print-flatten, it is executed directly without a shell wrapper using <code>-dSAFER</code> and <code>-f</code>.</li>
          <li><strong>Sanitized errors &amp; cancellation</strong> — Error formatting strips sensitive details (such as passwords), and long operations check atomic cancellation flags and clean up temporary artifacts when cancelled or when closing the window.</li>
          <li><strong>Verified permanent redaction</strong> — Redacted PDFs scrub content streams, drop <code>/Prev</code> incremental updates, prune orphaned objects, rebuild a classic XRef table, and reject/discard output if verification fails.</li>
        </ul>
      </section>

      <Callout variant="warning" title="Honest limitations to keep in mind">
        <ul className="list-disc space-y-1 pl-5">
          <li><strong>Signed PDFs</strong> — Any structural modification (merge, split, redact, metadata edit, sanitize, flatten, compress) invalidates existing digital signatures.</li>
          <li><strong>Scanned PDFs &amp; OCR</strong> — Because PDFusion does not include OCR, text baked inside scanned images cannot be searched automatically for redaction and must be boxed manually.</li>
          <li><strong>Third-party Ghostscript</strong> — Compression and Ghostscript print-flatten rely on the system&apos;s installed <code>ghostscript</code> package, which is managed separately by your Linux distribution.</li>
          <li><strong>Local disk security</strong> — PDFusion cannot protect files against malware, unauthorized local OS users, or unencrypted disk backups on the host machine.</li>
        </ul>
      </Callout>
    </DocLayout>
  );
}
