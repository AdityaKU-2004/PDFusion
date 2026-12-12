import React from 'react';
import { CheckSquare, Loader2, Search, Square } from 'lucide-react';
import { Button } from '@/src/components/ui/Button';
import type { RedactionSearchMatch } from '@/src/types';

interface RedactSearchDrawerProps {
  query: string;
  caseSensitive: boolean;
  isSearching: boolean;
  results: RedactionSearchMatch[];
  selectedIds: string[];
  onQueryChange: (q: string) => void;
  onToggleCaseSensitive: (val: boolean) => void;
  onRunSearch: () => void;
  onToggleMatch: (id: string) => void;
  onSelectAll: () => void;
  onDeselectAll: () => void;
  onJumpToMatch: (match: RedactionSearchMatch) => void;
  onQueueSelected: () => void;
}

const EXAMPLE_HINTS = ['@', 'SSN', 'Confidential', 'Account'];

export const RedactSearchDrawer: React.FC<RedactSearchDrawerProps> = ({
  query,
  caseSensitive,
  isSearching,
  results,
  selectedIds,
  onQueryChange,
  onToggleCaseSensitive,
  onRunSearch,
  onToggleMatch,
  onSelectAll,
  onDeselectAll,
  onJumpToMatch,
  onQueueSelected,
}) => {
  const selectedSet = new Set(selectedIds);
  const allSelected = results.length > 0 && selectedIds.length === results.length;

  return (
    <div className="flex flex-col border-b border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-4 py-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
          <input
            type="text"
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                onRunSearch();
              }
            }}
            placeholder="Search emails, phone numbers, names, account IDs, or keywords..."
            className="h-8 w-full rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-card)] pl-8 pr-3 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none"
          />
        </div>

        <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-[var(--text-secondary)] select-none">
          <input
            type="checkbox"
            checked={caseSensitive}
            onChange={(e) => onToggleCaseSensitive(e.target.checked)}
            className="h-3.5 w-3.5 rounded accent-[var(--accent-primary)]"
          />
          <span>Match case</span>
        </label>

        <Button
          variant="secondary"
          size="sm"
          onClick={onRunSearch}
          disabled={!query.trim() || isSearching}
          leftIcon={
            isSearching ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Search className="h-3.5 w-3.5" />
            )
          }
        >
          Search Local PDF
        </Button>

        <div className="flex items-center gap-1 text-[11px] text-[var(--text-muted)]">
          <span>Try:</span>
          {EXAMPLE_HINTS.map((hint) => (
            <button
              key={hint}
              type="button"
              onClick={() => onQueryChange(hint)}
              className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-card)] px-1.5 py-0.5 text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              {hint}
            </button>
          ))}
        </div>
      </div>

      {/* Results Strip */}
      {results.length > 0 ? (
        <div className="mt-3 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-[var(--text-secondary)] tabular-nums">
              Found <strong className="text-[var(--text-primary)]">{results.length}</strong>{' '}
              {results.length === 1 ? 'match' : 'matches'} · Review and confirm before adding to redaction queue
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={allSelected ? onDeselectAll : onSelectAll}
                className="text-xs font-medium text-[var(--accent-primary)] hover:underline"
              >
                {allSelected ? 'Deselect All' : 'Select All'}
              </button>
              <Button
                variant="primary"
                size="sm"
                onClick={onQueueSelected}
                disabled={selectedIds.length === 0}
                className="bg-[#DC2626] hover:bg-[#B91C1C]"
              >
                Queue Selected ({selectedIds.length})
              </Button>
            </div>
          </div>

          <div className="grid max-h-36 gap-1.5 overflow-y-auto sm:grid-cols-2 lg:grid-cols-3">
            {results.map((match) => {
              const checked = selectedSet.has(match.id);
              return (
                <div
                  key={match.id}
                  className={`flex items-start gap-2 rounded-[var(--radius-sm)] border px-2.5 py-1.5 text-xs transition-colors ${
                    checked
                      ? 'border-[#DC2626]/60 bg-[#DC2626]/8'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-card)]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onToggleMatch(match.id)}
                    aria-label={`Select match on page ${match.pageNumber}`}
                    className="mt-0.5 shrink-0 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  >
                    {checked ? (
                      <CheckSquare className="h-3.5 w-3.5 text-[#DC2626]" />
                    ) : (
                      <Square className="h-3.5 w-3.5" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => onJumpToMatch(match)}
                    className="min-w-0 flex-1 text-left"
                  >
                    <div className="flex items-center gap-1.5 text-[11px] text-[var(--text-muted)] tabular-nums">
                      <span className="font-medium text-[var(--text-primary)]">
                        Page {match.pageNumber}
                      </span>
                      <span>·</span>
                      <span className="truncate font-mono-tabular text-[#DC2626] dark:text-[#F87171]">
                        {match.matchedText}
                      </span>
                    </div>
                    <p className="mt-0.5 truncate text-[11px] text-[var(--text-secondary)]">
                      {match.snippet}
                    </p>
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      ) : null}
    </div>
  );
};
