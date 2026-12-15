import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, ChevronLeft, ChevronRight, Film, Maximize2, Play, X } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useCms } from '../../context/CmsContext';
import { useVerifiedMediaUrl } from '../../hooks/useVerifiedMediaUrl';
import { getOptimizedImageSources, resolveGridThumbnailUrl } from '../../lib/imageOptimization';
import { getAspectClassForOrientation } from '../../lib/mediaFraming';
import { extractYouTubeVideoId, getYouTubeEmbedUrl, getYouTubeThumbnailUrl, isYouTubeUrl } from '../../lib/youtube';
import type { GalleryItem } from '../../types/cms';
import { MediaFrame } from '../MediaFrame';
import { Reveal, ScrollColorSection, STUDIO_EASE, VIEWPORT_ONCE } from '../MotionPrimitives';

export function GallerySection() {
  const { gallery, services, mediaAssets, setPreselectedService } = useCms();
  const prefersReduced = useReducedMotion();
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [lightboxDirection, setLightboxDirection] = useState<1 | -1>(1);
  const lastTriggerRef = useRef<HTMLButtonElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const prevLightboxOpenRef = useRef(false);

  const visibleGallery = useMemo<GalleryItem[]>(() => {
    const baseItems = gallery.filter((g) => g.published !== false);
    const seenVideoIds = new Set<string>();
    for (const item of baseItems) {
      if (item.mediaType === 'video' && isYouTubeUrl(item.imageUrl)) {
        const vid = extractYouTubeVideoId(item.imageUrl);
        if (vid) seenVideoIds.add(vid);
      }
    }

    const podcastService =
      services.find((s) => s.id === 'svc_podcast') ||
      services.find((s) => s.slug.includes('podcast')) ||
      services.find((s) => s.title.toLowerCase().includes('podcast')) ||
      null;

    const podcastExtras: GalleryItem[] = (podcastService?.youtubeVideos || [])
      .filter((v) => v.published !== false)
      .flatMap((v, idx): GalleryItem[] => {
        const vid = extractYouTubeVideoId(v.url);
        if (!vid || seenVideoIds.has(vid)) return [];
        seenVideoIds.add(vid);
        return [
          {
            id: `gal_pod_${v.id}`,
            title: v.title,
            category: 'Podcasts',
            caption: v.description || v.episodeLabel || 'Studio Podcast Episode',
            mediaType: 'video',
            mediaId: '',
            imageUrl: v.url,
            altText: v.title,
            featured: false,
            published: true,
            order: baseItems.length + idx + 1,
          },
        ];
      });

    return [...baseItems, ...podcastExtras];
  }, [gallery, services]);

  const categories = useMemo(() => {
    const cats = Array.from(new Set(visibleGallery.map((g) => g.category).filter(Boolean)));
    return ['All', ...cats];
  }, [visibleGallery]);

  const filteredItems = useMemo(() => {
    if (selectedCategory === 'All') return visibleGallery;
    return visibleGallery.filter((g) => g.category === selectedCategory);
  }, [visibleGallery, selectedCategory]);

  useEffect(() => {
    const isOpen = lightboxIndex !== null;
    if (isOpen && !prevLightboxOpenRef.current) {
      window.setTimeout(() => closeBtnRef.current?.focus(), 40);
    } else if (!isOpen && prevLightboxOpenRef.current) {
      lastTriggerRef.current?.focus();
    }
    prevLightboxOpenRef.current = isOpen;

    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxIndex(null);
      if (e.key === 'ArrowRight') {
        setLightboxDirection(1);
        setLightboxIndex((prev) =>
          prev === null ? null : (prev + 1) % Math.max(filteredItems.length, 1)
        );
      }
      if (e.key === 'ArrowLeft') {
        setLightboxDirection(-1);
        setLightboxIndex((prev) =>
          prev === null
            ? null
            : (prev - 1 + Math.max(filteredItems.length, 1)) % Math.max(filteredItems.length, 1)
        );
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxIndex, filteredItems.length]);

  const activeItem = lightboxIndex !== null ? filteredItems[lightboxIndex] : null;
  const {
    resolvedUrl: verifiedLightboxUrl,
    hasError: lightboxError,
    markLoaded: markLightboxLoaded,
    markFailed: markLightboxFailed,
    retry: retryLightbox,
  } = useVerifiedMediaUrl(activeItem?.imageUrl, activeItem?.mediaType || 'image', {
    deferUntilError: true,
  });
  const lightboxOptimized = getOptimizedImageSources(verifiedLightboxUrl, 'full');

  const stepLightbox = (dir: 1 | -1) => {
    if (lightboxIndex === null || filteredItems.length === 0) return;
    setLightboxDirection(dir);
    setLightboxIndex((lightboxIndex + dir + filteredItems.length) % filteredItems.length);
  };

  const handleInquireSimilar = (itemTitle: string, category: string) => {
    setPreselectedService(`${category}: ${itemTitle}`);
    setLightboxIndex(null);
    setTimeout(() => {
      document.getElementById('booking')?.scrollIntoView({ behavior: 'smooth' });
    }, 80);
  };

  return (
    <ScrollColorSection
      id="gallery"
      fromBg="#0E0E10"
      toBg="#0E0E10"
      darkFromBg="#0E0E10"
      darkToBg="#0E0E10"
      className="py-20 lg:py-28 text-[#F5F4F0]"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <Reveal className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-12">
          <div className="max-w-2xl space-y-3">
            <p className="text-xs font-mono uppercase tracking-[0.18em] text-[#F59E0B]">
              Selected Portfolio &amp; Reels
            </p>
            <h2 className="font-editorial text-3xl sm:text-4xl font-semibold text-white">
              Studio &amp; On-Location Production Work
            </h2>
            <p className="text-sm text-[#A8A29E] max-w-xl leading-relaxed">
              Browse photography series, cinema frames, conference staging, and studio podcast builds
              produced with Amani Studio crew and equipment.
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Filter portfolio by discipline"
            className="flex flex-wrap items-center gap-1.5 bg-[#18181B] p-1 border border-white/10 self-start lg:self-end"
          >
            {categories.map((cat) => {
              const active = selectedCategory === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    setSelectedCategory(cat);
                    setLightboxIndex(null);
                  }}
                  className={`relative px-3.5 py-2 text-xs font-medium transition-colors duration-200 whitespace-nowrap shrink-0 cursor-pointer ${
                    active ? 'text-white' : 'text-[#A8A29E] hover:text-white'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="galleryActiveFilter"
                      transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                      className="absolute inset-0 bg-[#D97706]"
                    />
                  )}
                  <span className="relative z-10">{cat}</span>
                </button>
              );
            })}
          </div>
        </Reveal>

        {filteredItems.length === 0 ? (
          <div className="border border-white/10 bg-[#18181B] p-12 text-center text-sm text-[#A8A29E]">
            No portfolio items found in this category yet.
          </div>
        ) : (
          <motion.div
            key={selectedCategory}
            initial={prefersReduced ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.3, ease: STUDIO_EASE }}
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 items-start"
          >
            {filteredItems.map((item, idx) => {
              const explicitOrientation = item.framing?.orientation;
              const isLeadFeature =
                item.featured && idx === 0 && filteredItems.length >= 4 && explicitOrientation !== 'portrait';
              const tileFrameClass = isLeadFeature
                ? `sm:col-span-2 ${
                    explicitOrientation === 'square'
                      ? 'aspect-square'
                      : 'aspect-[16/10] sm:aspect-[16/9]'
                  }`
                : getAspectClassForOrientation(explicitOrientation, 'aspect-[4/3]');

              const linkedAsset =
                mediaAssets.find(
                  (m) => (item.mediaId && m.id === item.mediaId) || m.url === item.imageUrl
                ) || null;
              const isYoutubeVideo = item.mediaType === 'video' && isYouTubeUrl(item.imageUrl);
              const videoPosterUrl =
                item.thumbnailUrl ||
                linkedAsset?.thumbnailUrl ||
                (isYoutubeVideo ? getYouTubeThumbnailUrl(item.imageUrl) || undefined : undefined);

              return (
                <motion.button
                  key={item.id}
                  type="button"
                  onClick={(e) => {
                    lastTriggerRef.current = e.currentTarget;
                    setLightboxDirection(1);
                    setLightboxIndex(idx);
                  }}
                  initial={prefersReduced ? false : { opacity: 0, y: 14 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={VIEWPORT_ONCE}
                  transition={{
                    duration: 0.48,
                    delay: Math.min(idx * 0.05, 0.25),
                    ease: STUDIO_EASE,
                  }}
                  aria-label={`Inspect ${item.title} (${item.category})`}
                  className={`group relative overflow-hidden border border-white/10 hover:border-[#F59E0B]/50 bg-[#18181B] text-left cursor-pointer transition-colors duration-300 ${tileFrameClass}`}
                >
                  {item.mediaType === 'video' ? (
                    videoPosterUrl ? (
                      <MediaFrame
                        src={videoPosterUrl}
                        alt={item.altText || item.title}
                        mediaType="image"
                        framing={item.framing}
                        lazy
                        imageVariant="thumb"
                        sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
                        width={640}
                        height={480}
                        className="w-full h-full"
                        imgClassName="w-full h-full object-cover group-hover:scale-[1.04] transition-transform duration-500 ease-out"
                      />
                    ) : (
                      <div className="w-full h-full flex flex-col items-center justify-center bg-[#141417] text-[#A8A29E] gap-2">
                        <Film className="w-9 h-9 text-[#F59E0B]/80" strokeWidth={1.5} />
                        <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#D6D3D1]">
                          Studio Video Reel
                        </span>
                      </div>
                    )
                  ) : (
                    <MediaFrame
                      src={resolveGridThumbnailUrl(item.imageUrl, item.thumbnailUrl)}
                      alt={item.altText || item.title}
                      mediaType="image"
                      framing={item.framing}
                      lazy
                      imageVariant="thumb"
                      sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
                      width={640}
                      height={480}
                      className="w-full h-full"
                      imgClassName="w-full h-full object-cover group-hover:scale-[1.04] transition-transform duration-500 ease-out"
                    />
                  )}

                  <div
                    className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/30 to-transparent opacity-85 group-hover:opacity-95 transition-opacity duration-300"
                    aria-hidden="true"
                  />

                  <div className="absolute top-3.5 right-3.5 w-9 h-9 flex items-center justify-center bg-black/70 text-white border border-white/25 opacity-90 sm:opacity-0 sm:scale-95 group-hover:opacity-100 group-hover:scale-100 transition-all duration-250 ease-out">
                    {item.mediaType === 'video' ? (
                      <Play className="w-4 h-4" />
                    ) : (
                      <Maximize2 className="w-4 h-4" />
                    )}
                  </div>

                  <div className="absolute inset-x-0 bottom-0 p-5 sm:p-6 space-y-1.5 transition-transform duration-300 ease-out group-hover:-translate-y-0.5">
                    <div className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-wider text-[#F59E0B]">
                      <span>{item.category}</span>
                      {item.mediaType === 'video' && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{isYoutubeVideo ? 'YouTube Video' : 'Video Reel'}</span>
                        </>
                      )}
                    </div>
                    <h3 className="font-editorial text-lg sm:text-xl font-medium text-white tracking-tight">
                      {item.title}
                    </h3>
                    {item.caption && (
                      <p className="text-xs text-[#D6D3D1] line-clamp-2 max-w-lg">{item.caption}</p>
                    )}
                  </div>
                </motion.button>
              );
            })}
          </motion.div>
        )}
      </div>

      {/* Fullscreen Accessible Lightbox */}
      <AnimatePresence>
        {activeItem && lightboxIndex !== null && (
          <motion.div
            key="gallery-lightbox"
            role="dialog"
            aria-modal="true"
            aria-label={activeItem.title}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.24, ease: STUDIO_EASE }}
            className="fixed inset-0 z-50 bg-black/95 flex flex-col justify-between p-4 sm:p-8"
          >
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-2 text-xs font-mono text-[#A8A29E] tabular-nums">
                <span className="text-[#F59E0B]">
                  {String(lightboxIndex + 1).padStart(2, '0')} /{' '}
                  {String(filteredItems.length).padStart(2, '0')}
                </span>
                <span aria-hidden="true">·</span>
                <span>{activeItem.category}</span>
              </div>
              <button
                ref={closeBtnRef}
                type="button"
                onClick={() => setLightboxIndex(null)}
                aria-label="Close lightbox"
                className="btn-studio w-11 h-11 flex items-center justify-center border border-white/25 text-white hover:bg-white/10 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="relative flex-1 flex items-center justify-center my-4 min-h-0">
              {filteredItems.length > 1 && (
                <button
                  type="button"
                  onClick={() => stepLightbox(-1)}
                  aria-label="Previous gallery item"
                  className="btn-studio group hidden sm:flex w-11 h-11 items-center justify-center border border-white/25 text-white hover:bg-white/10 mr-4 shrink-0 cursor-pointer"
                >
                  <ChevronLeft className="w-5 h-5 btn-icon-left" />
                </button>
              )}

              <motion.div
                initial={prefersReduced ? false : { scale: 0.97, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={prefersReduced ? undefined : { scale: 0.97, opacity: 0 }}
                transition={{ duration: 0.25, ease: STUDIO_EASE }}
                className="max-w-5xl w-full max-h-[70vh] flex items-center justify-center overflow-hidden"
              >
                <AnimatePresence mode="wait" custom={lightboxDirection}>
                  <motion.div
                    key={activeItem.id}
                    custom={lightboxDirection}
                    initial={
                      prefersReduced
                        ? false
                        : { opacity: 0, x: lightboxDirection * 24 }
                    }
                    animate={{ opacity: 1, x: 0 }}
                    exit={
                      prefersReduced
                        ? undefined
                        : { opacity: 0, x: lightboxDirection * -24 }
                    }
                    transition={{ duration: 0.24, ease: STUDIO_EASE }}
                    className="flex items-center justify-center max-h-[70vh] w-full"
                  >
                    {!verifiedLightboxUrl || lightboxError ? (
                      <div className="p-10 border border-white/15 bg-[#18181B] text-center space-y-3 text-[#D6D3D1]">
                        <p className="text-sm">Media asset failed to load.</p>
                        <button
                          type="button"
                          onClick={retryLightbox}
                          className="px-4 py-2 bg-[#D97706] text-white text-xs font-semibold cursor-pointer"
                        >
                          Retry
                        </button>
                      </div>
                    ) : activeItem.mediaType === 'video' ? (
                      isYouTubeUrl(activeItem.imageUrl) ? (
                        <div className="w-full max-w-4xl aspect-video border border-white/15 bg-black">
                          <iframe
                            key={activeItem.id}
                            src={
                              getYouTubeEmbedUrl(activeItem.imageUrl, {
                                autoplay: !prefersReduced,
                              }) || undefined
                            }
                            title={activeItem.title}
                            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                            referrerPolicy="strict-origin-when-cross-origin"
                            allowFullScreen
                            className="w-full h-full border-0"
                          />
                        </div>
                      ) : (
                        <video
                          key={verifiedLightboxUrl}
                          src={verifiedLightboxUrl}
                          poster={activeItem.thumbnailUrl}
                          controls
                          autoPlay={!prefersReduced}
                          onLoadedMetadata={markLightboxLoaded}
                          onError={markLightboxFailed}
                          className="max-h-[70vh] max-w-full border border-white/15"
                        />
                      )
                    ) : lightboxOptimized.isBundledStatic && lightboxOptimized.webpSrcSet ? (
                      <picture className="contents">
                        <source
                          type="image/webp"
                          srcSet={lightboxOptimized.webpSrcSet}
                          sizes="90vw"
                        />
                        <img
                          src={lightboxOptimized.fallbackSrc}
                          alt={activeItem.altText || activeItem.title}
                          decoding="async"
                          referrerPolicy="no-referrer"
                          onLoad={markLightboxLoaded}
                          onError={markLightboxFailed}
                          className="max-h-[70vh] max-w-full object-contain border border-white/15"
                        />
                      </picture>
                    ) : (
                      <img
                        src={verifiedLightboxUrl}
                        alt={activeItem.altText || activeItem.title}
                        decoding="async"
                        referrerPolicy="no-referrer"
                        onLoad={markLightboxLoaded}
                        onError={markLightboxFailed}
                        className="max-h-[70vh] max-w-full object-contain border border-white/15"
                      />
                    )}
                  </motion.div>
                </AnimatePresence>
              </motion.div>

              {filteredItems.length > 1 && (
                <button
                  type="button"
                  onClick={() => stepLightbox(1)}
                  aria-label="Next gallery item"
                  className="btn-studio group hidden sm:flex w-11 h-11 items-center justify-center border border-white/25 text-white hover:bg-white/10 ml-4 shrink-0 cursor-pointer"
                >
                  <ChevronRight className="w-5 h-5 btn-icon-right" />
                </button>
              )}
            </div>

            <div className="max-w-4xl w-full mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-t border-white/15 pt-4">
              <div className="space-y-1 min-w-0">
                <h3 className="font-editorial text-lg sm:text-xl font-medium text-white truncate">
                  {activeItem.title}
                </h3>
                {activeItem.caption && (
                  <p className="text-xs sm:text-sm text-[#A8A29E]">{activeItem.caption}</p>
                )}
              </div>

              <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                {filteredItems.length > 1 && (
                  <div className="flex sm:hidden items-center gap-2">
                    <button
                      type="button"
                      onClick={() => stepLightbox(-1)}
                      aria-label="Previous gallery item"
                      className="w-10 h-10 flex items-center justify-center border border-white/25 text-white cursor-pointer"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => stepLightbox(1)}
                      aria-label="Next gallery item"
                      className="w-10 h-10 flex items-center justify-center border border-white/25 text-white cursor-pointer"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => handleInquireSimilar(activeItem.title, activeItem.category)}
                  className="btn-studio group inline-flex items-center gap-2 px-4 py-2.5 bg-[#D97706] hover:bg-[#B45309] text-white text-xs font-semibold whitespace-nowrap cursor-pointer"
                >
                  <span>Request Similar Production</span>
                  <ArrowRight className="w-3.5 h-3.5 btn-icon-right" />
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </ScrollColorSection>
  );
}
