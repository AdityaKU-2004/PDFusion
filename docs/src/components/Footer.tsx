import { Link } from 'react-router-dom';
import { ISSUES_URL, RELEASES_URL, REPO_URL } from '@/data/navigation';

export function Footer() {
  return (
    <footer className="border-t border-[var(--docs-border)] bg-[var(--docs-sidebar)]">
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <img
                src={`${import.meta.env.BASE_URL}logo.svg`}
                alt="PDFusion"
                className="h-5 w-5"
              />
              <span className="text-sm font-semibold text-[var(--docs-text)]">
                PDFusion
              </span>
            </div>
            <p className="text-xs text-[var(--docs-text-muted)]">
              Your Documents. Your Control. · Local-first PDF toolkit for Linux.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs font-medium text-[var(--docs-text-secondary)]">
            <Link to="/installation" className="hover:text-[var(--docs-text)]">
              Installation
            </Link>
            <Link to="/privacy-security" className="hover:text-[var(--docs-text)]">
              Privacy &amp; Security
            </Link>
            <Link to="/about" className="hover:text-[var(--docs-text)]">
              Contributing
            </Link>
            <a
              href={RELEASES_URL}
              target="_blank"
              rel="noreferrer"
              className="hover:text-[var(--docs-text)]"
            >
              Releases
            </a>
            <a
              href={ISSUES_URL}
              target="_blank"
              rel="noreferrer"
              className="hover:text-[var(--docs-text)]"
            >
              Report Issue
            </a>
            <a
              href={REPO_URL}
              target="_blank"
              rel="noreferrer"
              className="hover:text-[var(--docs-text)]"
            >
              GitHub
            </a>
          </div>
        </div>
        <div className="mt-6 border-t border-[var(--docs-border)] pt-5 text-xs text-[var(--docs-text-muted)]">
          © 2026 PDFusion · Documentation site built for GitHub Pages.
        </div>
      </div>
    </footer>
  );
}
