/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { Suspense, lazy, useEffect } from 'react';
import { MotionConfig } from 'motion/react';
import {
  BrowserRouter,
  Navigate,
  Route,
  Routes,
  useNavigate,
} from 'react-router-dom';
import { AppLayout } from '@/src/components/layout/AppLayout';
import { DashboardPage } from '@/src/pages/Dashboard/DashboardPage';
import {
  applyThemeToDocument,
  useNavigationStore,
  usePreferencesStore,
  useThemeStore,
} from '@/src/stores';

const WorkspacePage = lazy(() =>
  import('@/src/pages/Workspace/WorkspacePage').then((m) => ({
    default: m.WorkspacePage,
  }))
);
const ViewerPage = lazy(() =>
  import('@/src/pages/Viewer/ViewerPage').then((m) => ({
    default: m.ViewerPage,
  }))
);
const MergePdfPage = lazy(() =>
  import('@/src/pages/MergePDF/MergePdfPage').then((m) => ({
    default: m.MergePdfPage,
  }))
);
const SplitPdfPage = lazy(() =>
  import('@/src/pages/SplitPDF/SplitPdfPage').then((m) => ({
    default: m.SplitPdfPage,
  }))
);
const OrganizePdfPage = lazy(() =>
  import('@/src/pages/OrganizePDF/OrganizePdfPage').then((m) => ({
    default: m.OrganizePdfPage,
  }))
);
const RedactPdfPage = lazy(() =>
  import('@/src/pages/RedactPDF/RedactPdfPage').then((m) => ({
    default: m.RedactPdfPage,
  }))
);
const CompressPdfPage = lazy(() =>
  import('@/src/pages/CompressPDF/CompressPdfPage').then((m) => ({
    default: m.CompressPdfPage,
  }))
);
const MetadataPage = lazy(() =>
  import('@/src/pages/Metadata/MetadataPage').then((m) => ({
    default: m.MetadataPage,
  }))
);
const FlattenPdfPage = lazy(() =>
  import('@/src/pages/FlattenPDF/FlattenPdfPage').then((m) => ({
    default: m.FlattenPdfPage,
  }))
);
const HistoryPage = lazy(() =>
  import('@/src/pages/History/HistoryPage').then((m) => ({
    default: m.HistoryPage,
  }))
);
const SettingsPage = lazy(() =>
  import('@/src/pages/Settings/SettingsPage').then((m) => ({
    default: m.SettingsPage,
  }))
);
const AboutPage = lazy(() =>
  import('@/src/pages/About/AboutPage').then((m) => ({
    default: m.AboutPage,
  }))
);

const RouteLoadingFallback: React.FC = () => (
  <div className="flex min-h-[260px] items-center justify-center text-xs text-[var(--text-secondary)]">
    Loading tool workspace...
  </div>
);

const StartupRedirectHandler: React.FC = () => {
  const navigate = useNavigate();
  const startupPage = usePreferencesStore((s) => s.startupPage);
  const rememberLastOpenedPage = usePreferencesStore(
    (s) => s.rememberLastOpenedPage
  );
  const lastVisitedPath = useNavigationStore((s) => s.lastVisitedPath);

  useEffect(() => {
    if (
      startupPage === 'last-opened' &&
      rememberLastOpenedPage &&
      lastVisitedPath &&
      lastVisitedPath !== '/'
    ) {
      navigate(lastVisitedPath, { replace: true });
    }
    // Intentionally run once on mount to respect startup preference
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return null;
};

export default function App() {
  const theme = useThemeStore((s) => s.theme);

  useEffect(() => {
    applyThemeToDocument(theme);
  }, [theme]);

  return (
    <MotionConfig reducedMotion="user">
      <BrowserRouter>
        <StartupRedirectHandler />
        <Routes>
          <Route path="/" element={<AppLayout />}>
            <Route index element={<DashboardPage />} />
            <Route
              path="workspace"
              element={
                <Suspense fallback={<RouteLoadingFallback />}>
                  <WorkspacePage />
                </Suspense>
              }
            />
            <Route
              path="viewer"
              element={
                <Suspense fallback={<RouteLoadingFallback />}>
                  <ViewerPage />
                </Suspense>
              }
            />
            <Route
              path="merge"
              element={
                <Suspense fallback={<RouteLoadingFallback />}>
                  <MergePdfPage />
                </Suspense>
              }
            />
            <Route
              path="split"
              element={
                <Suspense fallback={<RouteLoadingFallback />}>
                  <SplitPdfPage />
                </Suspense>
              }
            />
            <Route
              path="organize"
              element={
                <Suspense fallback={<RouteLoadingFallback />}>
                  <OrganizePdfPage />
                </Suspense>
              }
            />
            <Route
              path="redact"
              element={
                <Suspense fallback={<RouteLoadingFallback />}>
                  <RedactPdfPage />
                </Suspense>
              }
            />
            <Route
              path="compress"
              element={
                <Suspense fallback={<RouteLoadingFallback />}>
                  <CompressPdfPage />
                </Suspense>
              }
            />
            <Route
              path="metadata"
              element={
                <Suspense fallback={<RouteLoadingFallback />}>
                  <MetadataPage />
                </Suspense>
              }
            />
            <Route
              path="flatten"
              element={
                <Suspense fallback={<RouteLoadingFallback />}>
                  <FlattenPdfPage />
                </Suspense>
              }
            />
            <Route
              path="history"
              element={
                <Suspense fallback={<RouteLoadingFallback />}>
                  <HistoryPage />
                </Suspense>
              }
            />
            <Route
              path="settings"
              element={
                <Suspense fallback={<RouteLoadingFallback />}>
                  <SettingsPage />
                </Suspense>
              }
            />
            <Route
              path="about"
              element={
                <Suspense fallback={<RouteLoadingFallback />}>
                  <AboutPage />
                </Suspense>
              }
            />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </MotionConfig>
  );
}
