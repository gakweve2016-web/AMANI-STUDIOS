import React, { useState } from 'react';
import { ExternalLink, Play } from 'lucide-react';
import { useReducedMotion } from 'motion/react';
import {
  getYouTubeEmbedUrl,
  getYouTubeThumbnailUrl,
  normalizeYouTubeWatchUrl,
} from '../../lib/youtube';

export interface YouTubeEpisodeEntry {
  id: string;
  title: string;
  url: string;
  episodeLabel?: string;
  caption?: string;
}

interface YouTubeEpisodesGridProps {
  episodes: YouTubeEpisodeEntry[];
  variant?: 'dark' | 'surface';
}

export function YouTubeEpisodesGrid({
  episodes,
  variant = 'surface',
}: YouTubeEpisodesGridProps) {
  const prefersReduced = useReducedMotion();
  const [activeId, setActiveId] = useState<string | null>(null);

  if (episodes.length === 0) return null;

  const isDark = variant === 'dark';
  const cardClass = isDark
    ? 'bg-[#1C1C20] border border-white/12 hover:border-[#F59E0B]/50'
    : 'bg-[var(--studio-surface)] border border-[var(--studio-border)] hover:border-[var(--studio-bronze)]';
  const titleClass = isDark ? 'text-white' : 'text-[var(--studio-ink)]';
  const metaClass = isDark ? 'text-[#F59E0B]' : 'text-[var(--studio-bronze)]';
  const bodyClass = isDark ? 'text-[#A8A29E]' : 'text-[var(--studio-ink-muted)]';
  const linkClass = isDark
    ? 'text-[#D6D3D1] hover:text-[#F59E0B]'
    : 'text-[var(--studio-ink-secondary)] hover:text-[var(--studio-bronze)]';

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 items-stretch">
      {episodes.map((ep, index) => {
        const isPlaying = activeId === ep.id;
        const watchUrl = normalizeYouTubeWatchUrl(ep.url) || ep.url;
        const embedUrl = getYouTubeEmbedUrl(watchUrl, { autoplay: !prefersReduced });
        const thumbUrl = getYouTubeThumbnailUrl(watchUrl, 'hq');

        return (
          <article key={ep.id} className={`${cardClass} flex flex-col justify-between transition-colors duration-200`}>
            <div>
              <div className="aspect-video bg-black overflow-hidden relative group">
                {isPlaying && embedUrl ? (
                  <iframe
                    key={embedUrl}
                    src={embedUrl}
                    title={ep.title}
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                    referrerPolicy="strict-origin-when-cross-origin"
                    allowFullScreen
                    className="w-full h-full border-0"
                  />
                ) : (
                  <button
                    type="button"
                    onClick={() => setActiveId(ep.id)}
                    aria-label={`Play ${ep.title} on YouTube player`}
                    className="w-full h-full relative block text-left cursor-pointer"
                  >
                    {thumbUrl ? (
                      <img
                        src={thumbUrl}
                        alt={ep.title}
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-500 ease-out"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center bg-[#141413] text-[#A8A29E] text-xs font-mono">
                        YouTube Video
                      </div>
                    )}
                    <div
                      className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-black/10 group-hover:from-black/75 transition-opacity duration-300"
                      aria-hidden="true"
                    />
                    <span className="absolute inset-0 flex items-center justify-center">
                      <span className="w-14 h-14 flex items-center justify-center bg-[#D97706] group-hover:bg-[#B45309] text-white shadow-lg transition-transform duration-200 group-hover:scale-105">
                        <Play className="w-5 h-5 fill-current ml-0.5" />
                      </span>
                    </span>
                  </button>
                )}
              </div>

              <div className="p-5 space-y-2">
                <p className={`text-[11px] font-mono uppercase tracking-wider ${metaClass} tabular-nums`}>
                  {ep.episodeLabel || `Episode ${String(index + 1).padStart(2, '0')}`}
                  <span aria-hidden="true"> · </span>
                  <span>YouTube</span>
                </p>
                <h3 className={`font-editorial text-lg font-semibold leading-snug ${titleClass}`}>
                  {ep.title}
                </h3>
                {ep.caption && (
                  <p className={`text-xs leading-relaxed line-clamp-2 ${bodyClass}`}>{ep.caption}</p>
                )}
              </div>
            </div>

            <div
              className={`px-5 py-3.5 border-t ${
                isDark ? 'border-white/10' : 'border-[var(--studio-border)]'
              } flex items-center justify-between gap-3 text-xs font-medium`}
            >
              <button
                type="button"
                onClick={() => setActiveId(isPlaying ? null : ep.id)}
                className={`inline-flex items-center gap-1.5 cursor-pointer transition-colors ${metaClass}`}
              >
                <Play className="w-3.5 h-3.5" />
                <span>{isPlaying ? 'Show Thumbnail' : 'Play Episode'}</span>
              </button>
              <a
                href={watchUrl}
                target="_blank"
                rel="noopener noreferrer"
                className={`inline-flex items-center gap-1 transition-colors ${linkClass}`}
              >
                <span>YouTube</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </article>
        );
      })}
    </div>
  );
}
