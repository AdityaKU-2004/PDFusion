import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { findRouteByPath } from '@/src/routes/navigationConfig';

export function useDocumentTitle(): void {
  const location = useLocation();

  useEffect(() => {
    const route = findRouteByPath(location.pathname);
    document.title =
      route.id === 'dashboard'
        ? 'PDFusion — Your Documents. Your Control.'
        : `${route.label} — PDFusion`;
  }, [location.pathname]);
}
