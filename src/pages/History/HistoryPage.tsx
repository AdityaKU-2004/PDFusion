import React, { useMemo, useState } from 'react';
import { ArrowLeft, CheckCircle2, History } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useDocumentsStore } from '@/src/stores';
import { formatShortDate } from '@/src/utils/format';

export const HistoryPage: React.FC = () => {
  const history = useDocumentsStore((s) => s.history);
  const [operationFilter, setOperationFilter] = useState<string>('all');

  const operations = useMemo(() => {
    const unique = Array.from(new Set(history.map((item) => item.operation)));
    return ['all', ...unique];
  }, [history]);

  const filteredHistory = useMemo(() => {
    if (operationFilter === 'all') return history;
    return history.filter((item) => item.operation === operationFilter);
  }, [history, operationFilter]);

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="space-y-2">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to Dashboard</span>
        </Link>

        <div className="flex items-start gap-3.5 pt-1">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--accent-soft)] text-[var(--accent-primary)]">
            <History className="h-5 w-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <h2 className="text-xl font-semibold tracking-tight text-[var(--text-primary)]">
                Processing History
              </h2>
              <span className="text-xs text-[var(--text-muted)]">
                · Sample entries · Live logging coming in a future phase
              </span>
            </div>
            <p className="mt-1 text-sm text-[var(--text-secondary)]">
              Audit past local document operations, source files, and output size changes.
            </p>
          </div>
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="flex flex-wrap items-center gap-1.5 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-card)] p-1.5 w-fit">
        {operations.map((op) => (
          <button
            key={op}
            type="button"
            onClick={() => setOperationFilter(op)}
            className={`rounded-[var(--radius-sm)] px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              operationFilter === op
                ? 'bg-[var(--accent-primary)] text-white'
                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
            }`}
          >
            {op === 'all' ? 'All Operations' : op}
          </button>
        ))}
      </div>

      {/* History List */}
      <section className="surface-card overflow-hidden">
        {filteredHistory.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-medium text-[var(--text-primary)]">
              No operations match this filter
            </p>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              Completed local PDF jobs will be recorded here automatically in Phase 2.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[var(--border-subtle)]">
            {filteredHistory.map((item) => (
              <div
                key={item.id}
                className="flex flex-col justify-between gap-3 px-5 py-4 sm:flex-row sm:items-center"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span className="text-sm font-semibold text-[var(--text-primary)]">
                      {item.operation}
                    </span>
                    <span className="text-xs text-[var(--text-muted)]">·</span>
                    <span className="truncate font-mono-tabular text-xs text-[var(--text-secondary)]">
                      {item.outputName}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[var(--text-muted)] tabular-nums">
                    <span>
                      Input: {item.sourceNames.join(', ')}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{formatShortDate(item.timestamp)}</span>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-4 text-xs tabular-nums">
                  <span className="font-mono-tabular text-[var(--text-secondary)]">
                    {item.sizeDeltaLabel}
                  </span>
                  <span className="inline-flex items-center gap-1 font-medium text-[var(--success-fg)]">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>{item.status}</span>
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
