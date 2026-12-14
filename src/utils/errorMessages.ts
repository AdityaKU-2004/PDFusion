import type { AppErrorCategory, StructuredAppError } from '@/src/types';

function redactSensitiveText(input: string): string {
  return input
    .replace(/password\s*[:=]\s*[^\s,;]+/gi, 'password=[REDACTED]')
    .replace(/pwd\s*[:=]\s*[^\s,;]+/gi, 'pwd=[REDACTED]')
    .replace(/selectedText\s*[:=]\s*"[^"]*"/gi, 'selectedText=[REDACTED]');
}

export function classifyErrorCategory(message: string): AppErrorCategory {
  const lower = message.toLowerCase();
  if (lower.includes('cancel')) return 'Cancelled';
  if (
    lower.includes('permission denied') ||
    lower.includes('read-only') ||
    lower.includes('eacces') ||
    lower.includes('eperm')
  ) {
    return 'PermissionDenied';
  }
  if (
    lower.includes('no space') ||
    lower.includes('enospc') ||
    lower.includes('disk full') ||
    lower.includes('insufficient storage')
  ) {
    return 'InsufficientStorage';
  }
  if (
    lower.includes('not found') ||
    lower.includes('does not exist') ||
    lower.includes('enoent') ||
    lower.includes('missing')
  ) {
    return 'FileNotFound';
  }
  if (
    lower.includes('validation failed') ||
    lower.includes('verification failed') ||
    lower.includes('page count mismatch')
  ) {
    return 'ValidationFailed';
  }
  if (
    lower.includes('corrupt') ||
    lower.includes('%pdf-') ||
    lower.includes('invalid pdf') ||
    lower.includes('malformed') ||
    lower.includes('encrypted') ||
    lower.includes('password')
  ) {
    return 'InvalidPdf';
  }
  if (
    lower.includes('unsupported') ||
    lower.includes('tauri desktop runtime') ||
    lower.includes('ghostscript')
  ) {
    return 'UnsupportedFeature';
  }
  if (
    lower.includes('invalid') ||
    lower.includes('cannot overwrite') ||
    lower.includes('must be') ||
    lower.includes('at least one') ||
    lower.includes('empty')
  ) {
    return 'InvalidInput';
  }
  return 'ProcessingFailed';
}

export function parseStructuredAppError(
  err: unknown,
  fallback = 'An unexpected error occurred during local PDF processing.'
): StructuredAppError {
  const raw =
    err instanceof Error
      ? err.message
      : typeof err === 'string'
        ? err
        : fallback;
  const sanitized = redactSensitiveText(raw || fallback);
  const category = classifyErrorCategory(sanitized);

  let userMessage = sanitized;
  if (category === 'Cancelled') {
    userMessage = 'Operation was cancelled cleanly without altering source files.';
  } else if (category === 'PermissionDenied') {
    userMessage =
      'Permission denied writing to the selected location. Choose another folder.';
  } else if (category === 'InsufficientStorage') {
    userMessage =
      'Insufficient local disk space to complete this PDF export.';
  }

  return {
    category,
    userMessage,
    technicalDetail: sanitized,
    recoverable: category !== 'InternalError',
    timestamp: new Date().toISOString(),
  };
}

export function formatErrorBadgeLabel(category: AppErrorCategory): string {
  switch (category) {
    case 'InvalidInput':
      return 'Invalid Input';
    case 'InvalidPdf':
      return 'Invalid PDF';
    case 'FileNotFound':
      return 'Missing File';
    case 'PermissionDenied':
      return 'Permission Denied';
    case 'InsufficientStorage':
      return 'Low Storage';
    case 'ValidationFailed':
      return 'Validation Failed';
    case 'Cancelled':
      return 'Cancelled';
    case 'UnsupportedFeature':
      return 'Runtime Requirement';
    case 'InternalError':
      return 'Internal Error';
    case 'ProcessingFailed':
    default:
      return 'Processing Failed';
  }
}
