import { FileText, Search as SearchIcon, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ALL_DOC_PAGES } from '@/data/navigation';

interface SearchProps {
  open: boolean;
  onClose: () => void;
}

export function Search({ open, onClose }: SearchProps) {
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();

  useEffect(() => {
    if (open) {
      setQuery('');
      window.setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return ALL_DOC_PAGES.slice(0, 8);
    return ALL_DOC_PAGES.filter((page) => {
      const haystack = [
        page.title,
        page.section,
        page.description,
        ...page.keywords,
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [query]);

  if (!open) return null;

  const selectPage = (path: string) => {
    navigate(path);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/55 px-4 pt-20 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Search documentation"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl overflow-hidden rounded-2xl border border-[var(--docs-border-strong)] bg-[var(--docs-bg)] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 border-b border-[var(--docs-border)] px-4 py-3">
          <SearchIcon className="h-4 w-4 shrink-0 text-[var(--docs-text-muted)]" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search guides, commands, presets, or errors..."
            className="w-full bg-transparent text-sm text-[var(--docs-text)] placeholder:text-[var(--docs-text-muted)] focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close search"
            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-[var(--docs-text-muted)] transition-colors hover:bg-[var(--docs-elevated)] hover:text-[var(--docs-text)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-96 overflow-y-auto p-2">
          {results.length === 0 ? (
            <div className="px-4 py-10 text-center text-sm text-[var(--docs-text-muted)]">
              No documentation pages match &ldquo;{query}&rdquo;.
            </div>
          ) : (
            <ul className="space-y-0.5">
              {results.map((page) => (
                <li key={page.path}>
                  <button
                    type="button"
                    onClick={() => selectPage(page.path)}
                    className="flex w-full items-start gap-3 rounded-lg px-3 py-2.5 text-left transition-colors hover:bg-[var(--docs-elevated)]"
                  >
                    <FileText className="mt-0.5 h-4 w-4 shrink-0 text-[var(--docs-accent)]" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline gap-2">
                        <span className="truncate text-sm font-medium text-[var(--docs-text)]">
                          {page.title}
                        </span>
                        <span className="shrink-0 text-xs text-[var(--docs-text-muted)]">
                          {page.section}
                        </span>
                      </div>
                      <p className="mt-0.5 truncate text-xs text-[var(--docs-text-secondary)]">
                        {page.description}
                      </p>
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-[var(--docs-border)] px-4 py-2 text-xs text-[var(--docs-text-muted)]">
          <span>Navigate to any page in PDFusion Docs</span>
          <span className="font-mono">Esc to close</span>
        </div>
      </div>
    </div>
  );
}
