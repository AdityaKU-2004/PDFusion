export type ZoomMode = 'custom' | 'fit-width' | 'fit-page' | 'actual-size';

export type ImportErrorCode =
  | 'invalid-extension'
  | 'empty-file'
  | 'invalid-header'
  | 'corrupted'
  | 'unreadable'
  | 'missing-file'
  | 'password-canceled'
  | 'unsupported';

export interface PdfImportError {
  id: string;
  fileName: string;
  filePath?: string;
  reason: string;
  code: ImportErrorCode;
}

export interface PdfOpenTab {
  docId: string;
  currentPage: number;
  zoomMode: ZoomMode;
  scale: number;
  hasUnsavedChanges: boolean;
}

export interface PasswordPromptState {
  open: boolean;
  docId: string;
  fileName: string;
  attemptCount: number;
  errorMessage: string | null;
}
