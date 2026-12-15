import { create } from 'zustand';

export interface WorkspaceNotice {
  id: string;
  title: string;
  detail: string;
  timestampLabel: string;
  read: boolean;
}

export interface ToastNotice {
  id: string;
  message: string;
  tone: 'info' | 'success';
}

interface UIState {
  notices: WorkspaceNotice[];
  toast: ToastNotice | null;
  pendingDeleteDocId: string | null;
  markAllNoticesRead: () => void;
  showToast: (message: string, tone?: 'info' | 'success') => void;
  dismissToast: () => void;
  setPendingDeleteDocId: (id: string | null) => void;
}

const INITIAL_NOTICES: WorkspaceNotice[] = [
  {
    id: 'notice-ready',
    title: 'PDFusion v1.0.0 workspace ready',
    detail:
      'Merge, split, organize, redact, compress, flatten, and sanitize PDFs locally.',
    timestampLabel: 'Desktop release',
    read: false,
  },
  {
    id: 'notice-offline',
    title: 'Local-only processing mode',
    detail:
      'PDFusion runs without cloud accounts or external uploads. Documents remain on your device.',
    timestampLabel: 'Privacy default',
    read: false,
  },
];

export const useUIStore = create<UIState>((set) => ({
  notices: INITIAL_NOTICES,
  toast: null,
  pendingDeleteDocId: null,
  markAllNoticesRead: () =>
    set((state) => ({
      notices: state.notices.map((n) => ({ ...n, read: true })),
    })),
  showToast: (message, tone = 'info') => {
    set({
      toast: {
        id: `${Date.now()}`,
        message,
        tone,
      },
    });
    void import('@/src/store/notificationStore').then(
      ({ useNotificationStore }) =>
        useNotificationStore.getState().notify({
          title: tone === 'success' ? 'Operation Completed' : 'Notice',
          message,
          tone,
          silentToast: true,
        })
    );
  },
  dismissToast: () => set({ toast: null }),
  setPendingDeleteDocId: (pendingDeleteDocId) => set({ pendingDeleteDocId }),
}));
