import React, { useRef, useState } from 'react';
import { ArrowLeft, FolderOpen, Upload, type LucideIcon } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '@/src/components/ui/Button';
import { useUIStore } from '@/src/stores';

interface FeatureWorkspacePlaceholderProps {
  title: string;
  description: string;
  icon: LucideIcon;
  dropzoneLabel: string;
  dropzoneHint: string;
  plannedCapabilities: string[];
  allowMultiple?: boolean;
}

export const FeatureWorkspacePlaceholder: React.FC<
  FeatureWorkspacePlaceholderProps
> = ({
  title,
  description,
  icon: Icon,
  dropzoneLabel,
  dropzoneHint,
  plannedCapabilities,
  allowMultiple = true,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [selectedFileNames, setSelectedFileNames] = useState<string[]>([]);
  const showToast = useUIStore((s) => s.showToast);

  const handleFilesSelected = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const names = Array.from(files).map((f) => f.name);
    setSelectedFileNames(names);
    showToast(
      `${names.length} file${names.length > 1 ? 's' : ''} staged for preview. Processing launches in a future phase.`,
      'info'
    );
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      {/* Back link & Section Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-2">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to Dashboard</span>
          </Link>

          <div className="flex items-start gap-3.5 pt-1">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--accent-soft)] text-[var(--accent-primary)]">
              <Icon className="h-5 w-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                <h2 className="text-xl font-semibold tracking-tight text-[var(--text-primary)]">
                  {title}
                </h2>
                <span className="text-xs text-[var(--text-muted)]">
                  · Coming in a future phase
                </span>
              </div>
              <p className="mt-1 max-w-2xl text-sm leading-relaxed text-[var(--text-secondary)]">
                {description}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Empty Workspace & Drag-and-Drop Zone */}
      <section className="surface-card surface-glass p-6 sm:p-8">
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            handleFilesSelected(e.dataTransfer.files);
          }}
          className={`flex min-h-[280px] flex-col items-center justify-center rounded-[var(--radius-lg)] border-2 border-dashed px-6 py-12 text-center transition-colors duration-150 ${
            isDragging
              ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]'
              : 'border-[var(--border-strong)] bg-[var(--bg-elevated)]/45 hover:border-[var(--accent-secondary)]'
          }`}
        >
          <div className="flex h-12 w-12 items-center justify-center rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--accent-primary)] shadow-sm">
            <Upload className="h-5 w-5" />
          </div>

          <h3 className="mt-4 text-base font-semibold text-[var(--text-primary)]">
            {dropzoneLabel}
          </h3>
          <p className="mt-1.5 max-w-md text-sm text-[var(--text-secondary)]">
            {dropzoneHint}
          </p>

          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,application/pdf"
            multiple={allowMultiple}
            className="hidden"
            onChange={(e) => {
              handleFilesSelected(e.target.files);
              e.target.value = '';
            }}
          />

          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <Button
              variant="primary"
              size="md"
              leftIcon={<FolderOpen className="h-4 w-4" />}
              onClick={() => fileInputRef.current?.click()}
            >
              Browse Files
            </Button>
          </div>

          {selectedFileNames.length > 0 ? (
            <div className="mt-6 w-full max-w-md border-t border-[var(--border-subtle)] pt-4 text-left">
              <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
                <span>Selected for UI preview ({selectedFileNames.length})</span>
                <button
                  type="button"
                  onClick={() => setSelectedFileNames([])}
                  className="text-[var(--accent-primary)] hover:underline"
                >
                  Clear
                </button>
              </div>
              <ul className="mt-2 space-y-1 text-xs text-[var(--text-primary)]">
                {selectedFileNames.map((name, idx) => (
                  <li key={`${name}-${idx}`} className="truncate font-mono-tabular">
                    {name}
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <p className="mt-5 text-xs text-[var(--text-muted)]">
              Local file processing is disabled in Phase 1 · Coming in a future phase
            </p>
          )}
        </div>
      </section>

      {/* Planned Capabilities List (Clean hairline dividers, no nested card boxes) */}
      <section className="surface-card p-6">
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-3">
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">
            Planned Workspace Architecture
          </h3>
          <span className="text-xs text-[var(--text-muted)]">
            Offline Rust Engine Roadmap
          </span>
        </div>
        <ul className="divide-y divide-[var(--border-subtle)]">
          {plannedCapabilities.map((item, idx) => (
            <li
              key={item}
              className="flex items-baseline gap-3 py-3 text-sm text-[var(--text-secondary)]"
            >
              <span className="font-mono-tabular text-xs font-medium text-[var(--text-muted)]">
                {String(idx + 1).padStart(2, '0')}.
              </span>
              <span>{item}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
};
