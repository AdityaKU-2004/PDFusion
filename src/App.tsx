/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect } from 'react';
import { MotionConfig } from 'motion/react';
import {
  BrowserRouter,
  Navigate,
  Route,
  Routes,
  useNavigate,
} from 'react-router-dom';
import { AppLayout } from '@/src/components/layout/AppLayout';
import { AboutPage } from '@/src/pages/About/AboutPage';
import { CompressPdfPage } from '@/src/pages/CompressPDF/CompressPdfPage';
import { DashboardPage } from '@/src/pages/Dashboard/DashboardPage';
import { FlattenPdfPage } from '@/src/pages/FlattenPDF/FlattenPdfPage';
import { HistoryPage } from '@/src/pages/History/HistoryPage';
import { MergePdfPage } from '@/src/pages/MergePDF/MergePdfPage';
import { MetadataPage } from '@/src/pages/Metadata/MetadataPage';
import { OrganizePdfPage } from '@/src/pages/OrganizePDF/OrganizePdfPage';
import { RedactPdfPage } from '@/src/pages/RedactPDF/RedactPdfPage';
import { SettingsPage } from '@/src/pages/Settings/SettingsPage';
import { SplitPdfPage } from '@/src/pages/SplitPDF/SplitPdfPage';
import { ViewerPage } from '@/src/pages/Viewer/ViewerPage';
import { WorkspacePage } from '@/src/pages/Workspace/WorkspacePage';
import {
  applyThemeToDocument,
  useNavigationStore,
  usePreferencesStore,
  useThemeStore,
} from '@/src/stores';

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
            <Route path="workspace" element={<WorkspacePage />} />
            <Route path="viewer" element={<ViewerPage />} />
            <Route path="merge" element={<MergePdfPage />} />
            <Route path="split" element={<SplitPdfPage />} />
            <Route path="organize" element={<OrganizePdfPage />} />
            <Route path="redact" element={<RedactPdfPage />} />
            <Route path="compress" element={<CompressPdfPage />} />
            <Route path="metadata" element={<MetadataPage />} />
            <Route path="flatten" element={<FlattenPdfPage />} />
            <Route path="history" element={<HistoryPage />} />
            <Route path="settings" element={<SettingsPage />} />
            <Route path="about" element={<AboutPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </MotionConfig>
  );
}
