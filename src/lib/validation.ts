export const FIELD_LIMITS = {
  companyNameMax: 100,
  fullNameMin: 2,
  fullNameMax: 120,
  emailMin: 5,
  emailMax: 160,
  phoneMin: 5,
  phoneMax: 40,
  serviceMin: 2,
  serviceMax: 100,
  locationMin: 2,
  locationMax: 200,
  budgetMax: 80,
  detailsMax: 2000,
  subjectMin: 2,
  subjectMax: 160,
  messageMin: 5,
  messageMax: 3000,
  slugMin: 2,
  slugMax: 100,
  titleMax: 140,
  subtitleMax: 350,
  descriptionMax: 600,
  bioMax: 800,
  seoTitleMax: 120,
  seoDescriptionMax: 320,
} as const;

export const SLUG_PATTERN = /^[a-z0-9-]+$/;
export const EMAIL_PATTERN = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
export const DOC_ID_PATTERN = /^[a-zA-Z0-9_-]+$/;

export const BOOKING_SERVICES = [
  'Photography',
  'Videography',
  'Event coverage',
  'Livestreaming & live broadcast',
  'Promotional materials (pull-ups, banners, flyers, backdrops)',
  'Conference and meeting preparation',
  'Sound system services',
  'Podcast production',
  'Professional AI content creation',
  'Other',
] as const;

export const CURRENCY_PRESETS = [
  { code: 'RWF', symbol: 'RWF', label: 'Rwandan Franc (RWF)' },
  { code: 'USD', symbol: '$', label: 'US Dollar (USD)' },
  { code: 'EUR', symbol: '€', label: 'Euro (EUR)' },
  { code: 'GBP', symbol: '£', label: 'British Pound (GBP)' },
  { code: 'KES', symbol: 'KES', label: 'Kenyan Shilling (KES)' },
  { code: 'UGX', symbol: 'UGX', label: 'Ugandan Shilling (UGX)' },
] as const;

export function formatCurrency(amount: number, currencyCode = 'RWF', currencySymbol = 'RWF'): string {
  const safeAmount = Number.isFinite(amount) ? amount : 0;
  const zeroDecimalCurrencies = new Set(['RWF', 'UGX', 'BIF', 'JPY']);
  const fractionDigits = zeroDecimalCurrencies.has(currencyCode.toUpperCase()) ? 0 : 2;

  const formattedNumber = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  }).format(safeAmount);

  if (currencySymbol === '$' || currencySymbol === '€' || currencySymbol === '£') {
    return `${currencySymbol}${formattedNumber}`;
  }
  return `${currencySymbol} ${formattedNumber}`;
}

export const MAX_PRICE_VALUE = 1_000_000_000;
export const MAX_ORDER_INDEX = 1000;

export function clampString(value: string, maxLength: number): string {
  return value.trim().slice(0, maxLength);
}

export function sanitizeHeaderValue(value: string, maxLength = 200): string {
  return value
    .replace(/[\r\n\u0000-\u001F\u007F]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength);
}

export function slugify(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .slice(0, FIELD_LIMITS.slugMax);
}

export function isValidEmail(email: string): boolean {
  const clean = email.trim();
  return (
    clean.length >= FIELD_LIMITS.emailMin &&
    clean.length <= FIELD_LIMITS.emailMax &&
    EMAIL_PATTERN.test(clean)
  );
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const val = bytes / Math.pow(1024, i);
  return `${val.toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}

export function formatTimestamp(value: unknown): string {
  if (!value) return 'Just now';
  if (typeof value === 'object' && value !== null && 'toDate' in value && typeof (value as { toDate: () => Date }).toDate === 'function') {
    return (value as { toDate: () => Date }).toDate().toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  }
  if (typeof value === 'string') {
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed.toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      });
    }
  }
  return '—';
}

export const ALLOWED_IMAGE_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/avif',
  'image/gif',
  'image/x-icon',
  'image/vnd.microsoft.icon',
];

export const ALLOWED_VIDEO_MIME_TYPES = ['video/mp4', 'video/webm', 'video/quicktime'];
export const MAX_IMAGE_BYTES = 15 * 1024 * 1024;
export const MAX_VIDEO_BYTES = 100 * 1024 * 1024;

export function isConfiguredContactValue(value?: string | null): boolean {
  if (!value) return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('[') && trimmed.endsWith(']')) return false;
  if (/^configure\s/i.test(trimmed)) return false;
  return true;
}

export function isConfiguredSocialUrl(url?: string | null): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    const path = parsed.pathname.replace(/\/+$/, '');
    const genericSocialHosts = [
      'youtube.com',
      'instagram.com',
      'facebook.com',
      'tiktok.com',
      'linkedin.com',
      'twitter.com',
      'x.com',
    ];
    const isKnownPlatform = genericSocialHosts.some(
      (domain) => host === domain || host === `www.${domain}`
    );
    if (isKnownPlatform && !path && !parsed.search) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

const UNVERIFIED_SEED_TESTIMONIAL_QUOTES = new Set([
  'Amani Studio handled our two-day conference preparation, sound engineering, and multi-camera recording without a single audio dropout. Their same-day photo delivery kept our press team ahead of schedule.',
  'Walking into Amani Studio means zero technical friction. The room acoustics, three-camera video angles, and clean audio mastering transformed our seasonal podcast production.',
  'Their tethered studio photography workflow let our team approve framing and lighting live on set, cutting our campaign launch timeline in half.',
]);

export function isSampleTestimonial(item: { id?: string; quote?: string }): boolean {
  const quote = (item.quote || '').trim();
  return UNVERIFIED_SEED_TESTIMONIAL_QUOTES.has(quote);
}
