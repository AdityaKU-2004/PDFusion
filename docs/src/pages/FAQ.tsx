import { DocLayout } from '@/components/DocLayout';
import { ISSUES_URL, REPO_URL } from '@/data/navigation';

const FAQ_ITEMS = [
  {
    q: 'Is PDFusion free?',
    a: 'Yes. PDFusion is an open-source desktop application distributed via GitHub with no subscriptions, accounts, or paid tiers.',
  },
  {
    q: 'Does PDFusion work offline?',
    a: 'Yes. Every PDF operation—viewing, merging, splitting, organizing, redacting, flattening, metadata editing, sanitization, and compression—runs strictly on your local computer without an internet connection.',
  },
  {
    q: 'Are documents uploaded to a server?',
    a: 'No. PDFusion has no backend server or cloud upload functionality. Your PDFs stay on your local filesystem.',
  },
  {
    q: 'Does PDFusion require Ghostscript?',
    a: 'Only for OCR-free PDF compression and the optional Ghostscript print-flatten mode. All core tools (Merge, Split, Organize, Permanent Redaction, Metadata/Sanitize, Native Flatten, Workspace, and Viewer) work with zero external binaries.',
  },
  {
    q: 'Can I merge multiple PDFs and pick specific pages?',
    a: 'Yes. You can add multiple PDFs, reorder whole documents or individual pages, repeat selected pages, and export a single validated merged PDF.',
  },
  {
    q: 'Can I permanently redact sensitive information?',
    a: 'Yes. PDFusion scrubs underlying content-stream text, vectors, and covered image pixel regions, strips incremental /Prev history, prunes orphaned objects, rebuilds a classic XRef table, and verifies the saved file before keeping it. Scanned image text without OCR must be covered manually.',
  },
  {
    q: 'Does PDFusion modify original files?',
    a: 'No. Original source PDFs are opened read-only and canonical path checks prevent overwriting an active source file. Outputs are written to temporary files first, validated, and then moved to your chosen destination.',
  },
  {
    q: 'Which Linux distributions are supported?',
    a: 'PDFusion is packaged as an amd64 (.deb) archive targeting Ubuntu 22.04+, Ubuntu 24.04+, Debian 12+, Pop!_OS, Linux Mint, and other compatible Debian-based 64-bit distributions with libwebkit2gtk-4.1.',
  },
  {
    q: 'How can I report bugs?',
    a: `Open an issue on GitHub at ${ISSUES_URL} with your Ubuntu/Debian version, PDFusion version, Ghostscript version (if relevant), and sanitized steps to reproduce. Never attach confidential PDFs or passwords.`,
  },
  {
    q: 'How can I contribute?',
    a: `Fork ${REPO_URL}, make focused changes following the existing React + Tauri 2 + Rust structure, run the frontend and Rust verification checks, and submit a pull request.`,
  },
];

export function FAQ() {
  return (
    <DocLayout>
      <div className="divide-y divide-[var(--docs-border)] rounded-2xl border border-[var(--docs-border)] bg-[var(--docs-surface)]">
        {FAQ_ITEMS.map((item) => (
          <details key={item.q} className="group px-5 py-4">
            <summary className="cursor-pointer list-none text-base font-semibold text-[var(--docs-text)] transition-colors hover:text-[var(--docs-accent)]">
              <div className="flex items-center justify-between gap-4">
                <span>{item.q}</span>
                <span className="shrink-0 font-mono text-sm text-[var(--docs-text-muted)] transition-transform group-open:rotate-45">
                  +
                </span>
              </div>
            </summary>
            <p className="mt-3 text-sm leading-relaxed text-[var(--docs-text-secondary)]">
              {item.a}
            </p>
          </details>
        ))}
      </div>
    </DocLayout>
  );
}
