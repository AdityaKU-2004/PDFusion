import React from 'react';
import {
  ArrowUpRight,
  Combine,
  FileCode2,
  FolderKanban,
  Layers,
  Minimize2,
  Scissors,
  ShieldOff,
  Stamp,
  type LucideIcon,
} from 'lucide-react';
import { motion } from 'motion/react';
import { Link } from 'react-router-dom';

interface QuickActionItem {
  id: string;
  title: string;
  description: string;
  to: string;
  icon: LucideIcon;
}

const QUICK_ACTIONS: QuickActionItem[] = [
  {
    id: 'workspace',
    title: 'Thumbnail Workspace',
    description: 'Open multiple PDFs and visually arrange, copy, or compare pages.',
    to: '/workspace',
    icon: FolderKanban,
  },
  {
    id: 'merge',
    title: 'Merge PDFs',
    description: 'Combine multiple PDF files into a single ordered document.',
    to: '/merge',
    icon: Combine,
  },
  {
    id: 'split',
    title: 'Split PDF',
    description: 'Extract specific page ranges or separate individual pages.',
    to: '/split',
    icon: Scissors,
  },
  {
    id: 'organize',
    title: 'Organize Pages',
    description: 'Reorder, rotate, or delete pages with thumbnail precision.',
    to: '/organize',
    icon: Layers,
  },
  {
    id: 'redact',
    title: 'Redact PDF',
    description: 'Permanently scrub confidential text and sensitive regions.',
    to: '/redact',
    icon: ShieldOff,
  },
  {
    id: 'compress',
    title: 'Compress PDF',
    description: 'Optimize document size while keeping text and graphics crisp.',
    to: '/compress',
    icon: Minimize2,
  },
  {
    id: 'metadata',
    title: 'Metadata & Security',
    description: 'Inspect and strip author, software, and hidden file properties.',
    to: '/metadata',
    icon: FileCode2,
  },
  {
    id: 'flatten',
    title: 'Flatten PDF',
    description: 'Bake fillable forms, annotations, and layers into static pages.',
    to: '/flatten',
    icon: Stamp,
  },
];

export const QuickActionsGrid: React.FC = () => {
  return (
    <section aria-labelledby="quick-actions-heading" className="space-y-3">
      <div className="flex items-baseline justify-between gap-2">
        <h3
          id="quick-actions-heading"
          className="text-sm font-semibold text-[var(--text-primary)]"
        >
          Quick Actions
        </h3>
        <span className="text-xs text-[var(--text-muted)]">
          Select a workflow to open its workspace
        </span>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {QUICK_ACTIONS.map((action) => {
          const Icon = action.icon;
          return (
            <motion.div
              key={action.id}
              whileHover={{ y: -2 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            >
              <Link
                to={action.to}
                className="surface-card group flex h-full flex-col justify-between p-5 transition-colors duration-150 hover:border-[var(--accent-primary)]/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-[var(--accent-soft)] text-[var(--accent-primary)] transition-colors group-hover:bg-[var(--accent-primary)] group-hover:text-white">
                    <Icon className="h-5 w-5" />
                  </div>
                  <ArrowUpRight className="h-4 w-4 shrink-0 text-[var(--text-muted)] transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-[var(--accent-primary)]" />
                </div>

                <div className="mt-4">
                  <h4 className="text-[15px] font-semibold text-[var(--text-primary)]">
                    {action.title}
                  </h4>
                  <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                    {action.description}
                  </p>
                </div>
              </Link>
            </motion.div>
          );
        })}
      </div>
    </section>
  );
};
