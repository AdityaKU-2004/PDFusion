import type { NavRouteItem } from '@/src/types';

export const APP_ROUTES: NavRouteItem[] = [
  {
    id: 'dashboard',
    label: 'Dashboard',
    path: '/',
    group: 'main',
    description: 'Overview, quick tools, and recent local PDF documents.',
  },
  {
    id: 'workspace',
    label: 'Workspace',
    path: '/workspace',
    group: 'main',
    description: 'Multi-document thumbnail workspace to organize, copy, preview, and compare pages.',
    breadcrumbParent: 'Workspace',
  },
  {
    id: 'viewer',
    label: 'Document Viewer',
    path: '/viewer',
    group: 'main',
    description: 'Inspect PDF pages, thumbnails, zoom controls, and document metadata.',
    breadcrumbParent: 'Workspace',
  },
  {
    id: 'merge',
    label: 'Merge PDF',
    path: '/merge',
    group: 'main',
    description: 'Combine multiple PDF documents into a single unified file.',
    breadcrumbParent: 'Workspace',
  },
  {
    id: 'split',
    label: 'Split PDF',
    path: '/split',
    group: 'main',
    description: 'Extract page ranges or divide a PDF into separate documents.',
    breadcrumbParent: 'Workspace',
  },
  {
    id: 'organize',
    label: 'Organize PDF',
    path: '/organize',
    group: 'main',
    description: 'Reorder, rotate, duplicate, or remove pages visually.',
    breadcrumbParent: 'Workspace',
  },
  {
    id: 'redact',
    label: 'Redact PDF',
    path: '/redact',
    group: 'main',
    description: 'Permanently remove sensitive text and regions from PDFs.',
    breadcrumbParent: 'Workspace',
  },
  {
    id: 'compress',
    label: 'Compress PDF',
    path: '/compress',
    group: 'main',
    description: 'Reduce document file size while preserving visual clarity.',
    breadcrumbParent: 'Workspace',
  },
  {
    id: 'metadata',
    label: 'Metadata',
    path: '/metadata',
    group: 'tools',
    description: 'Inspect, edit, or strip hidden document properties and EXIF tags.',
    breadcrumbParent: 'Document Tools',
  },
  {
    id: 'flatten',
    label: 'Flatten PDF',
    path: '/flatten',
    group: 'tools',
    description: 'Bake annotations, form fields, and layers into static page content.',
    breadcrumbParent: 'Document Tools',
  },
  {
    id: 'history',
    label: 'Processing History',
    path: '/history',
    group: 'bottom',
    description: 'Review past local document operations and output locations.',
    breadcrumbParent: 'System',
  },
  {
    id: 'settings',
    label: 'Settings',
    path: '/settings',
    group: 'bottom',
    description: 'Configure appearance, local export defaults, and processing preferences.',
    breadcrumbParent: 'System',
  },
  {
    id: 'about',
    label: 'About PDFusion',
    path: '/about',
    group: 'bottom',
    description: 'Application details, desktop architecture, and license summary.',
    breadcrumbParent: 'System',
  },
];

export function findRouteByPath(pathname: string): NavRouteItem {
  return (
    APP_ROUTES.find((route) => route.path === pathname) ??
    APP_ROUTES[0]
  );
}
