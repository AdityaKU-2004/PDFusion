import {
  ArrowRight,
  Combine,
  Download,
  ExternalLink,
  FileCheck2,
  FileStack,
  History,
  Layers,
  LayoutGrid,
  Minimize2,
  Scissors,
  ShieldCheck,
  ShieldOff,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { FeatureCard } from '@/components/FeatureCard';
import {
  APP_VERSION,
  ISSUES_URL,
  RELEASES_URL,
  REPO_URL,
} from '@/data/navigation';

const DIAGRAM_VIEWS = [
  {
    id: 'architecture',
    label: 'System Architecture',
    src: 'diagrams/architecture.svg',
    alt: 'PDFusion layered system architecture diagram',
    caption:
      'Layered offline stack: React 19 UI and PDF.js, Tauri 2 IPC security boundary, Rust lopdf 0.34 core, local storage, and optional Ghostscript.',
  },
  {
    id: 'workflow',
    label: 'Live Processing Flow',
    src: 'diagrams/workflow-live.svg',
    alt: 'PDFusion animated 6-stage document processing flow',
    caption:
      'Six-stage local pipeline from validated import through dual processing engines, atomic write verification, and local history.',
  },
  {
    id: 'redaction',
    label: 'Live Redaction Flow',
    src: 'diagrams/redaction-live.svg',
    alt: 'PDFusion animated permanent redaction and verification flow',
    caption:
      'Permanent content-stream scrubbing followed by clean XRef rebuild and residual-text/orphan verification before commit.',
  },
] as const;

export function Home() {
  const [diagramId, setDiagramId] = useState<'architecture' | 'workflow' | 'redaction'>('architecture');

  useEffect(() => {
    document.title = 'PDFusion — Your Documents. Your Control.';
    const descEl = document.querySelector('meta[name="description"]');
    if (descEl) {
      descEl.setAttribute(
        'content',
        'Take complete control of your PDF workflow locally with PDFusion. Merge, split, organize, permanently redact, compress, flatten, and sanitize PDFs on Linux.'
      );
    }
  }, []);

  const currentDiagram =
    DIAGRAM_VIEWS.find((d) => d.id === diagramId) ?? DIAGRAM_VIEWS[0];

  return (
    <div className="w-full">
      {/* Hero */}
      <section className="docs-hero-grid relative border-b border-[var(--docs-border)]">
        <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 sm:py-24 lg:px-8">
          <div className="mx-auto max-w-3xl text-center">
            <p className="mb-4 text-xs font-semibold tracking-wide text-[var(--docs-accent)]">
              PDFusion v{APP_VERSION} · Linux Desktop · Tauri 2 &amp; Rust
            </p>
            <h1 className="text-4xl font-extrabold tracking-tight text-[var(--docs-text)] sm:text-5xl lg:text-6xl">
              Your Documents. Your Control.
            </h1>
            <p className="mx-auto mt-5 max-w-2xl text-base leading-relaxed text-[var(--docs-text-secondary)] sm:text-lg">
              Take complete control of your PDF workflow with a powerful, privacy-focused desktop toolkit. Merge, split, organize, redact, compress, and manage your documents locally.
            </p>
            <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
              <Link
                to="/installation"
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[var(--docs-accent)] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[var(--docs-accent-hover)] whitespace-nowrap sm:w-auto"
              >
                <Download className="h-4 w-4" />
                Download for Linux
              </Link>
              <Link
                to="/getting-started"
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-[var(--docs-border-strong)] bg-[var(--docs-surface)] px-5 py-2.5 text-sm font-semibold text-[var(--docs-text)] transition-colors hover:bg-[var(--docs-elevated)] whitespace-nowrap sm:w-auto"
              >
                Explore Documentation
                <ArrowRight className="h-4 w-4" />
              </Link>
              <a
                href={REPO_URL}
                target="_blank"
                rel="noreferrer"
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg px-4 py-2.5 text-sm font-medium text-[var(--docs-text-secondary)] transition-colors hover:text-[var(--docs-text)] whitespace-nowrap sm:w-auto"
              >
                View on GitHub
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </div>
          </div>

          {/* Interactive Architecture / Live SVG Showcase */}
          <div className="mx-auto mt-14 max-w-5xl">
            <div className="docs-card overflow-hidden rounded-2xl">
              <div className="flex flex-col gap-3 border-b border-[var(--docs-border)] px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between">
                <span className="text-xs font-semibold text-[var(--docs-text)]">
                  Illustrative Architecture &amp; Pipeline Diagrams
                </span>
                <div className="inline-flex rounded-lg border border-[var(--docs-border)] bg-[var(--docs-elevated)] p-0.5">
                  {DIAGRAM_VIEWS.map((tab) => {
                    const active = diagramId === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setDiagramId(tab.id)}
                        className={`rounded-md px-3 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
                          active
                            ? 'bg-[var(--docs-accent)] text-white'
                            : 'text-[var(--docs-text-secondary)] hover:text-[var(--docs-text)]'
                        }`}
                      >
                        {tab.label}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="bg-[#070A10]">
                <img
                  src={`${import.meta.env.BASE_URL}${currentDiagram.src}`}
                  alt={currentDiagram.alt}
                  className="block h-auto w-full"
                />
              </div>
              <p className="border-t border-[var(--docs-border)] px-5 py-3 text-xs text-[var(--docs-text-muted)]">
                {currentDiagram.caption}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Feature Highlights */}
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="mb-10 max-w-2xl">
          <h2 className="text-2xl font-bold tracking-tight text-[var(--docs-text)] sm:text-3xl">
            Verified desktop PDF tools
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-[var(--docs-text-secondary)] sm:text-base">
            Every workflow below is implemented locally in the Tauri 2 + Rust backend and React frontend. Core tools require zero external binaries.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          <FeatureCard
            title="Merge PDFs"
            description="Combine multiple PDFs, reorder documents or individual pages, repeat pages, and verify the merged output before saving."
            to="/features/merge"
            icon={Combine}
            meta="Built-in · lopdf"
          />
          <FeatureCard
            title="Split PDFs"
            description="Extract selected pages or split by custom ranges, every page, fixed intervals, or equal page groups with validation."
            to="/features/split"
            icon={Scissors}
            meta="Built-in · lopdf"
          />
          <FeatureCard
            title="Organize PDF Pages"
            description="Visual thumbnail grid with reorder, 90°/180°/270° rotation, duplication, deletion, and full undo/redo history."
            to="/features/organize"
            icon={LayoutGrid}
            meta="Built-in · lopdf"
          />
          <FeatureCard
            title="Permanent Redaction"
            description="Search-assisted and manual regions that permanently scrub underlying text, vectors, and image pixels—never just overlays."
            to="/features/redact"
            icon={ShieldOff}
            meta="Verified output"
          />
          <FeatureCard
            title="PDF Compression"
            description="OCR-free compression with Lossless, Low, Balanced, High, Maximum, and Custom presets powered by local Ghostscript."
            to="/features/compress"
            icon={Minimize2}
            meta="Optional Ghostscript"
          />
          <FeatureCard
            title="Metadata & Sanitization"
            description="Inspect and edit Info/XMP metadata, check encryption, permissions, signatures, and attachments, and sanitize documents."
            to="/features/metadata"
            icon={FileCheck2}
            meta="Built-in · lopdf"
          />
          <FeatureCard
            title="Multi-Document Workspace"
            description="Open multiple PDFs side by side, copy or move pages across documents, rotate pages, and recover after crashes."
            to="/features/workspace"
            icon={FileStack}
            meta="Multi-doc assembly"
          />
          <FeatureCard
            title="PDF Flattening"
            description="Flatten AcroForm fields, markup annotations, and optional content layers with native lopdf or Ghostscript print-flatten."
            to="/features/flatten"
            icon={Layers}
            meta="Dual engine"
          />
          <FeatureCard
            title="Operation History"
            description="Unified export queue, searchable local operation logs with filters and pagination, and CSV/JSON report export."
            to="/features/history"
            icon={History}
            meta="Local records"
          />
        </div>
      </section>

      {/* Why PDFusion & Architecture Summary */}
      <section className="border-y border-[var(--docs-border)] bg-[var(--docs-sidebar)]">
        <div className="mx-auto grid max-w-7xl grid-cols-1 gap-10 px-4 py-16 sm:px-6 lg:grid-cols-3 lg:px-8">
          <div className="space-y-2.5">
            <ShieldCheck className="h-5 w-5 text-[var(--docs-secondary)]" />
            <h3 className="text-base font-semibold text-[var(--docs-text)]">
              Privacy-first by construction
            </h3>
            <p className="text-sm leading-relaxed text-[var(--docs-text-secondary)]">
              No cloud processing, no user accounts, and no telemetry calls in the application source. Strict CSP restricts the webview to local assets and Tauri IPC.
            </p>
          </div>
          <div className="space-y-2.5">
            <FileCheck2 className="h-5 w-5 text-[var(--docs-accent)]" />
            <h3 className="text-base font-semibold text-[var(--docs-text)]">
              Source files stay untouched
            </h3>
            <p className="text-sm leading-relaxed text-[var(--docs-text-secondary)]">
              PDFusion writes to temporary files, runs post-write structural checks with <code>lopdf</code>, and atomically replaces only the target output path after validation succeeds.
            </p>
          </div>
          <div className="space-y-2.5">
            <Download className="h-5 w-5 text-[var(--docs-secondary)]" />
            <h3 className="text-base font-semibold text-[var(--docs-text)]">
              Native Linux packaging
            </h3>
            <p className="text-sm leading-relaxed text-[var(--docs-text-secondary)]">
              Built as an Ubuntu/Debian <code>amd64</code> package with Tauri 2, recommending Ghostscript only as an optional dependency for compression and print-flatten.
            </p>
          </div>
        </div>
      </section>

      {/* Tech Stack + Release Info */}
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
          <div className="docs-card rounded-2xl p-6">
            <h2 className="text-lg font-semibold text-[var(--docs-text)]">
              Technology stack
            </h2>
            <dl className="mt-4 divide-y divide-[var(--docs-border)] text-sm">
              {[
                ['Desktop shell', 'Tauri 2 (least-privilege capabilities)'],
                ['PDF engine', 'Rust (edition 2021), lopdf 0.34, flate2'],
                ['Frontend UI', 'React 19, TypeScript, Vite 8, Tailwind CSS 4'],
                ['State & routing', 'Zustand 5, React Router 7, @dnd-kit'],
                ['PDF rendering', 'PDF.js (pdfjs-dist) local canvas worker'],
                ['Optional engine', 'System Ghostscript (gs >= 9.50, -dSAFER)'],
              ].map(([label, value]) => (
                <div key={label} className="flex items-center justify-between gap-4 py-2.5">
                  <dt className="text-[var(--docs-text-muted)]">{label}</dt>
                  <dd className="text-right font-medium text-[var(--docs-text)]">{value}</dd>
                </div>
              ))}
            </dl>
          </div>

          <div className="docs-card flex flex-col justify-between rounded-2xl p-6">
            <div className="space-y-3">
              <h2 className="text-lg font-semibold text-[var(--docs-text)]">
                Latest release &amp; open source
              </h2>
              <p className="text-sm leading-relaxed text-[var(--docs-text-secondary)]">
                Current repository version is <span className="font-mono tabular-nums text-[var(--docs-text)]">v{APP_VERSION}</span> (identifier <code className="font-mono text-xs">com.pdfusion.desktop</code>), targeting Ubuntu 22.04+ / 24.04+ and Debian 12+ (<span className="font-mono">x86_64</span> / <span className="font-mono">amd64</span>).
              </p>
              <p className="text-sm leading-relaxed text-[var(--docs-text-secondary)]">
                Releases are published on GitHub Actions whenever a version tag is pushed. Always download the latest <code>.deb</code> directly from the official Releases page and verify its SHA-256 checksum.
              </p>
            </div>
            <div className="mt-6 flex flex-wrap gap-3">
              <a
                href={RELEASES_URL}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--docs-accent)] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[var(--docs-accent-hover)] whitespace-nowrap"
              >
                GitHub Releases
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
              <a
                href={ISSUES_URL}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--docs-border-strong)] px-4 py-2 text-sm font-medium text-[var(--docs-text)] transition-colors hover:bg-[var(--docs-elevated)] whitespace-nowrap"
              >
                Report a Bug
              </a>
              <Link
                to="/faq"
                className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium text-[var(--docs-text-secondary)] hover:text-[var(--docs-text)] whitespace-nowrap"
              >
                Read FAQ
              </Link>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
