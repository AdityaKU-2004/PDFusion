export type NavGroup = 'main' | 'tools' | 'bottom';

export interface NavRouteItem {
  id: string;
  label: string;
  path: string;
  group: NavGroup;
  description: string;
  breadcrumbParent?: string;
}
