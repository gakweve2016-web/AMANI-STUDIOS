import { isConfiguredContactValue, isConfiguredSocialUrl, isValidEmail } from './validation';
import type { SiteSettings, SocialLinkItem } from '../types/cms';

export const DEFAULT_STUDIO_INBOX = 'bookings@amanistudios.live';

export interface StudioFaqEntry {
  question: string;
  answer: string;
}

export const STUDIO_FAQS: readonly StudioFaqEntry[] = [
  {
    question: 'What creative production services does Amani Studio offer?',
    answer:
      'Amani Studio provides commercial photography, cinema videography, multi-camera event livestreaming, live event and conference coverage, conference sound systems, podcast studio production, promotional branding materials, and studio-directed AI content creation.',
  },
  {
    question: 'How do I book Amani Studio or request a production quote?',
    answer:
      'Submit your event date, preferred service, venue location, and scope using the online booking request form or email bookings@amanistudios.live. Requests enter Pending review while our coordinator confirms crew and equipment availability.',
  },
  {
    question: 'Can organizations purchase studio cameras, microphones, or accessories?',
    answer:
      'Yes. Amani Studio operates a curated Equipment Shop featuring cinema camera bodies, broadcast XLR microphones, wireless microphone kits, carbon fluid-head tripods, and prime lenses for studio pickup or local delivery.',
  },
  {
    question: 'Does Amani Studio support multi-camera livestreaming and conference sound?',
    answer:
      'Yes. Our broadcast and audio engineers deploy redundant multi-camera live switching for YouTube, Zoom, and RTMP alongside calibrated conference PA systems and wireless microphones.',
  },
] as const;

export const DEFAULT_STUDIO_CITY = 'Kigali';
export const DEFAULT_STUDIO_COUNTRY = 'RW';

function readServerEnv(key: string): string {
  try {
    if (typeof process !== 'undefined' && process?.env && typeof process.env[key] === 'string') {
      return process.env[key]!.trim();
    }
  } catch {
    // Ignore in restricted browser environments
  }
  return '';
}

export function resolveStudioEmail(settings?: Partial<SiteSettings> | null): string {
  const candidate = settings?.contactEmail?.trim() || '';
  if (isConfiguredContactValue(candidate) && isValidEmail(candidate)) {
    return candidate;
  }
  return DEFAULT_STUDIO_INBOX;
}

export function resolveStudioPhone(settings?: Partial<SiteSettings> | null): string | null {
  const candidate = settings?.contactPhone?.trim() || '';
  if (isConfiguredContactValue(candidate)) {
    return candidate;
  }
  const whatsapp = settings?.whatsappNumber?.trim() || '';
  if (isConfiguredContactValue(whatsapp)) {
    return whatsapp;
  }
  const envPhone = readServerEnv('STUDIO_PHONE');
  if (isConfiguredContactValue(envPhone)) {
    return envPhone;
  }
  return null;
}

export interface ResolvedStudioAddress {
  streetAddress?: string;
  addressLocality: string;
  addressCountry: string;
  formatted: string;
}

export function resolveStudioAddress(
  settings?: Partial<SiteSettings> | null
): ResolvedStudioAddress {
  const rawSettingsAddress = settings?.physicalAddress?.trim() || '';
  const envAddress = readServerEnv('STUDIO_ADDRESS');
  const streetAddress = isConfiguredContactValue(rawSettingsAddress)
    ? rawSettingsAddress
    : isConfiguredContactValue(envAddress)
      ? envAddress
      : undefined;

  const addressLocality = readServerEnv('STUDIO_CITY') || DEFAULT_STUDIO_CITY;
  const addressCountry = readServerEnv('STUDIO_COUNTRY') || DEFAULT_STUDIO_COUNTRY;
  const formatted = streetAddress
    ? `${streetAddress}, ${addressLocality}, ${addressCountry}`
    : `${addressLocality}, ${addressCountry}`;

  return {
    ...(streetAddress ? { streetAddress } : {}),
    addressLocality,
    addressCountry,
    formatted,
  };
}

const PLATFORM_PROFILE_BUILDERS: Record<string, (cleanHandle: string) => string> = {
  youtube: (handle) =>
    `https://www.youtube.com/${handle.startsWith('@') ? handle : `@${handle.replace(/\s+/g, '').toLowerCase()}`}`,
  instagram: (handle) =>
    `https://www.instagram.com/${handle.replace(/^@/, '').replace(/\s+/g, '').toLowerCase()}`,
  tiktok: (handle) =>
    `https://www.tiktok.com/${handle.startsWith('@') ? handle : `@${handle.replace(/\s+/g, '').toLowerCase()}`}`,
  facebook: (handle) =>
    `https://www.facebook.com/${handle.replace(/^@/, '').replace(/\s+/g, '').toLowerCase()}`,
  linkedin: (handle) =>
    `https://www.linkedin.com/company/${handle.replace(/^@/, '').replace(/\s+/g, '-').toLowerCase()}`,
  x: (handle) =>
    `https://x.com/${handle.replace(/^@/, '').replace(/\s+/g, '').toLowerCase()}`,
  twitter: (handle) =>
    `https://x.com/${handle.replace(/^@/, '').replace(/\s+/g, '').toLowerCase()}`,
};

/**
 * Resolves verified external sameAs social profile URLs from CMS settings,
 * safely expanding enabled studio handles when the base domain is stored without a slug.
 */
export function resolveSocialProfileUrls(socialLinks?: SocialLinkItem[] | null): string[] {
  const seen = new Set<string>();
  const urls: string[] = [];

  for (const item of socialLinks || []) {
    if (!item || !item.enabled) continue;
    const rawUrl = (item.url || '').trim();
    if (isConfiguredSocialUrl(rawUrl)) {
      if (!seen.has(rawUrl)) {
        seen.add(rawUrl);
        urls.push(rawUrl);
      }
      continue;
    }

    const handle = (item.handle || '').trim();
    const platformKey = (item.platform || '').trim().toLowerCase();
    const builder = PLATFORM_PROFILE_BUILDERS[platformKey];
    if (handle && builder) {
      const derived = builder(handle);
      if (isConfiguredSocialUrl(derived) && !seen.has(derived)) {
        seen.add(derived);
        urls.push(derived);
      }
    }
  }

  return urls;
}
