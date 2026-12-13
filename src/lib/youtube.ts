const YOUTUBE_VIDEO_ID_PATTERN = /^[a-zA-Z0-9_-]{11}$/;

const YOUTUBE_HOSTNAMES = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
  'youtu.be',
  'www.youtu.be',
  'youtube-nocookie.com',
  'www.youtube-nocookie.com',
]);

/**
 * Extracts and strictly validates an 11-character YouTube video ID from standard
 * YouTube URLs (watch, youtu.be, shorts, live, embed, youtube-nocookie).
 * Returns null for invalid or non-YouTube URLs.
 */
export function extractYouTubeVideoId(rawUrl?: string | null): string | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return null;
  }

  const host = parsed.hostname.toLowerCase();
  if (!YOUTUBE_HOSTNAMES.has(host)) {
    return null;
  }

  let candidate: string | null = null;
  const segments = parsed.pathname.split('/').filter(Boolean);

  if (host === 'youtu.be' || host === 'www.youtu.be') {
    candidate = segments[0] || null;
  } else {
    const vParam = parsed.searchParams.get('v');
    if (vParam) {
      candidate = vParam;
    } else if (
      segments.length >= 2 &&
      (segments[0] === 'embed' ||
        segments[0] === 'shorts' ||
        segments[0] === 'live' ||
        segments[0] === 'v')
    ) {
      candidate = segments[1];
    }
  }

  if (!candidate) return null;
  const cleanId = candidate.trim();
  return YOUTUBE_VIDEO_ID_PATTERN.test(cleanId) ? cleanId : null;
}

export function isYouTubeUrl(rawUrl?: string | null): boolean {
  return extractYouTubeVideoId(rawUrl) !== null;
}

export function normalizeYouTubeWatchUrl(rawUrl?: string | null): string | null {
  const videoId = extractYouTubeVideoId(rawUrl);
  if (!videoId) return null;
  return `https://www.youtube.com/watch?v=${videoId}`;
}

export function getYouTubeEmbedUrl(
  rawUrl?: string | null,
  options?: { autoplay?: boolean }
): string | null {
  const videoId = extractYouTubeVideoId(rawUrl);
  if (!videoId) return null;
  const params = new URLSearchParams({
    rel: '0',
    modestbranding: '1',
    playsinline: '1',
  });
  if (options?.autoplay) {
    params.set('autoplay', '1');
  }
  return `https://www.youtube-nocookie.com/embed/${videoId}?${params.toString()}`;
}

export function getYouTubeThumbnailUrl(
  rawUrl?: string | null,
  quality: 'hq' | 'mq' | 'sd' | 'maxres' = 'hq'
): string | null {
  const videoId = extractYouTubeVideoId(rawUrl);
  if (!videoId) return null;
  const filename =
    quality === 'maxres'
      ? 'maxresdefault.jpg'
      : quality === 'sd'
        ? 'sddefault.jpg'
        : quality === 'mq'
          ? 'mqdefault.jpg'
          : 'hqdefault.jpg';
  return `https://i.ytimg.com/vi/${videoId}/${filename}`;
}
