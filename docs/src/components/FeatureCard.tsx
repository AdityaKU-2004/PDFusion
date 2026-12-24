import { ArrowRight, type LucideIcon } from 'lucide-react';
import { Link } from 'react-router-dom';

interface FeatureCardProps {
  title: string;
  description: string;
  to: string;
  icon: LucideIcon;
  meta?: string;
  className?: string;
}

export function FeatureCard({
  title,
  description,
  to,
  icon: Icon,
  meta,
  className = '',
}: FeatureCardProps) {
  return (
    <Link
      to={to}
      className={`docs-card group flex flex-col justify-between rounded-xl p-5 transition-colors hover:border-[var(--docs-border-strong)] ${className}`}
    >
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--docs-accent-soft)] text-[var(--docs-accent)]">
            <Icon className="h-4.5 w-4.5" />
          </div>
          {meta ? (
            <span className="text-xs font-medium text-[var(--docs-text-muted)]">
              {meta}
            </span>
          ) : null}
        </div>
        <div className="space-y-1.5">
          <h3 className="text-base font-semibold tracking-tight text-[var(--docs-text)]">
            {title}
          </h3>
          <p className="text-sm leading-relaxed text-[var(--docs-text-secondary)]">
            {description}
          </p>
        </div>
      </div>
      <div className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--docs-accent)]">
        <span>Read guide</span>
        <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
      </div>
    </Link>
  );
}
