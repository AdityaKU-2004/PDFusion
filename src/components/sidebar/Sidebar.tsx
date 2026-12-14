import React from 'react';
import {
  BookOpen,
  Combine,
  FileCode2,
  History,
  Info,
  Layers,
  LayoutDashboard,
  LayoutGrid,
  Minimize2,
  PanelLeftClose,
  PanelLeftOpen,
  Scissors,
  Settings,
  ShieldOff,
  Stamp,
  X,
  type LucideIcon,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { PdfusionLogo } from '@/src/components/common/PdfusionLogo';
import { APP_ROUTES } from '@/src/routes/navigationConfig';
import { useNavigationStore } from '@/src/stores';
import { SidebarItem } from './SidebarItem';

const ROUTE_ICONS: Record<string, LucideIcon> = {
  dashboard: LayoutDashboard,
  workspace: LayoutGrid,
  viewer: BookOpen,
  merge: Combine,
  split: Scissors,
  organize: Layers,
  redact: ShieldOff,
  compress: Minimize2,
  metadata: FileCode2,
  flatten: Stamp,
  history: History,
  settings: Settings,
  about: Info,
};

export const Sidebar: React.FC = () => {
  const sidebarCollapsed = useNavigationStore((s) => s.sidebarCollapsed);
  const mobileSidebarOpen = useNavigationStore((s) => s.mobileSidebarOpen);
  const toggleSidebarCollapsed = useNavigationStore(
    (s) => s.toggleSidebarCollapsed
  );
  const setMobileSidebarOpen = useNavigationStore((s) => s.setMobileSidebarOpen);

  const mainRoutes = APP_ROUTES.filter((r) => r.group === 'main');
  const toolRoutes = APP_ROUTES.filter((r) => r.group === 'tools');
  const bottomRoutes = APP_ROUTES.filter((r) => r.group === 'bottom');

  const closeMobile = () => setMobileSidebarOpen(false);

  const renderSidebarBody = (collapsed: boolean, isMobileDrawer: boolean) => (
    <div className="flex h-full flex-col bg-[var(--bg-sidebar)] border-r border-[var(--border-subtle)] select-none">
      {/* Brand Section */}
      <div
        className={`flex h-16 shrink-0 items-center border-b border-[var(--border-subtle)] ${
          collapsed ? 'justify-center px-2' : 'justify-between px-4'
        }`}
      >
        <Link
          to="/"
          onClick={closeMobile}
          className="flex items-center gap-2.5 overflow-hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] rounded-[var(--radius-sm)]"
        >
          <PdfusionLogo size={30} className="shrink-0" />
          {!collapsed ? (
            <span className="font-display text-[17px] font-bold tracking-tight text-[var(--text-primary)] whitespace-nowrap">
              PDFusion
            </span>
          ) : null}
        </Link>

        {!isMobileDrawer && !collapsed ? (
          <button
            type="button"
            onClick={toggleSidebarCollapsed}
            aria-label="Collapse sidebar"
            title="Collapse sidebar"
            className="flex h-8 w-8 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]"
          >
            <PanelLeftClose className="h-4 w-4" />
          </button>
        ) : null}

        {isMobileDrawer ? (
          <button
            type="button"
            onClick={closeMobile}
            aria-label="Close navigation menu"
            className="flex h-8 w-8 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        ) : null}
      </div>

      {/* Expand button when collapsed */}
      {!isMobileDrawer && collapsed ? (
        <div className="flex justify-center pt-3 pb-1">
          <button
            type="button"
            onClick={toggleSidebarCollapsed}
            aria-label="Expand sidebar"
            title="Expand sidebar"
            className="flex h-8 w-8 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]"
          >
            <PanelLeftOpen className="h-4 w-4" />
          </button>
        </div>
      ) : null}

      {/* Scrollable Navigation Sections */}
      <nav
        aria-label="Primary Sidebar Navigation"
        className="flex-1 space-y-6 overflow-y-auto px-3 py-4"
      >
        <div>
          {!collapsed ? (
            <p className="mb-2 px-3 text-[11px] font-medium tracking-wide text-[var(--text-muted)]">
              Workspace
            </p>
          ) : null}
          <div className="space-y-1">
            {mainRoutes.map((route) => (
              <SidebarItem
                key={route.id}
                to={route.path}
                label={route.label}
                icon={ROUTE_ICONS[route.id] ?? LayoutDashboard}
                collapsed={collapsed}
                onNavigate={isMobileDrawer ? closeMobile : undefined}
              />
            ))}
          </div>
        </div>

        <div className="border-t border-[var(--border-subtle)] pt-4">
          {!collapsed ? (
            <p className="mb-2 px-3 text-[11px] font-medium tracking-wide text-[var(--text-muted)]">
              Document Tools
            </p>
          ) : null}
          <div className="space-y-1">
            {toolRoutes.map((route) => (
              <SidebarItem
                key={route.id}
                to={route.path}
                label={route.label}
                icon={ROUTE_ICONS[route.id] ?? FileCode2}
                collapsed={collapsed}
                onNavigate={isMobileDrawer ? closeMobile : undefined}
              />
            ))}
          </div>
        </div>
      </nav>

      {/* Bottom Navigation */}
      <div className="shrink-0 border-t border-[var(--border-subtle)] px-3 py-3">
        <div className="space-y-1">
          {bottomRoutes.map((route) => (
            <SidebarItem
              key={route.id}
              to={route.path}
              label={route.label}
              icon={ROUTE_ICONS[route.id] ?? Settings}
              collapsed={collapsed}
              onNavigate={isMobileDrawer ? closeMobile : undefined}
            />
          ))}
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Fixed Sidebar */}
      <aside
        className={`hidden lg:block shrink-0 transition-[width] duration-200 ease-out ${
          sidebarCollapsed ? 'w-[72px]' : 'w-[252px]'
        }`}
      >
        <div
          className={`fixed inset-y-0 left-0 z-30 transition-[width] duration-200 ease-out ${
            sidebarCollapsed ? 'w-[72px]' : 'w-[252px]'
          }`}
        >
          {renderSidebarBody(sidebarCollapsed, false)}
        </div>
      </aside>

      {/* Mobile / Compact Drawer Sidebar */}
      {mobileSidebarOpen ? (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-[1px]"
            onClick={closeMobile}
            aria-hidden="true"
          />
          <aside className="relative z-50 h-full w-[264px]">
            {renderSidebarBody(false, true)}
          </aside>
        </div>
      ) : null}
    </>
  );
};
