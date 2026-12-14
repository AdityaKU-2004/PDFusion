export type AppErrorCategory =
  | 'InvalidInput'
  | 'InvalidPdf'
  | 'FileNotFound'
  | 'PermissionDenied'
  | 'InsufficientStorage'
  | 'ProcessingFailed'
  | 'ValidationFailed'
  | 'Cancelled'
  | 'UnsupportedFeature'
  | 'InternalError';

export interface StructuredAppError {
  category: AppErrorCategory;
  userMessage: string;
  technicalDetail: string;
  recoverable: boolean;
  timestamp: string;
}
