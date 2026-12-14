import React, { useEffect } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Info,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useNotificationStore } from '@/src/stores';

export const ToastHost: React.FC = () => {
  const activeToast = useNotificationStore((s) => s.activeToast);
  const dismissToast = useNotificationStore((s) => s.dismissToast);

  useEffect(() => {
    if (!activeToast) return;
    const duration = activeToast.tone === 'error' ? 5400 : 3800;
    const timer = window.setTimeout(() => {
      dismissToast();
    }, duration);
    return () => window.clearTimeout(timer);
  }, [activeToast, dismissToast]);

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed bottom-5 right-5 z-50 flex max-w-sm flex-col gap-2"
    >
      <AnimatePresence>
        {activeToast ? (
          <motion.div
            key={activeToast.id}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            transition={{ duration: 0.16 }}
            className="pointer-events-auto flex items-start gap-3 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-card)] px-4 py-3 text-sm text-[var(--text-primary)] shadow-[var(--shadow-elevated)]"
          >
            {activeToast.tone === 'success' ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--success-fg)]" />
            ) : activeToast.tone === 'warning' ? (
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--warning-fg)]" />
            ) : activeToast.tone === 'error' ? (
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--danger-fg)]" />
            ) : (
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-primary)]" />
            )}

            <div className="min-w-0 flex-1">
              {activeToast.title ? (
                <p className="text-xs font-semibold text-[var(--text-primary)]">
                  {activeToast.title}
                </p>
              ) : null}
              <p className="mt-0.5 text-xs leading-snug text-[var(--text-secondary)]">
                {activeToast.message}
              </p>
            </div>

            <button
              type="button"
              onClick={dismissToast}
              aria-label="Dismiss notification"
              className="rounded p-1 text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
};
