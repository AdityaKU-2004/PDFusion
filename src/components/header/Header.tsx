import React, { useEffect, useRef, useState } from 'react';
import { Bell, ChevronRight, Menu, Moon, Settings, Sun } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { findRouteByPath } from '@/src/routes/navigationConfig';
import { useNavigationStore, useThemeStore, useUIStore } from '@/src/stores';

export const Header: React.FC = () => {
  const location = useLocation();
  const currentRoute = findRouteByPath(location.pathname);

  const theme = useThemeStore((s) => s.theme);
  const toggleTheme = useThemeStore((s) => s.toggleTheme);
  const setMobileSidebarOpen = useNavigationStore((s) => s.setMobileSidebarOpen);

  const notices = useUIStore((s) => s.notices);
  const markAllNoticesRead = useUIStore((s) => s.markAllNoticesRead);
  const unreadCount = notices.filter((n) => !n.read).length;

  const [noticesOpen, setNoticesOpen] = useState(false);
  const popoverRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!noticesOpen) return;
    const handleOutside = (event: MouseEvent) => {
      if (
        popoverRef.current &&
        !popoverRef.current.contains(event.target as Node)
      ) {
        setNoticesOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [noticesOpen]);

  return (
    <header className="sticky top-0 z-20 flex h-16 shrink-0 items-center justify-between gap-4 border-b border-[var(--border-subtle)] bg-[var(--bg-secondary)]/90 px-4 backdrop-blur-md sm:px-6">
      {/* Left: Mobile Menu Trigger + Breadcrumb & Page Title */}
      <div className="flex min-w-0 items-center gap-3">
        <button
          type="button"
          onClick={() => setMobileSidebarOpen(true)}
          aria-label="Open navigation menu"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)] lg:hidden"
        >
          <Menu className="h-4 w-4" />
        </button>

        <div className="min-w-0">
          {currentRoute.breadcrumbParent ? (
            <nav
              aria-label="Breadcrumb"
              className="flex items-center gap-1.5 text-xs text-[var(--text-muted)]"
            >
              <Link
                to="/"
                className="transition-colors hover:text-[var(--text-primary)] whitespace-nowrap"
              >
                PDFusion
              </Link>
              <ChevronRight className="h-3 w-3 shrink-0" />
              <span className="truncate">{currentRoute.breadcrumbParent}</span>
            </nav>
          ) : null}
          <h1 className="truncate text-base font-semibold tracking-tight text-[var(--text-primary)] sm:text-[17px]">
            {currentRoute.label}
          </h1>
        </div>
      </div>

      {/* Right: Application Controls (Theme, Notifications, Settings) */}
      <div className="flex shrink-0 items-center gap-2">
        {/* Theme Toggle */}
        <button
          type="button"
          onClick={toggleTheme}
          aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
          title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
          className="inline-flex h-9 items-center gap-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]"
        >
          {theme === 'dark' ? (
            <>
              <Sun className="h-4 w-4 text-[var(--accent-highlight)]" />
              <span className="hidden sm:inline">Light</span>
            </>
          ) : (
            <>
              <Moon className="h-4 w-4 text-[var(--accent-primary)]" />
              <span className="hidden sm:inline">Dark</span>
            </>
          )}
        </button>

        {/* Workspace Notifications Popover */}
        <div className="relative" ref={popoverRef}>
          <button
            type="button"
            onClick={() => setNoticesOpen((prev) => !prev)}
            aria-label="Workspace notifications"
            aria-expanded={noticesOpen}
            title="Workspace notifications"
            className="relative flex h-9 w-9 items-center justify-center rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]"
          >
            <Bell className="h-4 w-4" />
            {unreadCount > 0 ? (
              <span className="sr-only">{unreadCount} unread notifications</span>
            ) : null}
          </button>

          {noticesOpen ? (
            <div className="absolute right-0 mt-2 w-80 rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4 shadow-[var(--shadow-elevated)]">
              <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-2.5">
                <span className="text-sm font-semibold text-[var(--text-primary)]">
                  Workspace Updates
                </span>
                {unreadCount > 0 ? (
                  <button
                    type="button"
                    onClick={markAllNoticesRead}
                    className="text-xs font-medium text-[var(--accent-primary)] hover:underline"
                  >
                    Mark all read
                  </button>
                ) : (
                  <span className="text-xs text-[var(--text-muted)]">
                    All caught up
                  </span>
                )}
              </div>

              <div className="mt-3 space-y-3">
                {notices.map((notice) => (
                  <div
                    key={notice.id}
                    className={`rounded-[var(--radius-md)] p-2.5 text-xs ${
                      notice.read
                        ? 'bg-transparent text-[var(--text-secondary)]'
                        : 'bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium">{notice.title}</span>
                      <span className="text-[11px] text-[var(--text-muted)]">
                        {notice.timestampLabel}
                      </span>
                    </div>
                    <p className="mt-1 leading-relaxed text-[var(--text-secondary)]">
                      {notice.detail}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          ) : null}
        </div>

        {/* Settings Shortcut */}
        <Link
          to="/settings"
          aria-label="Open Settings"
          title="Settings"
          className="flex h-9 w-9 items-center justify-center rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]"
        >
          <Settings className="h-4 w-4" />
        </Link>
      </div>
    </header>
  );
};
