import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Bell,
  CheckCircle2,
  ChevronRight,
  Info,
  Layers,
  Loader2,
  Menu,
  Moon,
  Settings,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { findRouteByPath } from '@/src/routes/navigationConfig';
import {
  useExportStore,
  useNavigationStore,
  useNotificationStore,
  useThemeStore,
} from '@/src/stores';
import type { NotificationTone } from '@/src/types';
import { formatShortDate } from '@/src/utils/format';

function renderToneIcon(tone: NotificationTone) {
  switch (tone) {
    case 'success':
      return <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--success-fg)]" />;
    case 'warning':
      return <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--warning-fg)]" />;
    case 'error':
      return <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--danger-fg)]" />;
    case 'info':
    default:
      return <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--accent-primary)]" />;
  }
}

export const Header: React.FC = () => {
  const location = useLocation();
  const currentRoute = findRouteByPath(location.pathname);

  const theme = useThemeStore((s) => s.theme);
  const toggleTheme = useThemeStore((s) => s.toggleTheme);
  const setMobileSidebarOpen = useNavigationStore((s) => s.setMobileSidebarOpen);

  const notifications = useNotificationStore((s) => s.notifications);
  const markAllRead = useNotificationStore((s) => s.markAllRead);
  const dismissNotification = useNotificationStore((s) => s.dismissNotification);
  const clearNotifications = useNotificationStore((s) => s.clearNotifications);
  const unreadCount = notifications.filter((n) => !n.read).length;

  const activeExportCount = useExportStore((s) => s.activeExportIds.length);
  const pendingExportCount = useExportStore(
    (s) => s.exportProgress.remainingCount
  );
  const setExportManagerOpen = useExportStore((s) => s.setManagerOpen);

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

      {/* Right: Application Controls (Export Queue, Theme, Notifications, Settings) */}
      <div className="flex shrink-0 items-center gap-2">
        {/* Global Unified Export Queue Launcher */}
        <button
          type="button"
          onClick={() => setExportManagerOpen(true)}
          aria-label="Open Export Queue"
          title="Open Export Manager & Queue"
          className="inline-flex h-9 items-center gap-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]"
        >
          {activeExportCount > 0 ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--accent-primary)]" />
          ) : (
            <Layers className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
          )}
          <span className="hidden sm:inline">
            {pendingExportCount > 0 ? `Queue (${pendingExportCount})` : 'Exports'}
          </span>
        </button>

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
            title="Notifications"
            className="inline-flex h-9 items-center gap-1.5 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]"
          >
            <Bell className="h-4 w-4" />
            {unreadCount > 0 ? (
              <span className="font-mono-tabular text-[11px] font-semibold text-[var(--accent-primary)]">
                {unreadCount}
              </span>
            ) : null}
          </button>

          {noticesOpen ? (
            <div className="absolute right-0 mt-2 w-80 rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4 shadow-[var(--shadow-elevated)] sm:w-96">
              <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-2.5">
                <span className="text-sm font-semibold text-[var(--text-primary)]">
                  Notifications
                </span>
                <div className="flex items-center gap-3 text-xs">
                  {unreadCount > 0 ? (
                    <button
                      type="button"
                      onClick={markAllRead}
                      className="font-medium text-[var(--accent-primary)] hover:underline whitespace-nowrap shrink-0"
                    >
                      Mark all read
                    </button>
                  ) : null}
                  {notifications.length > 0 ? (
                    <button
                      type="button"
                      onClick={clearNotifications}
                      aria-label="Clear notifications"
                      className="inline-flex items-center gap-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] whitespace-nowrap shrink-0"
                    >
                      <Trash2 className="h-3 w-3" />
                      <span>Clear</span>
                    </button>
                  ) : null}
                </div>
              </div>

              <div className="mt-3 max-h-80 space-y-2 overflow-y-auto pr-0.5">
                {notifications.length === 0 ? (
                  <p className="py-6 text-center text-xs text-[var(--text-muted)]">
                    No notifications yet.
                  </p>
                ) : (
                  notifications.slice(0, 20).map((notice) => (
                    <div
                      key={notice.id}
                      className={`group flex items-start gap-2.5 rounded-[var(--radius-md)] p-2.5 text-xs ${
                        notice.read
                          ? 'bg-transparent text-[var(--text-secondary)]'
                          : 'bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                      }`}
                    >
                      {renderToneIcon(notice.tone)}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate font-medium">
                            {notice.title}
                          </span>
                          <span className="shrink-0 font-mono-tabular text-[11px] text-[var(--text-muted)]">
                            {formatShortDate(notice.createdAt)}
                          </span>
                        </div>
                        <p className="mt-1 leading-relaxed text-[var(--text-secondary)]">
                          {notice.message}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => dismissNotification(notice.id)}
                        aria-label={`Dismiss ${notice.title}`}
                        className="rounded p-0.5 text-[var(--text-muted)] opacity-0 transition-opacity hover:text-[var(--text-primary)] group-hover:opacity-100 focus-visible:opacity-100"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  ))
                )}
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
