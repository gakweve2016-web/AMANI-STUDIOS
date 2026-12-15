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

export interface PublicCmsBootstrapPayload {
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

declare global {
  interface Window {
    __AMANI_BOOTSTRAP__?: PublicCmsBootstrapPayload;
  }
}

const SETTINGS_CACHE_KEY = 'amani_public_settings_v1';

export function readWindowBootstrap(): PublicCmsBootstrapPayload | null {
  if (typeof window === 'undefined') return null;
  const data = window.__AMANI_BOOTSTRAP__;
  if (!data || typeof data !== 'object' || !data.settings) return null;
  return data;
}

export function readCachedSettingsSnapshot(): Partial<SiteSettings> | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(SETTINGS_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SiteSettings>;
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

export function writeCachedSettingsSnapshot(settings: SiteSettings): void {
  if (typeof window === 'undefined') return;
  try {
    const safeSnapshot: Partial<SiteSettings> = {
      companyName: settings.companyName,
      tagline: settings.tagline,
      logoUrl: settings.logoUrl,
      logoFraming: settings.logoFraming,
      faviconUrl: settings.faviconUrl,
      announcementEnabled: settings.announcementEnabled,
      announcementText: settings.announcementText,
      announcementLinkText: settings.announcementLinkText,
      announcementLinkHref: settings.announcementLinkHref,
      navLinks: settings.navLinks,
      seoTitle: settings.seoTitle,
      seoDescription: settings.seoDescription,
      heroIntervalMs: settings.heroIntervalMs,
      aboutHeading: settings.aboutHeading,
      aboutDescription: settings.aboutDescription,
      aboutImageUrl: settings.aboutImageUrl,
      aboutImageAlt: settings.aboutImageAlt,
      aboutImageFraming: settings.aboutImageFraming,
      contactEmail: settings.contactEmail,
      contactPhone: settings.contactPhone,
      physicalAddress: settings.physicalAddress,
      currencyCode: settings.currencyCode,
      currencySymbol: settings.currencySymbol,
    };
    window.localStorage.setItem(SETTINGS_CACHE_KEY, JSON.stringify(safeSnapshot));
  } catch {
    // Ignore storage quota or private browsing errors
  }
}
