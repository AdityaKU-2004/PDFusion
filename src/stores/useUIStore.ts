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
    id: 'notice-phase1',
    title: 'Phase 1 workspace ready',
    detail:
      'Navigation, theme persistence, and Tauri 2 shell are active. PDF engines arrive in Phase 2.',
    timestampLabel: 'Current build',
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
