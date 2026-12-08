import React from 'react';
import {
  Activity,
  FileCheck2,
  Files,
  HardDriveDownload,
  type LucideIcon,
} from 'lucide-react';
import type { DashboardStat } from '@/src/types';

interface StatsGridProps {
  stats: DashboardStat[];
}

const STAT_ICONS: Record<DashboardStat['id'], LucideIcon> = {
  'total-docs': Files,
  'pdfs-processed': FileCheck2,
  'space-saved': HardDriveDownload,
  'recent-activity': Activity,
};

export const StatsGrid: React.FC<StatsGridProps> = ({ stats }) => {
  return (
    <section aria-labelledby="stats-heading" className="space-y-3">
      <div className="flex items-baseline justify-between gap-2">
        <h3
          id="stats-heading"
          className="text-sm font-semibold text-[var(--text-primary)]"
        >
          Workspace Metrics
        </h3>
        <span className="text-xs text-[var(--text-muted)]">
          Demonstration values · Phase 1 preview
        </span>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {stats.map((stat) => {
          const Icon = STAT_ICONS[stat.id];
          return (
            <div
              key={stat.id}
              className="surface-card flex flex-col justify-between p-5 transition-colors duration-150 hover:border-[var(--border-strong)]"
            >
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-medium text-[var(--text-secondary)]">
                  {stat.label}
                </span>
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-sm)] bg-[var(--bg-elevated)] text-[var(--accent-primary)]">
                  <Icon className="h-4 w-4" />
                </div>
              </div>

              <div className="mt-3">
                <div className="font-mono-tabular text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
                  {stat.value}
                </div>
                <p className="mt-1 text-xs text-[var(--text-muted)]">
                  {stat.context}
                </p>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
};
