import { useEffect } from 'react';
import { useVerifiedMediaUrl } from '../hooks/useVerifiedMediaUrl';

interface SeoHeadSyncProps {
  title: string;
  description: string;
  ogImage?: string;
  keywords?: string;
  faviconUrl?: string;
  noindex?: boolean;
}

function upsertMeta(attrName: 'name' | 'property', key: string, content: string) {
  if (!content) return;
  let el = document.querySelector(`meta[${attrName}="${key}"]`) as HTMLMetaElement | null;
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attrName, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

export function SeoHeadSync({
  title,
  description,
  ogImage,
  keywords,
  faviconUrl,
  noindex,
}: SeoHeadSyncProps) {
  const { resolvedUrl: verifiedFaviconUrl, hasError: faviconError } = useVerifiedMediaUrl(
    faviconUrl,
    'image',
    { deferUntilError: true }
  );

  useEffect(() => {
    if (title) {
      document.title = title;
      upsertMeta('property', 'og:title', title);
      upsertMeta('name', 'twitter:title', title);
    }
    if (description) {
      upsertMeta('name', 'description', description);
      upsertMeta('property', 'og:description', description);
      upsertMeta('name', 'twitter:description', description);
    }
    if (keywords) {
      upsertMeta('name', 'keywords', keywords);
    }
    if (ogImage) {
      const resolved = ogImage.startsWith('http') ? ogImage : `${window.location.origin}${ogImage}`;
      upsertMeta('property', 'og:image', resolved);
      upsertMeta('name', 'twitter:image', resolved);
    }

    upsertMeta('name', 'robots', noindex ? 'noindex, nofollow' : 'index, follow');

    const canonicalUrl = `${window.location.origin}${window.location.pathname}`;
    upsertMeta('property', 'og:url', canonicalUrl);
    let canonicalLink = document.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
    if (!canonicalLink) {
      canonicalLink = document.createElement('link');
      canonicalLink.setAttribute('rel', 'canonical');
      document.head.appendChild(canonicalLink);
    }
    canonicalLink.setAttribute('href', canonicalUrl);

    if (verifiedFaviconUrl && !faviconError) {
      let iconLink = document.querySelector('link[rel="icon"]') as HTMLLinkElement | null;
      if (!iconLink) {
        iconLink = document.createElement('link');
        iconLink.setAttribute('rel', 'icon');
        iconLink.setAttribute('data-cms-managed', 'true');
        document.head.appendChild(iconLink);
      }
      iconLink.setAttribute('href', verifiedFaviconUrl);
    } else if (!faviconUrl) {
      const iconLink = document.querySelector('link[rel="icon"][data-cms-managed="true"]') as HTMLLinkElement | null;
      if (iconLink) iconLink.remove();
    }
  }, [title, description, ogImage, keywords, faviconUrl, verifiedFaviconUrl, faviconError, noindex]);

  return null;
}
