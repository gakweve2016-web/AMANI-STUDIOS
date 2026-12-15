import fs from 'fs';
import path from 'path';
import {
  APP_ROUTES,
  NOINDEX_ROUTE_PREFIXES,
  PUBLIC_STATIC_ROUTES,
  getServiceDetailPath,
  type SitemapChangeFreq,
} from '../lib/routes';
import type { ServiceItem, SiteSettings } from '../types/cms';
import { isSafeSeoAssetUrl } from './seo';

export interface SitemapImageEntry {
  loc: string;
  title?: string;
}

export interface SitemapUrlEntry {
  loc: string;
  lastmod: string;
  changefreq: SitemapChangeFreq;
  priority: string;
  images?: SitemapImageEntry[];
}

export interface GenerateSitemapOptions {
  origin: string;
  services: ServiceItem[];
  settings?: Partial<SiteSettings>;
  now?: Date;
}

export function escapeXml(value: string): string {
  return String(value)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function normalizeOriginUrl(rawOrigin: string): string {
  const trimmed = (rawOrigin || '').trim();
  if (!trimmed) {
    return 'http://localhost:3000';
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return 'http://localhost:3000';
    }
    return parsed.origin.replace(/\/+$/, '');
  } catch {
    return 'http://localhost:3000';
  }
}

export function formatSitemapDate(input?: unknown, fallback = new Date()): string {
  if (input instanceof Date && !Number.isNaN(input.getTime())) {
    return input.toISOString().split('T')[0];
  }
  if (typeof input === 'string' || typeof input === 'number') {
    if (input !== '') {
      const parsed = new Date(input);
      if (!Number.isNaN(parsed.getTime())) {
        return parsed.toISOString().split('T')[0];
      }
    }
  } else if (input && typeof input === 'object') {
    const rec = input as { toDate?: () => Date; seconds?: number };
    if (typeof rec.toDate === 'function') {
      const parsed = rec.toDate();
      if (parsed instanceof Date && !Number.isNaN(parsed.getTime())) {
        return parsed.toISOString().split('T')[0];
      }
    } else if (typeof rec.seconds === 'number') {
      const parsed = new Date(rec.seconds * 1000);
      if (!Number.isNaN(parsed.getTime())) {
        return parsed.toISOString().split('T')[0];
      }
    }
  }
  return fallback.toISOString().split('T')[0];
}

function resolveAbsoluteAssetUrl(rawUrl: string | undefined | null, origin: string): string | null {
  if (!isSafeSeoAssetUrl(rawUrl)) return null;
  const trimmed = rawUrl!.trim();
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    return trimmed;
  }
  return `${origin}${trimmed.startsWith('/') ? '' : '/'}${trimmed}`;
}

function isDisallowedPath(routePath: string): boolean {
  const lower = routePath.toLowerCase();
  return NOINDEX_ROUTE_PREFIXES.some(
    (prefix) => lower === prefix || lower.startsWith(`${prefix}/`) || lower.startsWith(prefix)
  );
}

export function collectSitemapEntries({
  origin,
  services,
  settings,
  now = new Date(),
}: GenerateSitemapOptions): SitemapUrlEntry[] {
  const normalizedOrigin = normalizeOriginUrl(origin);
  const defaultLastmod = formatSitemapDate(settings?.updatedAt ?? null, now);
  const company = (settings?.companyName || 'Amani Studio').trim();
  const seenLocs = new Set<string>();
  const entries: SitemapUrlEntry[] = [];

  const addEntry = (entry: SitemapUrlEntry) => {
    if (seenLocs.has(entry.loc)) return;
    seenLocs.add(entry.loc);
    entries.push(entry);
  };

  // 1. Indexable static routes derived from the shared app route manifest
  for (const route of PUBLIC_STATIC_ROUTES) {
    if (isDisallowedPath(route.path)) continue;
    const loc = route.path === APP_ROUTES.HOME ? `${normalizedOrigin}/` : `${normalizedOrigin}${route.path}`;

    const images: SitemapImageEntry[] = [];
    if (route.path === APP_ROUTES.HOME) {
      const ogImage = resolveAbsoluteAssetUrl(settings?.ogImageUrl, normalizedOrigin);
      if (ogImage) {
        images.push({
          loc: ogImage,
          title: company,
        });
      }
    }

    addEntry({
      loc,
      lastmod: defaultLastmod,
      changefreq: route.changefreq,
      priority: route.priority,
      ...(images.length > 0 ? { images } : {}),
    });
  }

  // 2. Dynamic /services/:slug routes from published studio services
  const sortedServices = [...(services || [])]
    .filter((service) => service && service.published !== false && typeof service.slug === 'string' && service.slug.trim().length > 0)
    .sort((a, b) => (a.order ?? 99) - (b.order ?? 99));

  for (const service of sortedServices) {
    const servicePath = getServiceDetailPath(service.slug);
    if (isDisallowedPath(servicePath)) continue;

    const loc = `${normalizedOrigin}${servicePath}`;
    const serviceImage = resolveAbsoluteAssetUrl(service.imageUrl, normalizedOrigin);

    addEntry({
      loc,
      lastmod: formatSitemapDate(service.updatedAt ?? settings?.updatedAt ?? null, now),
      changefreq: 'weekly',
      priority: '0.8',
      ...(serviceImage
        ? {
            images: [
              {
                loc: serviceImage,
                title: service.title || service.slug,
              },
            ],
          }
        : {}),
    });
  }

  // 3. Any additional indexable internal nav paths configured in settings (excluding hashes and private routes)
  for (const nav of settings?.navLinks || []) {
    if (!nav?.visible || typeof nav.href !== 'string') continue;
    const href = nav.href.trim();
    if (!href.startsWith('/') || href.startsWith('/#') || href.includes('#') || href.includes('?')) {
      continue;
    }
    const cleanHref = href === '/' ? '/' : href.replace(/\/+$/, '');
    if (!cleanHref || isDisallowedPath(cleanHref)) continue;
    const loc = cleanHref === '/' ? `${normalizedOrigin}/` : `${normalizedOrigin}${cleanHref}`;
    addEntry({
      loc,
      lastmod: defaultLastmod,
      changefreq: 'monthly',
      priority: '0.6',
    });
  }

  return entries;
}

export function renderSitemapXml(entries: SitemapUrlEntry[]): string {
  const urlBlocks = entries
    .map((entry) => {
      const imageLines = (entry.images || [])
        .map(
          (img) => `    <image:image>
      <image:loc>${escapeXml(img.loc)}</image:loc>${
        img.title ? `\n      <image:title>${escapeXml(img.title)}</image:title>` : ''
      }
    </image:image>`
        )
        .join('\n');

      return `  <url>
    <loc>${escapeXml(entry.loc)}</loc>
    <lastmod>${escapeXml(entry.lastmod)}</lastmod>
    <changefreq>${escapeXml(entry.changefreq)}</changefreq>
    <priority>${escapeXml(entry.priority)}</priority>${imageLines ? `\n${imageLines}` : ''}
  </url>`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
        xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
${urlBlocks}
</urlset>
`;
}

export function generateSitemapXml(options: GenerateSitemapOptions): string {
  const entries = collectSitemapEntries(options);
  return renderSitemapXml(entries);
}

export function buildRobotsTxt(rawOrigin: string): string {
  const origin = normalizeOriginUrl(rawOrigin);
  const disallowLines = NOINDEX_ROUTE_PREFIXES.map((prefix) => `Disallow: ${prefix}`).join('\n');
  return `User-agent: *
Allow: /
${disallowLines}
Content-Signal: search=yes, ai-input=yes, ai-train=no

Sitemap: ${origin}/sitemap.xml
`;
}

export async function writeStaticSitemapFile(options: {
  outputPath?: string;
  origin: string;
  services: ServiceItem[];
  settings?: Partial<SiteSettings>;
  now?: Date;
}): Promise<{ outputPath: string; urlCount: number }> {
  const workspaceRoot = path.resolve(process.cwd());
  const targetRelative = options.outputPath || 'public/sitemap.xml';
  const resolvedPath = path.resolve(workspaceRoot, targetRelative);

  if (!resolvedPath.startsWith(workspaceRoot + path.sep)) {
    throw new Error('Sitemap output path must remain inside the workspace directory.');
  }

  const entries = collectSitemapEntries({
    origin: options.origin,
    services: options.services,
    settings: options.settings,
    now: options.now,
  });
  const xml = renderSitemapXml(entries);

  await fs.promises.mkdir(path.dirname(resolvedPath), { recursive: true });
  await fs.promises.writeFile(resolvedPath, xml, 'utf-8');

  return {
    outputPath: resolvedPath,
    urlCount: entries.length,
  };
}
