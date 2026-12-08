import React from 'react';
import { ArrowRight, Combine } from 'lucide-react';
import { Link } from 'react-router-dom';
import { PdfusionLogo } from '@/src/components/common/PdfusionLogo';
import { Button } from '@/src/components/ui/Button';

export const WelcomeBanner: React.FC = () => {
  return (
    <section className="surface-card surface-glass relative overflow-hidden p-6 sm:p-7">
      <div className="flex flex-col justify-between gap-6 md:flex-row md:items-center">
        <div className="flex items-start gap-4">
          <PdfusionLogo size={44} className="mt-0.5 shrink-0" />
          <div className="space-y-1.5">
            <p className="text-xs font-medium text-[var(--accent-primary)]">
              Your Documents. Your Control.
            </p>
            <h2 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
              Welcome to PDFusion
            </h2>
            <p className="max-w-2xl text-sm leading-relaxed text-[var(--text-secondary)]">
              Everything you need to manage your PDF documents in one place.
            </p>
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-3">
          <Link to="/merge">
            <Button
              variant="primary"
              size="md"
              leftIcon={<Combine className="h-4 w-4" />}
            >
              Merge PDFs
            </Button>
          </Link>
          <Link
            to="/settings"
            className="inline-flex h-9 items-center gap-1.5 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3.5 text-sm font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)] whitespace-nowrap shrink-0"
          >
            <span>Preferences</span>
            <ArrowRight className="h-3.5 w-3.5 text-[var(--text-muted)]" />
          </Link>
        </div>
      </div>
    </section>
  );
};
