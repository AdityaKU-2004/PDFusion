import { X } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { NAV_SECTIONS } from '@/data/navigation';

interface SidebarProps {
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export function Sidebar({ mobileOpen, onCloseMobile }: SidebarProps) {
  const location = useLocation();

  const renderLinks = (onNavigate?: () => void) => (
    <div className="space-y-6">
      {NAV_SECTIONS.map((section) => (
        <div key={section.title} className="space-y-1.5">
          <p className="px-3 text-xs font-semibold text-[var(--docs-text-muted)]">
            {section.title}
          </p>
          <ul className="space-y-0.5">
            {section.items.map((item) => {
              const active = location.pathname === item.path;
              return (
                <li key={item.path}>
                  <Link
                    to={item.path}
                    onClick={onNavigate}
                    className={`block rounded-lg px-3 py-1.5 text-sm transition-colors whitespace-nowrap truncate ${
                      active
                        ? 'bg-[var(--docs-accent-soft)] font-semibold text-[var(--docs-accent)]'
                        : 'text-[var(--docs-text-secondary)] hover:bg-[var(--docs-elevated)] hover:text-[var(--docs-text)]'
                    }`}
                  >
                    {item.title}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </div>
  );

  return (
    <>
      <aside className="hidden w-64 shrink-0 border-r border-[var(--docs-border)] bg-[var(--docs-sidebar)] lg:block">
        <div className="sticky top-16 h-[calc(100vh-4rem)] overflow-y-auto px-4 py-7">
          {renderLinks()}
        </div>
      </aside>

      {mobileOpen ? (
        <div
          className="fixed inset-0 z-50 flex lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Documentation navigation"
        >
          <div
            className="fixed inset-0 bg-black/55 backdrop-blur-xs"
            onClick={onCloseMobile}
          />
          <aside className="relative z-10 flex h-full w-72 max-w-[85vw] flex-col border-r border-[var(--docs-border)] bg-[var(--docs-bg)]">
            <div className="flex h-16 items-center justify-between border-b border-[var(--docs-border)] px-4">
              <span className="text-sm font-semibold text-[var(--docs-text)]">
                Documentation
              </span>
              <button
                type="button"
                onClick={onCloseMobile}
                aria-label="Close sidebar"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--docs-text-secondary)] hover:bg-[var(--docs-elevated)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto px-3 py-5">
              {renderLinks(onCloseMobile)}
            </div>
          </aside>
        </div>
      ) : null}
    </>
  );
}
