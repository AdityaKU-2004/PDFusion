import { create } from 'zustand';
import type { PasswordPromptState, PdfOpenTab, ZoomMode } from '@/src/types';

export const MIN_ZOOM_SCALE = 0.25;
export const MAX_ZOOM_SCALE = 3.0;
const ZOOM_STEP = 0.15;

interface ViewerState {
  openTabs: PdfOpenTab[];
  activeDocId: string | null;
  leftSidebarOpen: boolean;
  rightInfoPanelOpen: boolean;
  isFullscreen: boolean;
  passwordPrompt: PasswordPromptState | null;
  loadingDocIds: Record<string, number>;
  openTab: (docId: string) => void;
  closeTab: (docId: string) => void;
  setActiveTab: (docId: string) => void;
  setCurrentPage: (docId: string, page: number, totalPages?: number) => void;
  setZoomMode: (docId: string, zoomMode: ZoomMode, resolvedScale?: number) => void;
  setScale: (docId: string, scale: number, zoomMode?: ZoomMode) => void;
  zoomIn: (docId: string) => void;
  zoomOut: (docId: string) => void;
  toggleLeftSidebar: () => void;
  toggleRightInfoPanel: () => void;
  setFullscreen: (fullscreen: boolean) => void;
  setPasswordPrompt: (prompt: PasswordPromptState | null) => void;
  setDocLoadProgress: (docId: string, percent: number | null) => void;
}

function clampScale(scale: number): number {
  return Math.min(MAX_ZOOM_SCALE, Math.max(MIN_ZOOM_SCALE, Number(scale.toFixed(2))));
}

export const useViewerStore = create<ViewerState>((set) => ({
  openTabs: [],
  activeDocId: null,
  leftSidebarOpen: true,
  rightInfoPanelOpen: true,
  isFullscreen: false,
  passwordPrompt: null,
  loadingDocIds: {},
  openTab: (docId) =>
    set((state) => {
      const exists = state.openTabs.some((t) => t.docId === docId);
      if (exists) {
        return { activeDocId: docId };
      }
      const nextTab: PdfOpenTab = {
        docId,
        currentPage: 1,
        zoomMode: 'fit-width',
        scale: 1,
        hasUnsavedChanges: false,
      };
      return {
        openTabs: [...state.openTabs, nextTab],
        activeDocId: docId,
      };
    }),
  closeTab: (docId) =>
    set((state) => {
      const idx = state.openTabs.findIndex((t) => t.docId === docId);
      if (idx === -1) return state;
      const nextTabs = state.openTabs.filter((t) => t.docId !== docId);
      let nextActive = state.activeDocId;
      if (state.activeDocId === docId) {
        if (nextTabs.length === 0) {
          nextActive = null;
        } else {
          const fallbackIdx = Math.min(idx, nextTabs.length - 1);
          nextActive = nextTabs[fallbackIdx].docId;
        }
      }
      return {
        openTabs: nextTabs,
        activeDocId: nextActive,
        isFullscreen: nextTabs.length === 0 ? false : state.isFullscreen,
      };
    }),
  setActiveTab: (docId) => set({ activeDocId: docId }),
  setCurrentPage: (docId, page, totalPages) =>
    set((state) => ({
      openTabs: state.openTabs.map((tab) => {
        if (tab.docId !== docId) return tab;
        const maxPage = totalPages && totalPages > 0 ? totalPages : Number.MAX_SAFE_INTEGER;
        const clamped = Math.max(1, Math.min(maxPage, Math.floor(page)));
        return { ...tab, currentPage: clamped };
      }),
    })),
  setZoomMode: (docId, zoomMode, resolvedScale) =>
    set((state) => ({
      openTabs: state.openTabs.map((tab) => {
        if (tab.docId !== docId) return tab;
        const nextScale =
          zoomMode === 'actual-size'
            ? 1
            : resolvedScale !== undefined
              ? clampScale(resolvedScale)
              : tab.scale;
        return { ...tab, zoomMode, scale: nextScale };
      }),
    })),
  setScale: (docId, scale, zoomMode = 'custom') =>
    set((state) => ({
      openTabs: state.openTabs.map((tab) =>
        tab.docId === docId
          ? { ...tab, scale: clampScale(scale), zoomMode }
          : tab
      ),
    })),
  zoomIn: (docId) =>
    set((state) => ({
      openTabs: state.openTabs.map((tab) =>
        tab.docId === docId
          ? {
              ...tab,
              zoomMode: 'custom',
              scale: clampScale(tab.scale + ZOOM_STEP),
            }
          : tab
      ),
    })),
  zoomOut: (docId) =>
    set((state) => ({
      openTabs: state.openTabs.map((tab) =>
        tab.docId === docId
          ? {
              ...tab,
              zoomMode: 'custom',
              scale: clampScale(tab.scale - ZOOM_STEP),
            }
          : tab
      ),
    })),
  toggleLeftSidebar: () =>
    set((state) => ({ leftSidebarOpen: !state.leftSidebarOpen })),
  toggleRightInfoPanel: () =>
    set((state) => ({ rightInfoPanelOpen: !state.rightInfoPanelOpen })),
  setFullscreen: (isFullscreen) => set({ isFullscreen }),
  setPasswordPrompt: (passwordPrompt) => set({ passwordPrompt }),
  setDocLoadProgress: (docId, percent) =>
    set((state) => {
      const next = { ...state.loadingDocIds };
      if (percent === null) {
        delete next[docId];
      } else {
        next[docId] = percent;
      }
      return { loadingDocIds: next };
    }),
}));
