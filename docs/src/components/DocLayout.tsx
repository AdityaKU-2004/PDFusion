import { ArrowLeft, ArrowRight, ArrowUp, ChevronRight } from 'lucide-react';
import { type ReactNode, useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { getAdjacentPages, getPageMeta } from '@/data/navigation';

interface DocLayoutProps {
  children: ReactNode;
}

export function DocLayout({ children }: DocLayoutProps) {
  const location = useLocation();
  const meta = getPageMeta(location.pathname);
  const { prev, next } = getAdjacentPages(location.pathname);
  const [showTop, setShowTop] = useState(false);

  useEffect(() => {
    if (meta) {
      document.title = `${meta.title} — PDFusion Docs`;
      const descEl = document.querySelector('meta[name="description"]');
      if (descEl) {
        descEl.setAttribute('content', meta.description);
      }
    }
  }, [meta]);

  useEffect(() => {
    const onScroll = () => setShowTop(window.scrollY > 360);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <article className="mx-auto w-full max-w-4xl px-4 py-8 sm:px-8 sm:py-10 lg:px-10">
      {meta ? (
        <nav
          aria-label="Breadcrumb"
          className="mb-6 flex flex-wrap items-center gap-1.5 text-xs text-[var(--docs-text-muted)]"
        >
          <Link to="/" className="hover:text-[var(--docs-text)]">
            Home
          </Link>
          <ChevronRight className="h-3.5 w-3.5 shrink-0" />
          <span>{meta.section}</span>
          <ChevronRight className="h-3.5 w-3.5 shrink-0" />
          <span className="font-medium text-[var(--docs-text)]">{meta.title}</span>
        </nav>
      ) : null}

      {meta ? (
        <header className="mb-8 border-b border-[var(--docs-border)] pb-6">
          <h1 className="text-3xl font-bold tracking-tight text-[var(--docs-text)] sm:text-4xl">
            {meta.title}
          </h1>
          <p className="mt-3 max-w-2xl text-base leading-relaxed text-[var(--docs-text-secondary)]">
            {meta.description}
          </p>
        </header>
      ) : null}

      <div className="docs-prose space-y-6">{children}</div>

      {(prev || next) && (
        <div className="mt-12 grid grid-cols-1 gap-4 border-t border-[var(--docs-border)] pt-8 sm:grid-cols-2">
          {prev ? (
            <Link
              to={prev.path}
              className="docs-card group flex flex-col gap-1 rounded-xl p-4 transition-colors hover:border-[var(--docs-border-strong)]"
            >
              <span className="inline-flex items-center gap-1 text-xs text-[var(--docs-text-muted)]">
                <ArrowLeft className="h-3.5 w-3.5" />
                Previous
              </span>
              <span className="text-sm font-semibold text-[var(--docs-text)] group-hover:text-[var(--docs-accent)]">
                {prev.title}
              </span>
            </Link>
          ) : (
            <div />
          )}

          {next ? (
            <Link
              to={next.path}
              className="docs-card group flex flex-col items-end gap-1 rounded-xl p-4 text-right transition-colors hover:border-[var(--docs-border-strong)]"
            >
              <span className="inline-flex items-center gap-1 text-xs text-[var(--docs-text-muted)]">
                Next
                <ArrowRight className="h-3.5 w-3.5" />
              </span>
              <span className="text-sm font-semibold text-[var(--docs-text)] group-hover:text-[var(--docs-accent)]">
                {next.title}
              </span>
            </Link>
          ) : null}
        </div>
      )}

      {showTop ? (
        <button
          type="button"
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          aria-label="Scroll to top"
          className="fixed right-6 bottom-6 z-30 inline-flex h-10 w-10 items-center justify-center rounded-full border border-[var(--docs-border-strong)] bg-[var(--docs-bg)] text-[var(--docs-text-secondary)] shadow-lg transition-colors hover:text-[var(--docs-accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--docs-accent)]"
        >
          <ArrowUp className="h-4 w-4" />
        </button>
      ) : null}
    </article>
  );
}
