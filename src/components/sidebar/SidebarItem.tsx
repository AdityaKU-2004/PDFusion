import React from 'react';
import { NavLink } from 'react-router-dom';
import type { LucideIcon } from 'lucide-react';

interface SidebarItemProps {
  to: string;
  label: string;
  icon: LucideIcon;
  collapsed: boolean;
  onNavigate?: () => void;
}

export const SidebarItem: React.FC<SidebarItemProps> = ({
  to,
  label,
  icon: Icon,
  collapsed,
  onNavigate,
}) => {
  return (
    <NavLink
      to={to}
      end={to === '/'}
      onClick={onNavigate}
      title={collapsed ? label : undefined}
      className={({ isActive }) =>
        `group relative flex h-10 items-center rounded-[var(--radius-md)] transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] ${
          collapsed ? 'justify-center px-0' : 'gap-3 px-3'
        } ${
          isActive
            ? 'bg-[var(--accent-soft)] text-[var(--accent-primary)] font-medium'
            : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
        }`
      }
    >
      {({ isActive }) => (
        <>
          <Icon
            className={`h-[18px] w-[18px] shrink-0 transition-colors duration-150 ${
              isActive
                ? 'text-[var(--accent-primary)]'
                : 'text-[var(--text-muted)] group-hover:text-[var(--text-primary)]'
            }`}
          />
          {!collapsed ? (
            <span className="truncate whitespace-nowrap text-[13.5px] leading-none">
              {label}
            </span>
          ) : null}

          {collapsed ? (
            <span
              role="tooltip"
              className="pointer-events-none absolute left-full z-50 ml-3 hidden whitespace-nowrap rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] shadow-[var(--shadow-elevated)] group-hover:block"
            >
              {label}
            </span>
          ) : null}
        </>
      )}
    </NavLink>
  );
};
