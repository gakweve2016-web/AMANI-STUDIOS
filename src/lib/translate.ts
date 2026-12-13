export interface LanguageOption {
  code: string;
  shortLabel: string;
  label: string;
  nativeLabel: string;
  rtl?: boolean;
}

export const DEFAULT_PAGE_LANGUAGE = 'en';
export const LANGUAGE_STORAGE_KEY = 'amani_studio_language';

export const SUPPORTED_LANGUAGES: readonly LanguageOption[] = [
  { code: 'en', shortLabel: 'EN', label: 'English', nativeLabel: 'English' },
  { code: 'rw', shortLabel: 'RW', label: 'Kinyarwanda', nativeLabel: 'Ikinyarwanda' },
  { code: 'fr', shortLabel: 'FR', label: 'French', nativeLabel: 'Français' },
  { code: 'sw', shortLabel: 'SW', label: 'Swahili', nativeLabel: 'Kiswahili' },
  { code: 'es', shortLabel: 'ES', label: 'Spanish', nativeLabel: 'Español' },
  { code: 'de', shortLabel: 'DE', label: 'German', nativeLabel: 'Deutsch' },
  { code: 'pt', shortLabel: 'PT', label: 'Portuguese', nativeLabel: 'Português' },
  { code: 'ar', shortLabel: 'AR', label: 'Arabic', nativeLabel: 'العربية', rtl: true },
  { code: 'zh-CN', shortLabel: 'ZH', label: 'Chinese', nativeLabel: '中文 (简体)' },
] as const;

export const GOOGLE_TRANSLATE_INCLUDED_LANGUAGES = SUPPORTED_LANGUAGES.map((l) => l.code).join(',');

const SUPPORTED_LANGUAGE_MAP = new Map<string, LanguageOption>(
  SUPPORTED_LANGUAGES.map((item) => [item.code.toLowerCase(), item])
);

export function isSupportedLanguageCode(code: string | null | undefined): boolean {
  if (!code || typeof code !== 'string') return false;
  return SUPPORTED_LANGUAGE_MAP.has(code.trim().toLowerCase());
}

export function getLanguageOption(code: string | null | undefined): LanguageOption {
  if (code && typeof code === 'string') {
    const match = SUPPORTED_LANGUAGE_MAP.get(code.trim().toLowerCase());
    if (match) return match;
  }
  return SUPPORTED_LANGUAGES[0];
}

export function parseGoogTransCookie(cookieHeaderOrString: string | null | undefined): string {
  if (!cookieHeaderOrString || typeof cookieHeaderOrString !== 'string') {
    return DEFAULT_PAGE_LANGUAGE;
  }

  const pairs = cookieHeaderOrString.split(';');
  for (const pair of pairs) {
    const eqIndex = pair.indexOf('=');
    if (eqIndex === -1) continue;
    const key = pair.slice(0, eqIndex).trim();
    if (key !== 'googtrans') continue;

    let rawValue = pair.slice(eqIndex + 1).trim();
    try {
      rawValue = decodeURIComponent(rawValue);
    } catch {
      // Keep rawValue if percent-decoding fails
    }

    const segments = rawValue.split('/').filter(Boolean);
    const target = segments[segments.length - 1];
    if (target) {
      const match = SUPPORTED_LANGUAGE_MAP.get(target.trim().toLowerCase());
      if (match) {
        return match.code;
      }
    }
  }

  return DEFAULT_PAGE_LANGUAGE;
}

export function buildGoogTransCookieValue(targetLang: string): string {
  const option = getLanguageOption(targetLang);
  return option.code === DEFAULT_PAGE_LANGUAGE
    ? `/${DEFAULT_PAGE_LANGUAGE}/${DEFAULT_PAGE_LANGUAGE}`
    : `/${DEFAULT_PAGE_LANGUAGE}/${option.code}`;
}

export function readSavedLanguage(): string {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return DEFAULT_PAGE_LANGUAGE;
  }

  const fromCookie = parseGoogTransCookie(document.cookie);
  if (fromCookie !== DEFAULT_PAGE_LANGUAGE) {
    return fromCookie;
  }

  try {
    const stored = window.localStorage.getItem(LANGUAGE_STORAGE_KEY);
    if (stored && isSupportedLanguageCode(stored)) {
      return getLanguageOption(stored).code;
    }
  } catch {
    // Ignore storage errors
  }

  return DEFAULT_PAGE_LANGUAGE;
}

export function syncGoogTransCookies(targetLang: string): string {
  const option = getLanguageOption(targetLang);
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return option.code;
  }

  try {
    window.localStorage.setItem(LANGUAGE_STORAGE_KEY, option.code);
  } catch {
    // Ignore storage errors
  }

  const hostname = window.location.hostname;
  const isLocal = hostname === 'localhost' || hostname === '127.0.0.1' || /^\d+\.\d+\.\d+\.\d+$/.test(hostname);

  if (option.code === DEFAULT_PAGE_LANGUAGE) {
    const expired = 'Thu, 01 Jan 1970 00:00:00 GMT';
    document.cookie = `googtrans=; expires=${expired}; path=/`;
    if (!isLocal && hostname.includes('.')) {
      document.cookie = `googtrans=; expires=${expired}; path=/; domain=${hostname}`;
      document.cookie = `googtrans=; expires=${expired}; path=/; domain=.${hostname}`;
    }
    return option.code;
  }

  const value = buildGoogTransCookieValue(option.code);
  document.cookie = `googtrans=${value}; path=/; SameSite=Lax`;
  if (!isLocal && hostname.includes('.')) {
    document.cookie = `googtrans=${value}; path=/; domain=${hostname}; SameSite=Lax`;
    document.cookie = `googtrans=${value}; path=/; domain=.${hostname}; SameSite=Lax`;
  }

  return option.code;
}

let domPatchInstalled = false;

/**
 * Prevents React 19 DOM reconciliation `NotFoundError` crashes when Google Translate
 * wraps live text nodes inside `<font>` tags during route switches or conditional UI updates.
 */
export function installGoogleTranslateDomSafetyPatch(): void {
  if (domPatchInstalled || typeof Node === 'undefined') {
    return;
  }
  domPatchInstalled = true;

  const originalRemoveChild = Node.prototype.removeChild;
  Node.prototype.removeChild = function <T extends Node>(this: Node, child: T): T {
    if (child && child.parentNode !== this) {
      return child;
    }
    return originalRemoveChild.call(this, child) as T;
  };

  const originalInsertBefore = Node.prototype.insertBefore;
  Node.prototype.insertBefore = function <T extends Node>(
    this: Node,
    newNode: T,
    referenceNode: Node | null
  ): T {
    if (referenceNode && referenceNode.parentNode !== this) {
      return newNode;
    }
    return originalInsertBefore.call(this, newNode, referenceNode) as T;
  };
}
