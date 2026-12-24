import { AlertTriangle, Info, ShieldCheck } from 'lucide-react';
import type { ReactNode } from 'react';

interface CalloutProps {
  variant?: 'info' | 'warning' | 'security';
  title: string;
  children: ReactNode;
}

export function Callout({ variant = 'info', title, children }: CalloutProps) {
  const styles = {
    info: {
      bg: 'var(--docs-accent-soft)',
      accent: 'var(--docs-accent)',
      Icon: Info,
    },
    warning: {
      bg: 'var(--docs-warn-soft)',
      accent: 'var(--docs-warn)',
      Icon: AlertTriangle,
    },
    security: {
      bg: 'var(--docs-secondary-soft)',
      accent: 'var(--docs-secondary)',
      Icon: ShieldCheck,
    },
  }[variant];

  const { Icon } = styles;

  return (
    <div
      className="my-5 rounded-xl border border-[var(--docs-border)] p-4 sm:p-5"
      style={{ backgroundColor: styles.bg }}
    >
      <div className="mb-1.5 flex items-center gap-2">
        <Icon className="h-4 w-4 shrink-0" style={{ color: styles.accent }} />
        <p className="text-sm font-semibold text-[var(--docs-text)]">{title}</p>
      </div>
      <div className="text-sm leading-relaxed text-[var(--docs-text-secondary)]">
        {children}
      </div>
    </div>
  );
}
