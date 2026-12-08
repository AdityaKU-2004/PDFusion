import React, { useEffect } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { Header } from '@/src/components/header/Header';
import { Sidebar } from '@/src/components/sidebar/Sidebar';
import { ToastHost } from '@/src/components/ui/ToastHost';
import { useDocumentTitle } from '@/src/hooks/useDocumentTitle';
import { useNavigationStore, usePreferencesStore } from '@/src/stores';

export const AppLayout: React.FC = () => {
  const location = useLocation();
  useDocumentTitle();
  const rememberLastOpenedPage = usePreferencesStore(
    (s) => s.rememberLastOpenedPage
  );
  const setLastVisitedPath = useNavigationStore((s) => s.setLastVisitedPath);

  useEffect(() => {
    if (rememberLastOpenedPage) {
      setLastVisitedPath(location.pathname);
    }
  }, [location.pathname, rememberLastOpenedPage, setLastVisitedPath]);

  return (
    <div className="flex min-h-screen w-full bg-[var(--bg-main)] text-[var(--text-primary)]">
      <Sidebar />

      <div className="flex min-w-0 flex-1 flex-col">
        <Header />

        <main className="flex-1 overflow-y-auto px-4 py-6 sm:px-6 lg:px-8">
          <Outlet />
        </main>
      </div>

      <ToastHost />
    </div>
  );
};
