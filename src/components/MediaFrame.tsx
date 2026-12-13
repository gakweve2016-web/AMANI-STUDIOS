import React from 'react';
import { Camera } from 'lucide-react';
import { useVerifiedMediaUrl } from '../hooks/useVerifiedMediaUrl';
import { getMediaObjectStyle, normalizeMediaFraming } from '../lib/mediaFraming';
import { getYouTubeEmbedUrl, isYouTubeUrl } from '../lib/youtube';
import type { MediaFraming } from '../types/cms';

interface MediaFrameProps {
  src?: string;
  alt: string;
  mediaType?: 'image' | 'video';
  poster?: string;
  framing?: Partial<MediaFraming> | null;
  className?: string;
  imgClassName?: string;
  lazy?: boolean;
  priority?: boolean;
}

export function MediaFrame({
  src,
  alt,
  mediaType = 'image',
  poster,
  framing,
  className = '',
  imgClassName = 'w-full h-full object-cover',
  lazy = true,
  priority = false,
}: MediaFrameProps) {
  const { resolvedUrl, hasError, isVerifying, markLoaded, markFailed } = useVerifiedMediaUrl(
    src,
    mediaType,
    { deferUntilError: mediaType === 'image' }
  );
  const normalizedFraming = framing ? normalizeMediaFraming(framing) : null;

  const resolvedClassName = normalizedFraming
    ? `${imgClassName.replace(/\bobject-(?:cover|contain|fill|none|scale-down)\b/g, '').trim()} ${
        normalizedFraming.fitMode === 'contain' ? 'object-contain' : 'object-cover'
      }`.trim()
    : imgClassName;

  const mediaStyle = normalizedFraming ? getMediaObjectStyle(normalizedFraming) : undefined;

  if (!resolvedUrl || hasError) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-[#1C1B19] text-[#A8A29E] p-6 text-center ${className}`}
        role="img"
        aria-label={alt}
      >
        <Camera className={`w-7 h-7 mb-2 ${isVerifying ? 'opacity-40 animate-pulse' : 'opacity-60'}`} strokeWidth={1.5} />
        <span className="text-xs font-medium tracking-wide max-w-[180px] truncate">
          {alt || 'Amani Studio Media'}
        </span>
        {hasError && (
          <span className="text-[10px] font-mono text-[#F59E0B] mt-1">
            File missing — re-upload
          </span>
        )}
      </div>
    );
  }

  if (mediaType === 'video') {
    const youtubeEmbed = isYouTubeUrl(resolvedUrl) ? getYouTubeEmbedUrl(resolvedUrl) : null;
    if (youtubeEmbed) {
      return (
        <iframe
          key={youtubeEmbed}
          src={youtubeEmbed}
          title={alt || 'YouTube video'}
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
          referrerPolicy="strict-origin-when-cross-origin"
          allowFullScreen
          className="w-full h-full border-0 bg-black"
        />
      );
    }

    return (
      <video
        key={resolvedUrl}
        src={resolvedUrl}
        poster={poster}
        className={resolvedClassName}
        style={mediaStyle}
        muted
        playsInline
        controls
        preload="metadata"
        onLoadedMetadata={markLoaded}
        onError={markFailed}
      />
    );
  }

  return (
    <img
      src={resolvedUrl}
      alt={alt}
      referrerPolicy="no-referrer"
      loading={priority ? 'eager' : lazy ? 'lazy' : 'eager'}
      decoding={priority ? 'sync' : 'async'}
      onLoad={markLoaded}
      onError={markFailed}
      style={mediaStyle}
      className={resolvedClassName}
    />
  );
}
