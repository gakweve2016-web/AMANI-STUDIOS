export type SitemapChangeFreq =
  | 'always'
  | 'hourly'
  | 'daily'
  | 'weekly'
  | 'monthly'
  | 'yearly'
  | 'never';

export interface StaticRouteDefinition {
  path: string;
  label: string;
  indexable: boolean;
  changefreq: SitemapChangeFreq;
  priority: string;
}

export const APP_ROUTES = {
  HOME: '/',
  ABOUT: '/about',
  CONTACT: '/contact',
  SERVICE_DETAIL: '/services/:slug',
  PRIVACY: '/privacy',
  TERMS: '/terms',
  ADMIN: '/admin',
} as const;

export const SERVICE_ROUTE_PREFIX = '/services/';

export const NOINDEX_ROUTE_PREFIXES = [APP_ROUTES.ADMIN, '/api/'] as const;

export const STATIC_ROUTE_DEFINITIONS: readonly StaticRouteDefinition[] = [
  {
    path: APP_ROUTES.HOME,
    label: 'Home',
    indexable: true,
    changefreq: 'weekly',
    priority: '1.0',
  },
  {
    path: APP_ROUTES.ABOUT,
    label: 'About Us',
    indexable: true,
    changefreq: 'monthly',
    priority: '0.8',
  },
  {
    path: APP_ROUTES.CONTACT,
    label: 'Contact Us',
    indexable: true,
    changefreq: 'monthly',
    priority: '0.8',
  },
  {
    path: APP_ROUTES.PRIVACY,
    label: 'Privacy Policy',
    indexable: true,
    changefreq: 'yearly',
    priority: '0.3',
  },
  {
    path: APP_ROUTES.TERMS,
    label: 'Terms and Conditions',
    indexable: true,
    changefreq: 'yearly',
    priority: '0.3',
  },
  {
    path: APP_ROUTES.ADMIN,
    label: 'Admin Dashboard',
    indexable: false,
    changefreq: 'never',
    priority: '0.0',
  },
] as const;

export const PUBLIC_STATIC_ROUTES = STATIC_ROUTE_DEFINITIONS.filter((route) => route.indexable);

export function getServiceDetailPath(slug: string): string {
  const cleanSlug = slug.trim().replace(/^\/+|\/+$/g, '');
  return `${SERVICE_ROUTE_PREFIX}${encodeURIComponent(cleanSlug)}`;
}
