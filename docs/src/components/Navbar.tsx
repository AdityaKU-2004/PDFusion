import { Menu, Search as SearchIcon, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { REPO_URL } from '@/data/navigation';
import { Search } from './Search';
import { ThemeToggle } from './ThemeToggle';

interface NavbarProps {
  mobileMenuOpen: boolean;
  onToggleMobileMenu: () => void;
}

export function Navbar({ mobileMenuOpen, onToggleMobileMenu }: NavbarProps) {
  const [searchOpen, setSearchOpen] = useState(false);
  const location = useLocation();

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const navLinkClass = (active: boolean) =>
    `whitespace-nowrap shrink-0 text-sm font-medium transition-colors ${
      active
        ? 'text-[var(--docs-accent)]'
        : 'text-[var(--docs-text-secondary)] hover:text-[var(--docs-text)]'
    }`;

  return (
    <>
      <header className="docs-glass sticky top-0 z-40 border-b border-[var(--docs-border)]">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-6 px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={onToggleMobileMenu}
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--docs-border)] text-[var(--docs-text-secondary)] hover:text-[var(--docs-text)] lg:hidden"
            >
              {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
            <Link
              to="/"
              className="flex shrink-0 items-center gap-2.5 whitespace-nowrap font-bold tracking-tight text-[var(--docs-text)]"
            >
              <img
                src={`${import.meta.env.BASE_URL}logo.svg`}
                alt="PDFusion logo"
                className="h-7 w-7 shrink-0"
              />
              <span className="text-[17px]">PDFusion</span>
            </Link>
          </div>

          <nav className="hidden items-center gap-7 md:flex">
            <Link
              to="/getting-started"
              className={navLinkClass(
                location.pathname === '/getting-started' ||
                  location.pathname === '/installation'
              )}
            >
              Docs
            </Link>
            <Link
              to="/features"
              className={navLinkClass(location.pathname.startsWith('/features'))}
            >
              Features
            </Link>
            <Link
              to="/privacy-security"
              className={navLinkClass(location.pathname === '/privacy-security')}
            >
              Privacy
            </Link>
            <a
              href={REPO_URL}
              target="_blank"
              rel="noreferrer"
              className={navLinkClass(false)}
            >
              GitHub
            </a>
          </nav>

          <div className="flex shrink-0 items-center gap-2.5">
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              aria-label="Search documentation"
              className="inline-flex h-9 shrink-0 items-center gap-2 rounded-lg border border-[var(--docs-border)] bg-[var(--docs-surface)] px-3 text-xs font-medium text-[var(--docs-text-muted)] transition-colors hover:border-[var(--docs-border-strong)] hover:text-[var(--docs-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--docs-accent)]"
            >
              <SearchIcon className="h-3.5 w-3.5 shrink-0" />
              <span className="hidden sm:inline whitespace-nowrap">Search</span>
              <kbd className="hidden rounded border border-[var(--docs-border)] px-1.5 py-0.5 font-mono text-[10px] sm:inline">
                Ctrl K
              </kbd>
            </button>
            <ThemeToggle />
          </div>
        </div>
      </header>

      <Search open={searchOpen} onClose={() => setSearchOpen(false)} />
    </>
  );
}
