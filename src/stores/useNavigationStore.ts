import { create } from 'zustand';
import { persist } from 'zustand/middleware';

interface NavigationState {
  sidebarCollapsed: boolean;
  mobileSidebarOpen: boolean;
  lastVisitedPath: string;
  setSidebarCollapsed: (collapsed: boolean) => void;
  toggleSidebarCollapsed: () => void;
  setMobileSidebarOpen: (open: boolean) => void;
  setLastVisitedPath: (path: string) => void;
}

export const useNavigationStore = create<NavigationState>()(
  persist(
    (set) => ({
      sidebarCollapsed: false,
      mobileSidebarOpen: false,
      lastVisitedPath: '/',
      setSidebarCollapsed: (sidebarCollapsed) => set({ sidebarCollapsed }),
      toggleSidebarCollapsed: () =>
        set((state) => ({ sidebarCollapsed: !state.sidebarCollapsed })),
      setMobileSidebarOpen: (mobileSidebarOpen) => set({ mobileSidebarOpen }),
      setLastVisitedPath: (lastVisitedPath) => set({ lastVisitedPath }),
    }),
    {
      name: 'pdfusion-navigation',
      partialize: (state) => ({
        sidebarCollapsed: state.sidebarCollapsed,
        lastVisitedPath: state.lastVisitedPath,
      }),
    }
  )
);
