import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  RefreshCw,
  Terminal,
} from 'lucide-react';
import { Button } from '@/src/components/ui/Button';
import type { GhostscriptStatus } from '@/src/types';

interface GhostscriptBannerProps {
  status: GhostscriptStatus | null;
  checking: boolean;
  onRefresh: () => void;
}

export const GhostscriptBanner: React.FC<GhostscriptBannerProps> = ({
  status,
  checking,
  onRefresh,
}) => {
  if (!status && !checking) return null;

  if (checking && !status) {
    return (
      <div className="surface-card flex items-center justify-between gap-3 px-4 py-2.5 text-xs text-[var(--text-secondary)]">
        <div className="flex items-center gap-2">
          <RefreshCw className="h-3.5 w-3.5 animate-spin text-[var(--accent-primary)]" />
          <span>Checking local Ghostscript engine availability...</span>
        </div>
      </div>
    );
  }

  if (!status) return null;

  if (status.installed && status.supported) {
    return (
      <div className="surface-card flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--success-fg)]" />
          <span className="font-semibold text-[var(--text-primary)]">
            Ghostscript Engine Ready
          </span>
          {status.version ? (
            <>
              <span aria-hidden="true" className="text-[var(--text-muted)]">
                ·
              </span>
              <span className="font-mono-tabular text-[var(--text-secondary)]">
                v{status.version}
              </span>
            </>
          ) : null}
          {status.executablePath ? (
            <>
              <span aria-hidden="true" className="text-[var(--text-muted)]">
                ·
              </span>
              <span
                title={status.executablePath}
                className="max-w-[260px] truncate font-mono-tabular text-[var(--text-muted)]"
              >
                {status.executablePath}
              </span>
            </>
          ) : null}
        </div>
        <Button
          variant="ghost"
          size="sm"
          leftIcon={
            <RefreshCw className={`h-3.5 w-3.5 ${checking ? 'animate-spin' : ''}`} />
          }
          onClick={onRefresh}
          disabled={checking}
        >
          Re-check
        </Button>
      </div>
    );
  }

  return (
    <div className="rounded-[var(--radius-lg)] border border-[var(--warning-fg)]/35 bg-[var(--warning-fg)]/8 p-4">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
        <div className="flex items-start gap-3">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--warning-fg)]" />
          <div className="space-y-1.5 text-xs">
            <div className="font-semibold text-[var(--text-primary)]">
              {status.installed
                ? 'Ghostscript Version Upgrade Recommended'
                : 'Ghostscript Required for Local PDF Compression'}
            </div>
            <p className="leading-relaxed text-[var(--text-secondary)]">
              {status.message} Other PDFusion tools (Merge, Split, Organize, and Redact) continue to operate normally.
            </p>
            <div className="flex items-center gap-2 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-2 font-mono-tabular text-[11px] text-[var(--text-primary)]">
              <Terminal className="h-3.5 w-3.5 shrink-0 text-[var(--accent-primary)]" />
              <code className="select-all">
                sudo apt update && sudo apt install -y ghostscript
              </code>
            </div>
          </div>
        </div>
        <Button
          variant="secondary"
          size="sm"
          leftIcon={
            <RefreshCw className={`h-3.5 w-3.5 ${checking ? 'animate-spin' : ''}`} />
          }
          onClick={onRefresh}
          disabled={checking}
          className="shrink-0 self-start"
        >
          Re-check
        </Button>
      </div>
    </div>
  );
};
