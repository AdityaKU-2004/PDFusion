import React from 'react';
import { Keyboard, X } from 'lucide-react';
import { Button } from '@/src/components/ui/Button';

interface WorkspaceShortcutsModalProps {
  open: boolean;
  onClose: () => void;
}

const SHORTCUTS: Array<[string, string]> = [
  ['Ctrl / Cmd + O', 'Open PDF documents in workspace'],
  ['Ctrl / Cmd + A', 'Select all pages in active document'],
  ['Ctrl / Cmd + Click', 'Toggle page in multi-selection'],
  ['Shift + Click', 'Select range of pages'],
  ['Ctrl / Cmd + Z', 'Undo last workspace operation'],
  ['Ctrl / Cmd + Shift + Z', 'Redo undone workspace operation'],
  ['Delete / Backspace', 'Delete selected pages'],
  ['Ctrl / Cmd + D', 'Duplicate selected pages'],
  ['Ctrl / Cmd + E', 'Open export dialog'],
  ['R', 'Rotate selected pages 90° clockwise'],
  ['Left / Right Arrows', 'Move selection focus between pages'],
  ['Ctrl / Cmd + + / -', 'Zoom thumbnail grid in or out'],
  ['Escape', 'Clear current page selection or close modal'],
];

export const WorkspaceShortcutsModal: React.FC<
  WorkspaceShortcutsModalProps
> = ({ open, onClose }) => {
  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="ws-shortcuts-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]"
    >
      <div className="w-full max-w-lg rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-card)] p-6 shadow-[var(--shadow-elevated)]">
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-3.5">
          <div className="flex items-center gap-2.5">
            <Keyboard className="h-4 w-4 text-[var(--accent-primary)]" />
            <h2
              id="ws-shortcuts-title"
              className="text-sm font-semibold text-[var(--text-primary)]"
            >
              Workspace Keyboard Shortcuts
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close shortcuts dialog"
            className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <dl className="mt-4 divide-y divide-[var(--border-subtle)] text-xs">
          {SHORTCUTS.map(([keys, desc]) => (
            <div
              key={keys}
              className="flex items-center justify-between gap-4 py-2"
            >
              <dt className="text-[var(--text-secondary)]">{desc}</dt>
              <dd className="shrink-0 rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 py-0.5 font-mono-tabular text-[11px] font-medium text-[var(--text-primary)]">
                {keys}
              </dd>
            </div>
          ))}
        </dl>

        <div className="mt-5 flex justify-end">
          <Button variant="primary" size="sm" onClick={onClose}>
            Done
          </Button>
        </div>
      </div>
    </div>
  );
};
