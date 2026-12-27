import fs from 'fs';
import path from 'path';
import { getOptimizedImageSources, getPreferredPreloadUrl } from '../lib/imageOptimization';
import { APP_ROUTES, getServiceDetailPath } from '../lib/routes';
import {
  DEFAULT_GALLERY,
  DEFAULT_HERO_SLIDES,
  DEFAULT_OFFERS,
  DEFAULT_PRODUCTS,
  DEFAULT_SERVICES,
  DEFAULT_SITE_SETTINGS,
  DEFAULT_TEAM,
  DEFAULT_TESTIMONIALS,
} from '../lib/seedData';
import {
  STUDIO_FAQS,
  resolveSocialProfileUrls,
  resolveStudioAddress,
  resolveStudioEmail,
  resolveStudioPhone,
} from '../lib/studioIdentity';
import { isConfiguredContactValue } from '../lib/validation';
import type {
  GalleryItem,
  HeroSlide,
  ProductItem,
  PromotionalOffer,
  ServiceItem,
  SiteSettings,
  TeamMember,
  TestimonialItem,
} from '../types/cms';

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

export interface PublicCmsCacheData {
  settings: SiteSettings;
  heroSlides: HeroSlide[];
  services: ServiceItem[];
  offers: PromotionalOffer[];
  products: ProductItem[];
  team: TeamMember[];
  gallery: GalleryItem[];
  testimonials: TestimonialItem[];
  isSeeded: boolean;
  generatedAt: number;
}

const PUBLIC_CMS_CACHE_TTL_MS = 60_000;
const FIRESTORE_FETCH_TIMEOUT_MS = 1_800;

let cachedData: (PublicCmsCacheData & { expiresAt: number }) | null = null;
let refreshInFlight: Promise<PublicCmsCacheData> | null = null;

function snapshotCachedData(data: PublicCmsCacheData): PublicCmsCacheData {
  return {
    settings: data.settings,
    heroSlides: data.heroSlides,
    services: data.services,
    offers: data.offers,
    products: data.products,
    team: data.team,
    gallery: data.gallery,
    testimonials: data.testimonials,
    isSeeded: data.isSeeded,
    generatedAt: data.generatedAt,
  };
}

function buildDefaultPublicCms(now: number): PublicCmsCacheData {
  return {
    settings: DEFAULT_SITE_SETTINGS,
    heroSlides: DEFAULT_HERO_SLIDES,
    services: DEFAULT_SERVICES,
    offers: DEFAULT_OFFERS,
    products: DEFAULT_PRODUCTS,
    team: DEFAULT_TEAM,
    gallery: DEFAULT_GALLERY,
    testimonials: DEFAULT_TESTIMONIALS,
    isSeeded: false,
    generatedAt: now,
  };
}

export function invalidateSeoCache() {
  cachedData = null;
  refreshInFlight = null;
}

async function queryPublicCollection<T extends { order?: number }>(
  base: string,
  apiKey: string,
  collectionId: string
): Promise<T[] | null> {
  try {
    const res = await fetch(`${base}:runQuery?key=${encodeURIComponent(apiKey)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(FIRESTORE_FETCH_TIMEOUT_MS),
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId }],
          limit: 100,
        },
      }),
    });
    if (!res.ok) return null;
    const rawRows = (await res.json()) as Array<{
      document?: { name: string; fields?: Record<string, FirestoreValue> };
    }>;
    const docs = Array.isArray(rawRows)
      ? rawRows
          .map((row) => row.document)
          .filter((d): d is { name: string; fields?: Record<string, FirestoreValue> } => Boolean(d))
      : [];
    if (docs.length === 0) return [];
    return docs
      .map((d) => decodeFirestoreDoc(d) as unknown as T)
      .sort((a, b) => (a.order ?? 99) - (b.order ?? 99));
  } catch {
    return null;
  }
}

async function fetchPublicCmsFromFirestore(): Promise<PublicCmsCacheData> {
  const now = Date.now();
  const cfg = loadFirebaseConfig();
  if (!cfg || !cfg.projectId || cfg.projectId === 'remixed-project-id') {
    const fallback = buildDefaultPublicCms(now);
    cachedData = {
      ...fallback,
      expiresAt: now + PUBLIC_CMS_CACHE_TTL_MS,
    };
    return fallback;
  }

  const base = `https://firestore.googleapis.com/v1/projects/${cfg.projectId}/databases/${cfg.firestoreDatabaseId || '(default)'}/documents`;
  let settings: SiteSettings = DEFAULT_SITE_SETTINGS;
  let heroSlides: HeroSlide[] = DEFAULT_HERO_SLIDES;
  let services: ServiceItem[] = DEFAULT_SERVICES;
  let offers: PromotionalOffer[] = DEFAULT_OFFERS;
  let products: ProductItem[] = DEFAULT_PRODUCTS;
  let team: TeamMember[] = DEFAULT_TEAM;
  let gallery: GalleryItem[] = DEFAULT_GALLERY;
  let testimonials: TestimonialItem[] = DEFAULT_TESTIMONIALS;
  let isSeeded = false;

  try {
    const [
      settingsRes,
      rawSlides,
      rawServices,
      rawOffers,
      rawProducts,
      rawTeam,
      rawGallery,
      rawTestimonials,
    ] = await Promise.all([
      fetch(`${base}/site_settings/main?key=${encodeURIComponent(cfg.apiKey)}`, {
        signal: AbortSignal.timeout(FIRESTORE_FETCH_TIMEOUT_MS),
      }).catch(() => null),
      queryPublicCollection<HeroSlide>(base, cfg.apiKey, 'hero_slides'),
      queryPublicCollection<ServiceItem>(base, cfg.apiKey, 'services'),
      queryPublicCollection<PromotionalOffer>(base, cfg.apiKey, 'offers'),
      queryPublicCollection<ProductItem>(base, cfg.apiKey, 'products'),
      queryPublicCollection<TeamMember>(base, cfg.apiKey, 'team_members'),
      queryPublicCollection<GalleryItem>(base, cfg.apiKey, 'gallery_items'),
      queryPublicCollection<TestimonialItem>(base, cfg.apiKey, 'testimonials'),
    ]);

    if (settingsRes && settingsRes.ok) {
      const rawSettings = (await settingsRes.json()) as {
        name: string;
        fields?: Record<string, FirestoreValue>;
      };
      if (rawSettings.fields) {
        isSeeded = true;
        settings = {
          ...DEFAULT_SITE_SETTINGS,
          ...(decodeFirestoreDoc(rawSettings) as Partial<SiteSettings>),
        };
      }
    }

    if (rawSlides) {
      if (rawSlides.length > 0) {
        const defaultSlide6 = DEFAULT_HERO_SLIDES.find((s) => s.id === 'slide_6');
        heroSlides = rawSlides.map((slide) => {
          if (
            slide.id === 'slide_6' &&
            defaultSlide6 &&
            slide.imageUrl === '/src/assets/images/offer_sound_events_1795005477102.jpg'
          ) {
            return {
              ...slide,
              mediaId: defaultSlide6.mediaId,
              imageUrl: defaultSlide6.imageUrl,
              altText: defaultSlide6.altText,
            };
          }
          return slide;
        });
      } else if (isSeeded) {
        heroSlides = [];
      }
    }

    if (rawServices) {
      if (rawServices.length > 0) {
        const published = rawServices.filter((s) => s.published !== false);
        if (!isSeeded) {
          const existingIds = new Set(rawServices.map((s) => s.id));
          const existingSlugs = new Set(rawServices.map((s) => s.slug));

          const missingBuiltIn = DEFAULT_SERVICES.filter(
            (def) =>
              (def.id === 'svc_livestreaming' ||
                def.id === 'svc_promotional_materials' ||
                def.id === 'svc_ai_content') &&
              !existingIds.has(def.id) &&
              !existingSlugs.has(def.slug)
          );
          services =
            missingBuiltIn.length > 0
              ? [...published, ...missingBuiltIn].sort((a, b) => (a.order ?? 99) - (b.order ?? 99))
              : published;
        } else {
          services = published;
        }
      } else if (isSeeded) {
        services = [];
      }
    }

    if (rawOffers) {
      if (rawOffers.length > 0) offers = rawOffers;
      else if (isSeeded) offers = [];
    }

    if (rawProducts) {
      if (rawProducts.length > 0) products = rawProducts.filter((p) => p.published !== false);
      else if (isSeeded) products = [];
    }

    if (rawTeam) {
      if (rawTeam.length > 0) team = rawTeam;
      else if (isSeeded) team = [];
    }

    if (rawGallery) {
      if (rawGallery.length > 0) gallery = rawGallery;
      else if (isSeeded) gallery = [];
    }

    if (rawTestimonials) {
      if (rawTestimonials.length > 0) testimonials = rawTestimonials;
      else if (isSeeded) testimonials = [];
    }
  } catch {
    // Fallback gracefully to defaults if network/database unavailable during startup
  }

  const nextData: PublicCmsCacheData = {
    settings,
    heroSlides,
    services,
    offers,
    products,
    team,
    gallery,
    testimonials,
    isSeeded,
    generatedAt: now,
  };

  cachedData = {
    ...nextData,
    expiresAt: now + PUBLIC_CMS_CACHE_TTL_MS,
  };

  return snapshotCachedData(nextData);
}

function triggerBackgroundRefresh(): Promise<PublicCmsCacheData> {
  if (!refreshInFlight) {
    refreshInFlight = fetchPublicCmsFromFirestore().finally(() => {
      refreshInFlight = null;
    });
  }
  return refreshInFlight;
}

export async function getPublicCmsForSeo(): Promise<PublicCmsCacheData> {
  const now = Date.now();
  if (cachedData) {
    if (now >= cachedData.expiresAt) {
      void triggerBackgroundRefresh();
    }
    return snapshotCachedData(cachedData);
  }

  return triggerBackgroundRefresh();
}

export function escapeAttr(str: string): string {
  return str
    .replace(/[\r\n\u0000-\u001F\u007F]+/g, ' ')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escapeHtmlText(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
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

function resolveAssetUrl(rawUrl: string | undefined | null, originUrl: string): string {
  if (!isSafeSeoAssetUrl(rawUrl)) return '';
  const trimmed = rawUrl!.trim();
  return trimmed.startsWith('http') ? trimmed : `${originUrl}${trimmed}`;
}

export function buildSeoHtmlInjection(
  htmlTemplate: string,
  reqPath: string,
  originUrl: string,
  settings: SiteSettings,
  services: ServiceItem[],
  products: ProductItem[] = DEFAULT_PRODUCTS,
  bootstrapData?: Partial<PublicCmsCacheData>
): { html: string; statusCode: number } {
  const cleanPath = (reqPath.split('?')[0] || '/').replace(/\/+$/, '') || '/';
  const canonicalUrl = `${originUrl}${cleanPath === '/' ? '' : cleanPath}`;
  const company = settings.companyName || 'Amani Studio';
  const defaultOgImage = resolveAssetUrl(settings.ogImageUrl, originUrl);
  const logoImage = resolveAssetUrl(settings.logoUrl, originUrl) || defaultOgImage;

  const studioEmail = resolveStudioEmail(settings);
  const studioPhone = resolveStudioPhone(settings);
  const studioAddress = resolveStudioAddress(settings);
  const sameAs = resolveSocialProfileUrls(settings.socialLinks);
  const publishedServices = (services || [])
    .filter((s) => s.published !== false)
    .sort((a, b) => (a.order ?? 99) - (b.order ?? 99));
  const publishedProducts = (products || [])
    .filter((p) => p.published !== false)
    .sort((a, b) => (a.order ?? 99) - (b.order ?? 99));

  let pageTitle = settings.seoTitle || `${company} — Creative Media Production`;
  let pageDesc = settings.seoDescription || settings.aboutDescription;
  let ogImage = defaultOgImage;
  let robotsContent = 'index, follow';
  let statusCode = 200;
  let ssrH1 = `${company} — ${settings.tagline || 'Creative Media, Sound & Event Production'}`;
  let ssrSummary = pageDesc;

  const addressNode: Record<string, unknown> = {
    '@type': 'PostalAddress',
    ...(studioAddress.streetAddress ? { streetAddress: studioAddress.streetAddress } : {}),
    addressLocality: studioAddress.addressLocality,
    addressCountry: studioAddress.addressCountry,
  };

  const resolvedAreaServed = isConfiguredContactValue(settings.serviceArea)
    ? settings.serviceArea.trim()
    : `${studioAddress.addressLocality}, Rwanda`;

  const contactPointNode = {
    '@type': 'ContactPoint',
    contactType: 'customer service',
    email: studioEmail,
    ...(studioPhone ? { telephone: studioPhone } : {}),
    availableLanguage: ['English', 'French', 'Kinyarwanda', 'Swahili'],
  };

  const organizationNode: Record<string, unknown> = {
    '@type': 'Organization',
    '@id': `${originUrl}/#organization`,
    name: company,
    description: settings.aboutDescription || pageDesc,
    url: originUrl,
    email: studioEmail,
    ...(studioPhone ? { telephone: studioPhone } : {}),
    ...(logoImage ? { logo: logoImage, image: logoImage } : {}),
    address: addressNode,
    areaServed: resolvedAreaServed,
    contactPoint: contactPointNode,
    ...(sameAs.length > 0 ? { sameAs } : {}),
  };

  const localBusinessNode: Record<string, unknown> = {
    '@type': 'LocalBusiness',
    '@id': `${originUrl}/#localbusiness`,
    name: company,
    description: settings.aboutDescription || pageDesc,
    url: originUrl,
    email: studioEmail,
    ...(studioPhone ? { telephone: studioPhone } : {}),
    ...(ogImage ? { image: ogImage } : {}),
    address: addressNode,
    areaServed: resolvedAreaServed,
    contactPoint: contactPointNode,
    parentOrganization: { '@id': `${originUrl}/#organization` },
    ...(sameAs.length > 0 ? { sameAs } : {}),
  };

  const professionalServiceNode: Record<string, unknown> = {
    '@type': 'ProfessionalService',
    '@id': `${originUrl}/#professionalservice`,
    name: company,
    description: pageDesc,
    url: originUrl,
    email: studioEmail,
    ...(studioPhone ? { telephone: studioPhone } : {}),
    ...(ogImage ? { image: ogImage } : {}),
    address: addressNode,
    areaServed: resolvedAreaServed,
    ...(sameAs.length > 0 ? { sameAs } : {}),
  };

  const webSiteNode: Record<string, unknown> = {
    '@type': 'WebSite',
    '@id': `${originUrl}/#website`,
    url: originUrl,
    name: company,
    description: pageDesc,
    publisher: { '@id': `${originUrl}/#organization` },
  };

  const serviceGraphNodes = publishedServices.map((svc) => ({
    '@type': 'Service',
    '@id': `${originUrl}${getServiceDetailPath(svc.slug)}#service`,
    name: svc.title,
    description: svc.fullDescription || svc.shortSummary,
    url: `${originUrl}${getServiceDetailPath(svc.slug)}`,
    provider: { '@id': `${originUrl}/#organization` },
    ...(svc.startingPrice > 0
      ? {
          offers: {
            '@type': 'Offer',
            price: String(svc.startingPrice),
            priceCurrency: settings.currencyCode || 'RWF',
            url: `${originUrl}${getServiceDetailPath(svc.slug)}`,
          },
        }
      : {}),
  }));

  const productGraphNodes = publishedProducts.map((prod) => ({
    '@type': 'Product',
    '@id': `${originUrl}/#product-${prod.id}`,
    name: prod.name,
    description: prod.shortDescription,
    category: prod.category,
    ...(resolveAssetUrl(prod.imageUrl, originUrl)
      ? { image: resolveAssetUrl(prod.imageUrl, originUrl) }
      : {}),
    brand: { '@id': `${originUrl}/#organization` },
    offers: {
      '@type': 'Offer',
      price: String(prod.price),
      priceCurrency: settings.currencyCode || 'RWF',
      availability:
        prod.inStock && prod.stockQuantity !== 0
          ? 'https://schema.org/InStock'
          : 'https://schema.org/OutOfStock',
      url: `${originUrl}/#products`,
    },
  }));

  const faqPageNode: Record<string, unknown> = {
    '@type': 'FAQPage',
    '@id': `${originUrl}/#faq`,
    mainEntity: STUDIO_FAQS.map((item) => ({
      '@type': 'Question',
      name: item.question,
      acceptedAnswer: {
        '@type': 'Answer',
        text: item.answer,
      },
    })),
  };

  let jsonLd: Record<string, unknown> | null = null;
  const isAdminRoute = cleanPath === APP_ROUTES.ADMIN || cleanPath.startsWith('/admin/');

  if (cleanPath === '/' || cleanPath === '') {
    jsonLd = {
      '@context': 'https://schema.org',
      '@graph': [
        organizationNode,
        localBusinessNode,
        professionalServiceNode,
        webSiteNode,
        faqPageNode,
        ...serviceGraphNodes,
        ...productGraphNodes,
      ],
    };
  } else if (cleanPath === APP_ROUTES.ABOUT) {
    pageTitle = `About Us | ${company}`;
    pageDesc = settings.aboutDescription || pageDesc;
    ssrH1 = `About ${company}`;
    ssrSummary = `${settings.aboutDescription} ${settings.aboutServicesSummary || ''}`.trim();
    jsonLd = {
      '@context': 'https://schema.org',
      '@graph': [
        organizationNode,
        localBusinessNode,
        {
          '@type': 'AboutPage',
          url: canonicalUrl,
          name: pageTitle,
          description: pageDesc,
          mainEntity: { '@id': `${originUrl}/#organization` },
        },
        {
          '@type': 'BreadcrumbList',
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: 'Home', item: originUrl },
            { '@type': 'ListItem', position: 2, name: 'About Us', item: canonicalUrl },
          ],
        },
      ],
    };
  } else if (cleanPath === APP_ROUTES.CONTACT) {
    pageTitle = `Contact Us | ${company}`;
    pageDesc = `Contact ${company} for commercial photography, videography, livestreaming, podcast production, and event sound bookings.`;
    ssrH1 = `Contact ${company}`;
    ssrSummary = pageDesc;
    jsonLd = {
      '@context': 'https://schema.org',
      '@graph': [
        organizationNode,
        localBusinessNode,
        {
          '@type': 'ContactPage',
          url: canonicalUrl,
          name: pageTitle,
          description: pageDesc,
          mainEntity: { '@id': `${originUrl}/#organization` },
        },
        {
          '@type': 'BreadcrumbList',
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: 'Home', item: originUrl },
            { '@type': 'ListItem', position: 2, name: 'Contact Us', item: canonicalUrl },
          ],
        },
      ],
    };
  } else if (cleanPath.startsWith('/services/')) {
    const slug = decodeURIComponent(cleanPath.slice('/services/'.length));
    const matched = publishedServices.find((s) => s.slug === slug);
    if (matched) {
      pageTitle = matched.seoTitle || `${matched.title} | ${company}`;
      pageDesc = matched.seoDescription || matched.shortSummary;
      ssrH1 = matched.title;
      ssrSummary = matched.fullDescription || matched.shortSummary;
      const serviceImg = resolveAssetUrl(matched.imageUrl, originUrl);
      if (serviceImg) ogImage = serviceImg;
      jsonLd = {
        '@context': 'https://schema.org',
        '@graph': [
          organizationNode,
          {
            '@type': 'Service',
            name: matched.title,
            description: matched.fullDescription || matched.shortSummary,
            url: canonicalUrl,
            provider: { '@id': `${originUrl}/#organization` },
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
      ssrH1 = 'Service Not Found';
      ssrSummary = pageDesc;
    }
  } else if (cleanPath === APP_ROUTES.PRIVACY) {
    pageTitle = `Privacy Policy | ${company}`;
    pageDesc = `Privacy policy and customer data protection standards for ${company}.`;
    ssrH1 = 'Privacy Policy';
    ssrSummary = settings.privacyPolicyContent || pageDesc;
    jsonLd = {
      '@context': 'https://schema.org',
      '@graph': [
        organizationNode,
        {
          '@type': 'WebPage',
          url: canonicalUrl,
          name: pageTitle,
          description: pageDesc,
        },
        {
          '@type': 'BreadcrumbList',
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: 'Home', item: originUrl },
            { '@type': 'ListItem', position: 2, name: 'Privacy Policy', item: canonicalUrl },
          ],
        },
      ],
    };
  } else if (cleanPath === APP_ROUTES.TERMS) {
    pageTitle = `Terms and Conditions | ${company}`;
    pageDesc = `Booking terms and creative production service conditions for ${company}.`;
    ssrH1 = 'Terms and Conditions';
    ssrSummary = settings.termsContent || pageDesc;
    jsonLd = {
      '@context': 'https://schema.org',
      '@graph': [
        organizationNode,
        {
          '@type': 'WebPage',
          url: canonicalUrl,
          name: pageTitle,
          description: pageDesc,
        },
        {
          '@type': 'BreadcrumbList',
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: 'Home', item: originUrl },
            { '@type': 'ListItem', position: 2, name: 'Terms and Conditions', item: canonicalUrl },
          ],
        },
      ],
    };
  } else if (isAdminRoute) {
    pageTitle = `Admin Dashboard | ${company}`;
    pageDesc = `Protected administrator workspace for ${company}.`;
    robotsContent = 'noindex, nofollow';
    ssrH1 = `${company} Administration`;
    ssrSummary = pageDesc;
  } else {
    statusCode = 404;
    pageTitle = `Page Not Found | ${company}`;
    pageDesc = `The requested page was not found on ${company}.`;
    robotsContent = 'noindex, follow';
    ssrH1 = 'Page Not Found';
    ssrSummary = pageDesc;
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

  if (isSafeSeoAssetUrl(settings.faviconUrl)) {
    const resolvedFavicon = settings.faviconUrl.startsWith('http')
      ? settings.faviconUrl
      : `${originUrl}${settings.faviconUrl}`;
    out = out.replace(
      /<link\s+rel="icon"[^>]*\/?>/i,
      `<link rel="icon" href="${escapeAttr(resolvedFavicon)}" />`
    );
  }

  // Preload official studio logo and homepage above-the-fold hero LCP image so browser fetches them at t=0
  const preloadLines: string[] = [];
  if (!isAdminRoute && isSafeSeoAssetUrl(settings.logoUrl)) {
    const logoHref = getPreferredPreloadUrl(settings.logoUrl, 'logo');
    preloadLines.push(
      `<link rel="preload" as="image" href="${escapeAttr(logoHref)}" fetchpriority="high" />`
    );
  }
  if (!isAdminRoute && (cleanPath === '/' || cleanPath === '')) {
    const activeSlides = (bootstrapData?.heroSlides || DEFAULT_HERO_SLIDES)
      .filter((s) => s.active !== false)
      .sort((a, b) => (a.order ?? 99) - (b.order ?? 99));
    const firstHeroUrl = activeSlides[0]?.imageUrl;
    if (isSafeSeoAssetUrl(firstHeroUrl)) {
      const heroSources = getOptimizedImageSources(firstHeroUrl, 'hero');
      const preferredHero = heroSources.webpSrc || heroSources.fallbackSrc;
      const srcSetAttr =
        heroSources.isBundledStatic && heroSources.webpSrcSet
          ? ` imagesrcset="${escapeAttr(heroSources.webpSrcSet)}" imagesizes="100vw"`
          : '';
      preloadLines.push(
        `<link rel="preload" as="image" href="${escapeAttr(preferredHero)}"${srcSetAttr} fetchpriority="high" />`
      );
    }
  }

  const extraMetaLines = [
    ...preloadLines,
    `<link rel="canonical" href="${escapeAttr(canonicalUrl)}" />`,
    `<link rel="alternate" type="text/markdown" title="LLMs.txt" href="${escapeAttr(`${originUrl}/llms.txt`)}" />`,
    `<link rel="service-desc" type="application/json" title="MCP Server Card" href="${escapeAttr(`${originUrl}/.well-known/mcp/server-card.json`)}" />`,
    `<meta name="robots" content="${escapeAttr(robotsContent)}" />`,
    `<meta property="og:url" content="${escapeAttr(canonicalUrl)}" />`,
    `<meta property="og:site_name" content="${escapeAttr(company)}" />`,
    settings.seoKeywords ? `<meta name="keywords" content="${escapeAttr(settings.seoKeywords)}" />` : '',
    ogImage ? `<meta property="og:image" content="${escapeAttr(ogImage)}" />` : '',
    `<meta name="twitter:title" content="${escapeAttr(pageTitle)}" />`,
    `<meta name="twitter:description" content="${escapeAttr(pageDesc)}" />`,
    ogImage ? `<meta name="twitter:image" content="${escapeAttr(ogImage)}" />` : '',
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

  const bootstrapPayloadObj = !isAdminRoute
    ? {
        settings,
        heroSlides: bootstrapData?.heroSlides || DEFAULT_HERO_SLIDES,
        services,
        offers: bootstrapData?.offers || DEFAULT_OFFERS,
        products,
        team: bootstrapData?.team || DEFAULT_TEAM,
        gallery: bootstrapData?.gallery || DEFAULT_GALLERY,
        testimonials: bootstrapData?.testimonials || DEFAULT_TESTIMONIALS,
        isSeeded: Boolean(bootstrapData?.isSeeded),
        generatedAt: bootstrapData?.generatedAt || Date.now(),
      }
    : null;

  const bootstrapScript = bootstrapPayloadObj
    ? `\n    <script>window.__AMANI_BOOTSTRAP__=${JSON.stringify(bootstrapPayloadObj).replace(/</g, '\\u003c')};</script>`
    : '';

  // Semantic pre-hydration HTML inside <div id="root"> ensures static HTML readers and
  // automated crawlers observe heading hierarchy, contact links, and business/legal links immediately.
  // React replaces <div id="root"> on mount without affecting interactive layout or styling.
  const serviceLinksHtml = publishedServices
    .map(
      (svc) =>
        `<li><a href="${escapeAttr(getServiceDetailPath(svc.slug))}">${escapeHtmlText(svc.title)}</a></li>`
    )
    .join('');

  const ssrFallbackInner =
    isAdminRoute
      ? `<main><h1>${escapeHtmlText(ssrH1)}</h1><p>${escapeHtmlText(ssrSummary)}</p></main>`
      : `<header><nav aria-label="Studio Navigation"><a href="/">Home</a> <a href="/about">About Us</a> <a href="/contact">Contact Us</a> <a href="/privacy">Privacy Policy</a> <a href="/terms">Terms and Conditions</a></nav></header><main><h1>${escapeHtmlText(ssrH1)}</h1><p>${escapeHtmlText(ssrSummary)}</p><h2>Production Services</h2><ul>${serviceLinksHtml}</ul><h2>Studio Contact</h2><p>Email: <a href="mailto:${escapeAttr(studioEmail)}">${escapeHtmlText(studioEmail)}</a>${studioPhone ? ` · Phone: <a href="tel:${escapeAttr(studioPhone.replace(/[^+\d]/g, ''))}">${escapeHtmlText(studioPhone)}</a>` : ''} · Location: ${escapeHtmlText(studioAddress.formatted)}</p></main><footer><a href="/about">About Us</a> <a href="/contact">Contact Us</a> <a href="/privacy">Privacy Policy</a> <a href="/terms">Terms and Conditions</a></footer>`;

  const ssrFallbackHtml = `<div class="amani-ssr-fallback">${ssrFallbackInner}</div>`;

  out = out.replace('<!--SSR_META-->', extraMetaLines);
  out = out.replace('<!--SSR_JSONLD-->', `${jsonLdScript}${bootstrapScript}`);
  out = out.replace('<div id="root"></div>', `<div id="root">${ssrFallbackHtml}</div>`);

  return { html: out, statusCode };
}
