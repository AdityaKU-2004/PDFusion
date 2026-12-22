import React, { useEffect, useState } from 'react';
import { ArrowLeft, Cpu, HardDrive, ShieldCheck } from 'lucide-react';
import { Link } from 'react-router-dom';
import { PdfusionLogo } from '@/src/components/common/PdfusionLogo';
import { getDesktopAppInfo, type TauriAppInfo } from '@/src/services/tauriBridge';

type DiagramId = 'architecture' | 'workflow' | 'redaction';

const DIAGRAM_TABS: {
  id: DiagramId;
  label: string;
  src: string;
  alt: string;
  caption: string;
}[] = [
  {
    id: 'architecture',
    label: 'Architecture',
    src: '/diagrams/architecture.svg',
    alt: 'PDFusion System Architecture Diagram',
    caption:
      'Static layered overview of the React 19 UI, Tauri 2 IPC security boundary, Rust lopdf 0.34 core, local storage, and optional Ghostscript engine.',
  },
  {
    id: 'workflow',
    label: 'Live Flow',
    src: '/diagrams/workflow-live.svg',
    alt: 'PDFusion Live Processing Pipeline',
    caption:
      'Animated 6-stage offline pipeline from validated import through dual local engines, atomic write verification, and local history.',
  },
  {
    id: 'redaction',
    label: 'Live Redaction',
    src: '/diagrams/redaction-live.svg',
    alt: 'PDFusion Permanent Redaction and Verification Flow',
    caption:
      'Animated view of permanent content-stream scrubbing, clean XRef rebuild, and zero-residual/zero-orphan verification before commit.',
  },
];

export const AboutPage: React.FC = () => {
  const [activeDiagram, setActiveDiagram] = useState<DiagramId>('architecture');
  const [appInfo, setAppInfo] = useState<TauriAppInfo>({
    name: 'PDFusion',
    version: '1.0.0',
    identifier: 'com.pdfusion.desktop',
    platform: 'Desktop',
    runtime: 'web',
  });

  useEffect(() => {
    let active = true;
    getDesktopAppInfo().then((info) => {
      if (active) {
        setAppInfo(info);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const currentDiagram =
    DIAGRAM_TABS.find((t) => t.id === activeDiagram) ?? DIAGRAM_TABS[0];

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <Link
        to="/"
        className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)]"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        <span>Back to Dashboard</span>
      </Link>

      {/* Primary Identity Card */}
      <section className="surface-card surface-glass p-7">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
          <PdfusionLogo size={64} className="shrink-0" />
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-baseline gap-x-3">
              <h2 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
                {appInfo.name}
              </h2>
              <span className="font-mono-tabular text-xs font-medium text-[var(--accent-primary)]">
                v{appInfo.version}
              </span>
            </div>
            <p className="text-sm font-medium text-[var(--text-primary)]">
              Your Documents. Your Control.
            </p>
            <p className="max-w-2xl text-sm leading-relaxed text-[var(--text-secondary)]">
              PDFusion is an all-in-one desktop PDF toolkit designed to merge, split, organize, compress, redact, and manage PDF documents locally.
            </p>
          </div>
        </div>
      </section>

      {/* Architecture & Technology Summary */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="surface-card p-5 space-y-2">
          <div className="flex h-9 w-9 items-center justify-center rounded-[var(--radius-md)] bg-[var(--accent-soft)] text-[var(--accent-primary)]">
            <ShieldCheck className="h-4 w-4" />
          </div>
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">
            Offline-First Privacy
          </h3>
          <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
            Zero cloud accounts, zero document uploads, and no background telemetry. Files stay strictly on your local filesystem.
          </p>
        </div>

        <div className="surface-card p-5 space-y-2">
          <div className="flex h-9 w-9 items-center justify-center rounded-[var(--radius-md)] bg-[var(--accent-soft)] text-[var(--accent-primary)]">
            <Cpu className="h-4 w-4" />
          </div>
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">
            Tauri 2 & Rust Core
          </h3>
          <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
            Lightweight native desktop shell backed by modular Rust commands and services prepared for high-speed PDF operations.
          </p>
        </div>

        <div className="surface-card p-5 space-y-2">
          <div className="flex h-9 w-9 items-center justify-center rounded-[var(--radius-md)] bg-[var(--accent-soft)] text-[var(--accent-primary)]">
            <HardDrive className="h-4 w-4" />
          </div>
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">
            Modern Frontend Stack
          </h3>
          <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
            Crafted with React 19, TypeScript, Vite, Tailwind CSS, Zustand, React Router, and Framer Motion.
          </p>
        </div>
      </section>

      {/* Architecture & Live Diagrams */}
      <section className="surface-card p-6 space-y-4">
        <div className="flex flex-col gap-3 border-b border-[var(--border-subtle)] pb-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
              Architecture &amp; Live Workflow
            </h3>
            <p className="text-xs text-[var(--text-secondary)]">
              Inspect PDFusion&apos;s layered offline stack and animated processing pipelines.
            </p>
          </div>
          <div className="inline-flex rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-0.5">
            {DIAGRAM_TABS.map((tab) => {
              const active = activeDiagram === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveDiagram(tab.id)}
                  className={`rounded-[calc(var(--radius-md)-2px)] px-2.5 py-1 text-[11px] font-medium transition-colors ${
                    active
                      ? 'bg-[var(--accent-primary)] text-white'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>
        <div className="overflow-hidden rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[#070A10]">
          <img
            src={currentDiagram.src}
            alt={currentDiagram.alt}
            className="block h-auto w-full"
          />
        </div>
        <p className="text-xs text-[var(--text-secondary)]">
          {currentDiagram.caption}
        </p>
      </section>

      {/* Build & License Metadata */}
      <section className="surface-card p-6">
        <h3 className="border-b border-[var(--border-subtle)] pb-3 text-sm font-semibold text-[var(--text-primary)]">
          Application Details
        </h3>
        <dl className="divide-y divide-[var(--border-subtle)] text-sm">
          <div className="flex items-center justify-between py-3">
            <dt className="text-[var(--text-secondary)]">Application Identifier</dt>
            <dd className="font-mono-tabular text-xs text-[var(--text-primary)]">
              {appInfo.identifier}
            </dd>
          </div>
          <div className="flex items-center justify-between py-3">
            <dt className="text-[var(--text-secondary)]">Version</dt>
            <dd className="font-mono-tabular text-xs text-[var(--text-primary)]">
              v{appInfo.version} · Offline Linux Desktop
            </dd>
          </div>
          <div className="flex items-center justify-between py-3">
            <dt className="text-[var(--text-secondary)]">Active Runtime</dt>
            <dd className="font-mono-tabular text-xs text-[var(--text-primary)]">
              {appInfo.runtime === 'tauri' ? `Tauri Desktop (${appInfo.platform})` : appInfo.platform}
            </dd>
          </div>
          <div className="flex items-center justify-between py-3">
            <dt className="text-[var(--text-secondary)]">Copyright</dt>
            <dd className="text-xs text-[var(--text-secondary)]">
              © 2026 PDFusion. All rights reserved.
            </dd>
          </div>
        </dl>
      </section>
    </div>
  );
};
