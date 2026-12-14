import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { AppNotification, NotificationTone } from '@/src/types';

const MAX_NOTIFICATIONS = 50;

export interface NotificationPreferences {
  showToasts: boolean;
  dedupeWindowMs: number;
}

interface NotificationState {
  notifications: AppNotification[];
  activeToast: AppNotification | null;
  notificationPreferences: NotificationPreferences;
  notify: (params: {
    title: string;
    message: string;
    tone?: NotificationTone;
    dedupeKey?: string;
    actionRoute?: string;
    silentToast?: boolean;
  }) => void;
  dismissToast: () => void;
  dismissNotification: (id: string) => void;
  markAllRead: () => void;
  clearNotifications: () => void;
  setNotificationPreferences: (
    patch: Partial<NotificationPreferences>
  ) => void;
}

function createNotificationId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `notif-${crypto.randomUUID()}`;
  }
  return `notif-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export const useNotificationStore = create<NotificationState>()(
  persist(
    (set, get) => ({
      notifications: [
        {
          id: 'notif-local-mode',
          dedupeKey: 'system:local-mode',
          tone: 'info',
          title: 'Local-Only Processing',
          message:
            'All PDF operations, history records, and diagnostics remain locally on your machine.',
          createdAt: new Date().toISOString(),
          read: true,
        },
      ],
      activeToast: null,
      notificationPreferences: {
        showToasts: true,
        dedupeWindowMs: 4000,
      },

      notify: ({
        title,
        message,
        tone = 'info',
        dedupeKey,
        actionRoute,
        silentToast = false,
      }) => {
        const key = dedupeKey ?? `${tone}:${title}:${message}`;
        const now = Date.now();
        const windowMs = get().notificationPreferences.dedupeWindowMs;

        const recentDuplicate = get().notifications.find(
          (n) =>
            n.dedupeKey === key &&
            now - new Date(n.createdAt).getTime() < windowMs
        );
        if (recentDuplicate) {
          return;
        }

        const item: AppNotification = {
          id: createNotificationId(),
          dedupeKey: key,
          tone,
          title,
          message,
          createdAt: new Date(now).toISOString(),
          read: false,
          actionRoute,
        };

        set((state) => ({
          notifications: [item, ...state.notifications].slice(
            0,
            MAX_NOTIFICATIONS
          ),
          activeToast:
            !silentToast && state.notificationPreferences.showToasts
              ? item
              : state.activeToast,
        }));
      },

      dismissToast: () => set({ activeToast: null }),

      dismissNotification: (id) =>
        set((state) => ({
          notifications: state.notifications.filter((n) => n.id !== id),
          activeToast:
            state.activeToast?.id === id ? null : state.activeToast,
        })),

      markAllRead: () =>
        set((state) => ({
          notifications: state.notifications.map((n) => ({ ...n, read: true })),
        })),

      clearNotifications: () =>
        set({
          notifications: [],
          activeToast: null,
        }),

      setNotificationPreferences: (patch) =>
        set((state) => ({
          notificationPreferences: {
            ...state.notificationPreferences,
            ...patch,
          },
        })),
    }),
    {
      name: 'pdfusion-notifications-v1',
      partialize: (state) => ({
        notifications: state.notifications.slice(0, 25),
        notificationPreferences: state.notificationPreferences,
      }),
    }
  )
);
