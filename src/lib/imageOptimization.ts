export type ImageVariant = 'hero' | 'card' | 'thumb' | 'logo' | 'full';

export interface OptimizedImageSources {
  webpSrc?: string;
  webpSrcSet?: string;
  fallbackSrc: string;
  isBundledStatic: boolean;
}

const BUNDLED_STATIC_JPG_RE = /^(\/src\/assets\/images\/[^?#]+?)\.jpg(\?[^#]*)?(#.*)?$/i;

/**
 * Checks whether a URL points to a bundled static studio JPEG under /src/assets/images/
 * for which pre-optimized .webp and -w640.webp variants exist on disk.
 */
export function isBundledStaticImage(src?: string | null): boolean {
  if (!src || typeof src !== 'string') return false;
  return BUNDLED_STATIC_JPG_RE.test(src.trim());
}

/**
 * Resolves optimized WebP and responsive srcSet candidates for bundled static studio images,
 * while preserving the original fallback URL for universal browser compatibility and Hostinger uploads.
 */
export function getOptimizedImageSources(
  src?: string,
  variant: ImageVariant = 'card'
): OptimizedImageSources {
  const clean = (src || '').trim();
  if (!clean) {
    return { fallbackSrc: '', isBundledStatic: false };
  }

  const match = BUNDLED_STATIC_JPG_RE.exec(clean);
  if (!match) {
    return {
      fallbackSrc: clean,
      isBundledStatic: false,
    };
  }

  const [, basePath, query = '', hash = ''] = match;
  const suffix = `${query}${hash}`;
  const webpFull = `${basePath}.webp${suffix}`;
  const webpThumb = `${basePath}-w640.webp${suffix}`;

  if (variant === 'thumb' || variant === 'logo') {
    return {
      webpSrc: webpThumb,
      webpSrcSet: `${webpThumb} 640w`,
      fallbackSrc: clean,
      isBundledStatic: true,
    };
  }

  return {
    webpSrc: webpFull,
    webpSrcSet: `${webpThumb} 640w, ${webpFull} 1600w`,
    fallbackSrc: clean,
    isBundledStatic: true,
  };
}

/**
 * Resolves the primary preload URL for an image (preferring WebP for bundled static assets,
 * and preserving live Hostinger /uploads/... URLs verbatim).
 */
export function getPreferredPreloadUrl(src?: string, variant: ImageVariant = 'hero'): string {
  const sources = getOptimizedImageSources(src, variant);
  return sources.webpSrc || sources.fallbackSrc;
}

/**
 * Returns the best preview/thumbnail URL for gallery cards and small previews without
 * inventing unverified paths for external/Hostinger URLs.
 */
export function resolveGridThumbnailUrl(
  imageUrl?: string,
  explicitThumbnailUrl?: string
): string {
  const explicit = (explicitThumbnailUrl || '').trim();
  if (explicit) return explicit;
  const clean = (imageUrl || '').trim();
  if (!clean) return '';
  const sources = getOptimizedImageSources(clean, 'thumb');
  return sources.webpSrc || clean;
}
