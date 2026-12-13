import { useCallback, useEffect, useRef, useState } from 'react';
import { isYouTubeUrl, normalizeYouTubeWatchUrl } from '../lib/youtube';

export type MediaVerificationStatus = 'idle' | 'verifying' | 'ready' | 'error';

const RETRY_DELAYS_MS = [0, 350, 900];
const PROBE_TIMEOUT_MS = 15000;
const LOCAL_EXISTS_CACHE_TTL_MS = 4000;

const inFlightExistsChecks = new Map<string, Promise<boolean>>();
const recentExistsCache = new Map<string, { exists: boolean; checkedAt: number }>();

export function isLocalUploadUrl(url?: string): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  return trimmed.startsWith('/uploads/');
}

export function clearLocalUploadCheckCache(url?: string): void {
  if (url) {
    const clean = url.trim().split('#')[0].split('?')[0];
    recentExistsCache.delete(clean);
    return;
  }
  recentExistsCache.clear();
}

export async function checkLocalUploadExists(url: string, bypassCache = false): Promise<boolean> {
  const cleanUrl = url.trim().split('#')[0].split('?')[0];
  if (!cleanUrl.startsWith('/uploads/')) return true;

  if (!bypassCache) {
    const cached = recentExistsCache.get(cleanUrl);
    if (cached && Date.now() - cached.checkedAt < LOCAL_EXISTS_CACHE_TTL_MS) {
      return cached.exists;
    }
  } else {
    recentExistsCache.delete(cleanUrl);
  }

  const existingPromise = inFlightExistsChecks.get(cleanUrl);
  if (existingPromise) {
    return existingPromise;
  }

  const promise = (async () => {
    try {
      if (typeof fetch === 'undefined') return true;
      const res = await fetch(`/api/media-exists?url=${encodeURIComponent(cleanUrl)}`, {
        cache: 'no-store',
      });
      if (!res.ok) return false;
      const data = (await res.json().catch(() => ({ exists: false }))) as { exists?: boolean };
      const exists = Boolean(data.exists);
      recentExistsCache.set(cleanUrl, { exists, checkedAt: Date.now() });
      return exists;
    } catch {
      return false;
    } finally {
      inFlightExistsChecks.delete(cleanUrl);
    }
  })();

  inFlightExistsChecks.set(cleanUrl, promise);
  return promise;
}

export function buildCacheBustedUrl(url: string, attempt: number): string {
  const trimmed = url.trim();
  if (!trimmed || attempt <= 0) return trimmed;
  if (trimmed.startsWith('data:') || trimmed.startsWith('blob:')) return trimmed;

  const [base, hash] = trimmed.split('#');
  const separator = base.includes('?') ? '&' : '?';
  const busted = `${base}${separator}_v=${Date.now()}_${attempt}`;
  return hash !== undefined ? `${busted}#${hash}` : busted;
}

function probeImageOnce(url: string): Promise<void> {
  return new Promise((resolve, reject) => {
    if (typeof Image === 'undefined') {
      resolve();
      return;
    }

    const img = new Image();
    img.referrerPolicy = 'no-referrer';
    let settled = false;

    const timer = window.setTimeout(() => {
      if (!settled) {
        settled = true;
        cleanup();
        reject(new Error(`Timed out verifying image URL: ${url}`));
      }
    }, PROBE_TIMEOUT_MS);

    const cleanup = () => {
      window.clearTimeout(timer);
      img.onload = null;
      img.onerror = null;
    };

    img.onload = () => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve();
    };

    img.onerror = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error(`Failed to resolve image URL: ${url}`));
    };

    img.src = url;
  });
}

function probeVideoOnce(url: string): Promise<void> {
  return new Promise((resolve, reject) => {
    if (typeof document === 'undefined') {
      resolve();
      return;
    }

    const video = document.createElement('video');
    video.preload = 'metadata';
    video.muted = true;
    let settled = false;

    const timer = window.setTimeout(() => {
      if (!settled) {
        settled = true;
        cleanup();
        reject(new Error(`Timed out verifying video URL: ${url}`));
      }
    }, PROBE_TIMEOUT_MS);

    const cleanup = () => {
      window.clearTimeout(timer);
      video.onloadedmetadata = null;
      video.onerror = null;
      video.removeAttribute('src');
      video.load();
    };

    video.onloadedmetadata = () => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve();
    };

    video.onerror = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error(`Failed to resolve video URL: ${url}`));
    };

    video.src = url;
  });
}

function waitMs(ms: number): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

/**
 * Imperatively verifies that an uploaded image or video URL resolves and loads
 * in the browser before committing metadata or updating UI references.
 */
export async function verifyMediaUrl(
  url: string,
  mediaType: 'image' | 'video' = 'image',
  maxAttempts = RETRY_DELAYS_MS.length
): Promise<string> {
  const cleanUrl = url.trim();
  if (!cleanUrl) {
    throw new Error('Uploaded media did not return a valid URL.');
  }
  if (mediaType === 'video' && isYouTubeUrl(cleanUrl)) {
    return normalizeYouTubeWatchUrl(cleanUrl) || cleanUrl;
  }

  if (isLocalUploadUrl(cleanUrl)) {
    const exists = await checkLocalUploadExists(cleanUrl, true);
    if (!exists) {
      throw new Error(`Uploaded file was not found on the server: ${cleanUrl}`);
    }
  }

  let lastError: unknown;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const delay = RETRY_DELAYS_MS[attempt] ?? 900;
    await waitMs(delay);
    const candidate = buildCacheBustedUrl(cleanUrl, attempt);
    try {
      if (mediaType === 'video') {
        await probeVideoOnce(candidate);
      } else {
        await probeImageOnce(candidate);
      }
      return cleanUrl;
    } catch (err) {
      lastError = err;
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error(`Media URL failed to resolve after upload: ${cleanUrl}`);
}

export interface VerifiedMediaUrlResult {
  resolvedUrl: string | undefined;
  status: MediaVerificationStatus;
  isVerifying: boolean;
  isReady: boolean;
  hasError: boolean;
  markLoaded: () => void;
  markFailed: () => void;
  retry: () => void;
}

export interface UseVerifiedMediaUrlOptions {
  deferUntilError?: boolean;
}

/**
 * React hook that verifies image/video URL resolution whenever `url` changes,
 * checks local upload existence via /api/media-exists before mounting <img>/<video>
 * so missing files never spam HTTP 404 console errors, and performs bounded retries
 * when remote URLs are still propagating. When deferUntilError is true for non-local
 * URLs, it lets native <img> loading="lazy" and onError drive verification without a
 * duplicate JavaScript pre-fetch.
 */
export function useVerifiedMediaUrl(
  url?: string,
  mediaType: 'image' | 'video' = 'image',
  options?: UseVerifiedMediaUrlOptions
): VerifiedMediaUrlResult {
  const normalizedUrl = url?.trim() || undefined;
  const isExternalYouTube = Boolean(normalizedUrl && mediaType === 'video' && isYouTubeUrl(normalizedUrl));
  const localUpload = isLocalUploadUrl(normalizedUrl);
  const deferProbe = isExternalYouTube || (Boolean(options?.deferUntilError) && !localUpload);
  const [probeState, setProbeState] = useState<{
    targetUrl: string | undefined;
    mediaType: 'image' | 'video';
    attempt: number;
  }>({
    targetUrl: normalizedUrl,
    mediaType,
    attempt: 0,
  });

  const activeAttempt =
    probeState.targetUrl === normalizedUrl && probeState.mediaType === mediaType
      ? probeState.attempt
      : 0;

  const candidateUrl = normalizedUrl
    ? buildCacheBustedUrl(normalizedUrl, activeAttempt)
    : undefined;

  const [status, setStatus] = useState<MediaVerificationStatus>(
    normalizedUrl ? (deferProbe ? 'ready' : 'verifying') : 'idle'
  );
  const retryTimerRef = useRef<number | null>(null);
  const activeUrlRef = useRef<string | undefined>(normalizedUrl);
  const readyForUrlRef = useRef<string | undefined>(undefined);

  const clearScheduledRetry = () => {
    if (retryTimerRef.current !== null) {
      window.clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
  };

  useEffect(() => {
    activeUrlRef.current = normalizedUrl;
    readyForUrlRef.current = undefined;
    clearScheduledRetry();
    setProbeState({
      targetUrl: normalizedUrl,
      mediaType,
      attempt: 0,
    });
    setStatus(normalizedUrl ? (deferProbe ? 'ready' : 'verifying') : 'idle');

    return () => {
      clearScheduledRetry();
    };
  }, [normalizedUrl, mediaType, deferProbe]);

  useEffect(() => {
    if (!normalizedUrl || !candidateUrl) return;
    if (deferProbe && activeAttempt === 0) {
      setStatus('ready');
      return;
    }
    if (readyForUrlRef.current === candidateUrl) {
      setStatus('ready');
      return;
    }

    let cancelled = false;
    setStatus('verifying');

    const scheduleNextAttempt = () => {
      if (cancelled || retryTimerRef.current !== null) return;
      if (readyForUrlRef.current === candidateUrl) {
        setStatus('ready');
        return;
      }
      if (activeAttempt + 1 < RETRY_DELAYS_MS.length) {
        const delay = RETRY_DELAYS_MS[activeAttempt + 1] ?? 600;
        retryTimerRef.current = window.setTimeout(() => {
          retryTimerRef.current = null;
          if (!cancelled && readyForUrlRef.current !== candidateUrl) {
            setProbeState((prev) =>
              prev.targetUrl === normalizedUrl && prev.mediaType === mediaType
                ? { ...prev, attempt: prev.attempt + 1 }
                : prev
            );
          }
        }, delay);
      } else {
        setStatus('error');
      }
    };

    const runCheck = async () => {
      try {
        if (localUpload) {
          const exists = await checkLocalUploadExists(normalizedUrl, activeAttempt > 0);
          if (cancelled) return;
          if (!exists) {
            setStatus('error');
            return;
          }
        }

        if (mediaType === 'video') {
          await probeVideoOnce(candidateUrl);
        } else {
          await probeImageOnce(candidateUrl);
        }
        if (!cancelled) {
          readyForUrlRef.current = candidateUrl;
          clearScheduledRetry();
          setStatus('ready');
        }
      } catch {
        scheduleNextAttempt();
      }
    };

    void runCheck();

    return () => {
      cancelled = true;
      clearScheduledRetry();
    };
  }, [normalizedUrl, mediaType, activeAttempt, candidateUrl, localUpload, deferProbe]);

  const markLoaded = useCallback(() => {
    if (activeUrlRef.current === normalizedUrl && normalizedUrl) {
      readyForUrlRef.current = candidateUrl;
      clearScheduledRetry();
      setStatus('ready');
    }
  }, [normalizedUrl, candidateUrl]);

  const markFailed = useCallback(() => {
    if (activeUrlRef.current !== normalizedUrl || !normalizedUrl) return;
    if (readyForUrlRef.current === candidateUrl) return;
    if (retryTimerRef.current !== null) return;

    if (activeAttempt + 1 < RETRY_DELAYS_MS.length) {
      const delay = RETRY_DELAYS_MS[activeAttempt + 1] ?? 350;
      retryTimerRef.current = window.setTimeout(() => {
        retryTimerRef.current = null;
        if (activeUrlRef.current === normalizedUrl) {
          setProbeState((prev) =>
            prev.targetUrl === normalizedUrl && prev.mediaType === mediaType
              ? { ...prev, attempt: prev.attempt + 1 }
              : prev
          );
        }
      }, delay);
    } else {
      setStatus('error');
    }
  }, [normalizedUrl, mediaType, activeAttempt, candidateUrl]);

  const retry = useCallback(() => {
    if (!normalizedUrl) return;
    clearScheduledRetry();
    if (localUpload) {
      clearLocalUploadCheckCache(normalizedUrl);
    }
    setStatus('verifying');
    setProbeState({
      targetUrl: normalizedUrl,
      mediaType,
      attempt: activeAttempt + 1,
    });
  }, [normalizedUrl, mediaType, activeAttempt, localUpload]);

  // For /uploads/... files, withhold resolvedUrl until verified ready so <img>/<video>
  // never fires a speculative 404 request in the browser console.
  const resolvedUrl =
    !normalizedUrl || status === 'error' || (localUpload && status !== 'ready')
      ? undefined
      : candidateUrl;

  return {
    resolvedUrl,
    status: normalizedUrl ? status : 'idle',
    isVerifying: Boolean(normalizedUrl) && status === 'verifying',
    isReady: Boolean(normalizedUrl) && status === 'ready',
    hasError: Boolean(normalizedUrl) && status === 'error',
    markLoaded,
    markFailed,
    retry,
  };
}
