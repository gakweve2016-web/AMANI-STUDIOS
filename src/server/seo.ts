import fs from 'fs';
import path from 'path';
import { DEFAULT_SERVICES, DEFAULT_SITE_SETTINGS } from '../lib/seedData';
import { isConfiguredContactValue, isConfiguredSocialUrl } from '../lib/validation';
import type { ServiceItem, SiteSettings } from '../types/cms';

interface FirebaseConfigFile {
  projectId: string;
  apiKey: string;
  firestoreDatabaseId: string;
}

function loadFirebaseConfig(): FirebaseConfigFile | null {
  try {
    const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (!fs.existsSync(cfgPath)) return null;
    return JSON.parse(fs.readFileSync(cfgPath, 'utf-8')) as FirebaseConfigFile;
  } catch {
    return null;
  }
}

type FirestoreValue =
  | { stringValue: string }
  | { integerValue: string }
  | { doubleValue: number }
  | { booleanValue: boolean }
  | { timestampValue: string }
  | { nullValue: null }
  | { arrayValue: { values?: FirestoreValue[] } }
  | { mapValue: { fields?: Record<string, FirestoreValue> } };

function decodeFirestoreValue(val: FirestoreValue): unknown {
  if ('stringValue' in val) return val.stringValue;
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('booleanValue' in val) return val.booleanValue;
  if ('timestampValue' in val) return val.timestampValue;
  if ('nullValue' in val) return null;
  if ('arrayValue' in val) return (val.arrayValue.values || []).map(decodeFirestoreValue);
  if ('mapValue' in val) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val.mapValue.fields || {})) {
      out[k] = decodeFirestoreValue(v);
    }
    return out;
  }
  return undefined;
}

function decodeFirestoreDoc(doc: { name: string; fields?: Record<string, FirestoreValue> }) {
  const id = doc.name.split('/').pop() || '';
  const result: Record<string, unknown> = { id };
  for (const [k, v] of Object.entries(doc.fields || {})) {
    result[k] = decodeFirestoreValue(v);
  }
  return result;
}

let cachedData: {
  expiresAt: number;
  settings: SiteSettings;
  services: ServiceItem[];
} | null = null;

export function invalidateSeoCache() {
  cachedData = null;
}

export async function getPublicCmsForSeo(): Promise<{
  settings: SiteSettings;
  services: ServiceItem[];
}> {
  const now = Date.now();
  if (cachedData && now < cachedData.expiresAt) {
    return { settings: cachedData.settings, services: cachedData.services };
  }

  const cfg = loadFirebaseConfig();
  if (!cfg || !cfg.projectId || cfg.projectId === 'remixed-project-id') {
    return { settings: DEFAULT_SITE_SETTINGS, services: DEFAULT_SERVICES };
  }

  const base = `https://firestore.googleapis.com/v1/projects/${cfg.projectId}/databases/${cfg.firestoreDatabaseId || '(default)'}/documents`;
  let settings: SiteSettings = DEFAULT_SITE_SETTINGS;
  let services: ServiceItem[] = DEFAULT_SERVICES;

  try {
    const [settingsRes, servicesRes] = await Promise.all([
      fetch(`${base}/site_settings/main?key=${encodeURIComponent(cfg.apiKey)}`),
      fetch(`${base}:runQuery?key=${encodeURIComponent(cfg.apiKey)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          structuredQuery: {
            from: [{ collectionId: 'services' }],
            limit: 100,
          },
        }),
      }),
    ]);

    if (settingsRes.ok) {
      const rawSettings = (await settingsRes.json()) as {
        name: string;
        fields?: Record<string, FirestoreValue>;
      };
      if (rawSettings.fields) {
        settings = {
          ...DEFAULT_SITE_SETTINGS,
          ...(decodeFirestoreDoc(rawSettings) as Partial<SiteSettings>),
        };
      }
    }

    if (servicesRes.ok) {
      const rawRows = (await servicesRes.json()) as Array<{
        document?: { name: string; fields?: Record<string, FirestoreValue> };
      }>;
      const docs = Array.isArray(rawRows)
        ? rawRows.map((row) => row.document).filter((d): d is { name: string; fields?: Record<string, FirestoreValue> } => Boolean(d))
        : [];
      if (docs.length > 0) {
        services = docs
          .map((d) => decodeFirestoreDoc(d) as unknown as ServiceItem)
          .filter((s) => s.published !== false)
          .sort((a, b) => (a.order ?? 99) - (b.order ?? 99));

        const decodedDocs = docs.map((d) => decodeFirestoreDoc(d) as unknown as ServiceItem);
        const existingIds = new Set(decodedDocs.map((s) => s.id));
        const existingSlugs = new Set(decodedDocs.map((s) => s.slug));

        const missingBuiltIn = DEFAULT_SERVICES.filter(
          (def) =>
            (def.id === 'svc_livestreaming' ||
              def.id === 'svc_promotional_materials' ||
              def.id === 'svc_ai_content') &&
            !existingIds.has(def.id) &&
            !existingSlugs.has(def.slug)
        );
        if (missingBuiltIn.length > 0) {
          services = [...services, ...missingBuiltIn].sort(
            (a, b) => (a.order ?? 99) - (b.order ?? 99)
          );
        }
      }
    }
  } catch {
    // Fallback gracefully to defaults if network/database unavailable during startup
  }

  cachedData = {
    expiresAt: now + 15_000,
    settings,
    services,
  };

  return { settings, services };
}

export function escapeAttr(str: string): string {
  return str
    .replace(/[\r\n\u0000-\u001F\u007F]+/g, ' ')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function isSafeSeoAssetUrl(rawUrl?: string | null): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  const lower = trimmed.toLowerCase();
  if (lower.startsWith('javascript:') || lower.startsWith('data:')) return false;
  if (lower.includes('image/svg+xml') || /\.svgz?(?:$|\?|#)/i.test(trimmed)) return false;
  return lower.startsWith('http://') || lower.startsWith('https://') || trimmed.startsWith('/');
}

export function buildSeoHtmlInjection(
  htmlTemplate: string,
  reqPath: string,
  originUrl: string,
  settings: SiteSettings,
  services: ServiceItem[]
): { html: string; statusCode: number } {
  const cleanPath = reqPath.split('?')[0] || '/';
  const canonicalUrl = `${originUrl}${cleanPath === '/' ? '' : cleanPath}`;
  const company = settings.companyName || 'Amani Studio';
  const defaultOgImage = isSafeSeoAssetUrl(settings.ogImageUrl)
    ? settings.ogImageUrl.startsWith('http')
      ? settings.ogImageUrl
      : `${originUrl}${settings.ogImageUrl}`
    : '';

  let pageTitle = settings.seoTitle || `${company} — Creative Media Production`;
  let pageDesc = settings.seoDescription || settings.aboutDescription;
  let ogImage = defaultOgImage;
  let robotsContent = 'index, follow';
  let statusCode = 200;
  let jsonLd: Record<string, unknown> | null = null;

  const sameAs = (settings.socialLinks || [])
    .filter((s) => s.enabled && isConfiguredSocialUrl(s.url))
    .map((s) => s.url);

  const localBusinessSchema: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'ProfessionalService',
    name: company,
    description: pageDesc,
    url: originUrl,
    ...(ogImage ? { image: ogImage } : {}),
    ...(isConfiguredContactValue(settings.contactEmail) ? { email: settings.contactEmail } : {}),
    ...(isConfiguredContactValue(settings.contactPhone) ? { telephone: settings.contactPhone } : {}),
    ...(isConfiguredContactValue(settings.physicalAddress)
      ? {
          address: {
            '@type': 'PostalAddress',
            streetAddress: settings.physicalAddress,
          },
        }
      : {}),
    ...(isConfiguredContactValue(settings.serviceArea) ? { areaServed: settings.serviceArea } : {}),
    ...(sameAs.length > 0 ? { sameAs } : {}),
  };

  if (cleanPath === '/' || cleanPath === '') {
    jsonLd = localBusinessSchema;
  } else if (cleanPath.startsWith('/services/')) {
    const slug = cleanPath.replace('/services/', '').replace(/\/+$/, '');
    const matched = services.find((s) => s.slug === slug);
    if (matched) {
      pageTitle = matched.seoTitle || `${matched.title} | ${company}`;
      pageDesc = matched.seoDescription || matched.shortSummary;
      if (isSafeSeoAssetUrl(matched.imageUrl)) {
        ogImage = matched.imageUrl.startsWith('http')
          ? matched.imageUrl
          : `${originUrl}${matched.imageUrl}`;
      }
      jsonLd = {
        '@context': 'https://schema.org',
        '@graph': [
          {
            '@type': 'Service',
            name: matched.title,
            description: matched.fullDescription || matched.shortSummary,
            provider: {
              '@type': 'Organization',
              name: company,
              url: originUrl,
            },
            ...(matched.startingPrice > 0
              ? {
                  offers: {
                    '@type': 'Offer',
                    price: String(matched.startingPrice),
                    priceCurrency: settings.currencyCode || 'RWF',
                  },
                }
              : {}),
          },
          {
            '@type': 'BreadcrumbList',
            itemListElement: [
              { '@type': 'ListItem', position: 1, name: 'Home', item: originUrl },
              { '@type': 'ListItem', position: 2, name: matched.title, item: canonicalUrl },
            ],
          },
        ],
      };
    } else {
      statusCode = 404;
      pageTitle = `Service Not Found | ${company}`;
      pageDesc = 'The requested creative production service could not be found.';
      robotsContent = 'noindex, follow';
    }
  } else if (cleanPath === '/privacy') {
    pageTitle = `Privacy Policy | ${company}`;
    pageDesc = `Privacy policy and customer data protection standards for ${company}.`;
  } else if (cleanPath === '/terms') {
    pageTitle = `Terms and Conditions | ${company}`;
    pageDesc = `Booking terms and creative production service conditions for ${company}.`;
  } else if (cleanPath === '/admin' || cleanPath.startsWith('/admin/')) {
    pageTitle = `Admin Dashboard | ${company}`;
    pageDesc = `Protected administrator workspace for ${company}.`;
    robotsContent = 'noindex, nofollow';
  } else {
    statusCode = 404;
    pageTitle = `Page Not Found | ${company}`;
    pageDesc = `The requested page was not found on ${company}.`;
    robotsContent = 'noindex, follow';
  }

  let out = htmlTemplate;
  out = out.replace(/<title>[\s\S]*?<\/title>/i, `<title>${escapeAttr(pageTitle)}</title>`);
  out = out.replace(
    /<meta\s+name="description"[\s\S]*?\/>/i,
    `<meta name="description" content="${escapeAttr(pageDesc)}" />`
  );
  out = out.replace(
    /<meta\s+property="og:title"[\s\S]*?\/>/i,
    `<meta property="og:title" content="${escapeAttr(pageTitle)}" />`
  );
  out = out.replace(
    /<meta\s+property="og:description"[\s\S]*?\/>/i,
    `<meta property="og:description" content="${escapeAttr(pageDesc)}" />`
  );

  const extraMetaLines = [
    `<link rel="canonical" href="${escapeAttr(canonicalUrl)}" />`,
    `<meta name="robots" content="${escapeAttr(robotsContent)}" />`,
    `<meta property="og:url" content="${escapeAttr(canonicalUrl)}" />`,
    `<meta property="og:site_name" content="${escapeAttr(company)}" />`,
    settings.seoKeywords ? `<meta name="keywords" content="${escapeAttr(settings.seoKeywords)}" />` : '',
    ogImage ? `<meta property="og:image" content="${escapeAttr(ogImage)}" />` : '',
    `<meta name="twitter:title" content="${escapeAttr(pageTitle)}" />`,
    `<meta name="twitter:description" content="${escapeAttr(pageDesc)}" />`,
    ogImage ? `<meta name="twitter:image" content="${escapeAttr(ogImage)}" />` : '',
    isSafeSeoAssetUrl(settings.faviconUrl)
      ? `<link rel="icon" href="${escapeAttr(settings.faviconUrl.startsWith('http') ? settings.faviconUrl : `${originUrl}${settings.faviconUrl}`)}" />`
      : '',
    settings.googleSearchConsoleCode
      ? `<meta name="google-site-verification" content="${escapeAttr(settings.googleSearchConsoleCode)}" />`
      : '',
    settings.googleAnalyticsId && /^[A-Z0-9-]+$/i.test(settings.googleAnalyticsId.trim())
      ? `<script async src="https://www.googletagmanager.com/gtag/js?id=${escapeAttr(settings.googleAnalyticsId.trim())}"></script><script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','${escapeAttr(settings.googleAnalyticsId.trim())}');</script>`
      : '',
  ]
    .filter(Boolean)
    .join('\n    ');

  const jsonLdScript = jsonLd
    ? `<script type="application/ld+json">${JSON.stringify(jsonLd).replace(/</g, '\\u003c')}</script>`
    : '';

  out = out.replace('<!--SSR_META-->', extraMetaLines);
  out = out.replace('<!--SSR_JSONLD-->', jsonLdScript);

  return { html: out, statusCode };
}
