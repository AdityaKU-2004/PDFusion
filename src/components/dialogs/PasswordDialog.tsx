import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, Lock } from 'lucide-react';
import { Button } from '@/src/components/ui/Button';
import type { PasswordPromptState } from '@/src/types';

interface PasswordDialogProps {
  prompt: PasswordPromptState | null;
  onSubmit: (password: string) => Promise<void>;
  onCancel: () => void;
}

export const PasswordDialog: React.FC<PasswordDialogProps> = ({
  prompt,
  onSubmit,
  onCancel,
}) => {
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!prompt?.open) {
      setPassword('');
      setShowPassword(false);
      setSubmitting(false);
    }
  }, [prompt?.open, prompt?.docId]);

  if (!prompt?.open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password || submitting) return;
    setSubmitting(true);
    try {
      await onSubmit(password);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="password-dialog-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]"
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-card)] p-6 shadow-[var(--shadow-elevated)]"
      >
        <div className="flex items-start gap-3.5">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-[var(--accent-soft)] text-[var(--accent-primary)]">
            <Lock className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <h2
              id="password-dialog-title"
              className="text-base font-semibold text-[var(--text-primary)]"
            >
              Password Required
            </h2>
            <p className="mt-1 truncate text-xs text-[var(--text-secondary)]">
              Enter the password to open{' '}
              <span className="font-medium text-[var(--text-primary)]">
                {prompt.fileName}
              </span>
            </p>
          </div>
        </div>

        <div className="mt-5 space-y-2">
          <label
            htmlFor="pdf-unlock-password"
            className="block text-xs font-medium text-[var(--text-secondary)]"
          >
            Document password
          </label>
          <div className="relative">
            <input
              id="pdf-unlock-password"
              type={showPassword ? 'text' : 'password'}
              autoFocus
              autoComplete="off"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter PDF password"
              className="h-10 w-full rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] pl-3 pr-10 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none"
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            >
              {showPassword ? (
                <EyeOff className="h-4 w-4" />
              ) : (
                <Eye className="h-4 w-4" />
              )}
            </button>
          </div>

          {prompt.errorMessage ? (
            <p className="text-xs font-medium text-[var(--danger-fg)]">
              {prompt.errorMessage}
            </p>
          ) : (
            <p className="text-[11px] text-[var(--text-muted)]">
              Passwords are used only in memory for this session and are never saved.
            </p>
          )}
        </div>

        <div className="mt-6 flex items-center justify-end gap-2">
          <Button variant="secondary" size="sm" onClick={onCancel}>
            Cancel
          </Button>
          <Button
            type="submit"
            variant="primary"
            size="sm"
            disabled={!password || submitting}
          >
            {submitting ? 'Unlocking...' : 'Unlock PDF'}
          </Button>
        </div>
      </form>
    </div>
  );
};
