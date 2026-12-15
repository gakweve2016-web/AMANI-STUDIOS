import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowRight, ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { useNavigate } from 'react-router-dom';
import { useCms } from '../../context/CmsContext';
import { MediaFrame } from '../MediaFrame';
import { STUDIO_EASE } from '../MotionPrimitives';

export function HeroCarousel() {
  const { heroSlides, settings } = useCms();
  const navigate = useNavigate();
  const prefersReduced = useReducedMotion();

  const slides = heroSlides.filter((s) => s.active !== false).slice(0, 10);
  const displaySlides = slides.length > 0 ? slides : heroSlides.slice(0, 10);

  const [activeIndex, setActiveIndex] = useState(0);
  const [hovered, setHovered] = useState(false);
  const [userPaused, setUserPaused] = useState(false);
  const touchStartX = useRef<number | null>(null);

  const slideCount = displaySlides.length;
  const safeIndex = slideCount > 0 ? activeIndex % slideCount : 0;
  const [mountedSlides, setMountedSlides] = useState<number[]>([0]);
  const intervalMs = Math.max(4000, Math.min(20000, settings.heroIntervalMs || 6500));
  const isPaused = hovered || userPaused || Boolean(prefersReduced);

  const ensureSlideMounted = useCallback((idx: number) => {
    setMountedSlides((prev) => (prev.includes(idx) ? prev : [...prev, idx]));
  }, []);

  useEffect(() => {
    ensureSlideMounted(safeIndex);
  }, [safeIndex, ensureSlideMounted]);

  useEffect(() => {
    if (slideCount <= 1) return;
    const nextIdx = (safeIndex + 1) % slideCount;
    const timer = window.setTimeout(() => {
      ensureSlideMounted(nextIdx);
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [safeIndex, slideCount, ensureSlideMounted]);

  const goToSlide = useCallback((nextIdx: number) => {
    ensureSlideMounted(nextIdx);
    setActiveIndex(nextIdx);
  }, [ensureSlideMounted]);

  const goNext = useCallback(() => {
    if (slideCount <= 1) return;
    setActiveIndex((prev) => {
      const next = (prev + 1) % slideCount;
      ensureSlideMounted(next);
      return next;
    });
  }, [slideCount, ensureSlideMounted]);

  const goPrev = useCallback(() => {
    if (slideCount <= 1) return;
    setActiveIndex((prev) => {
      const next = (prev - 1 + slideCount) % slideCount;
      ensureSlideMounted(next);
      return next;
    });
  }, [slideCount, ensureSlideMounted]);

  useEffect(() => {
    if (isPaused || slideCount <= 1) return;
    const timer = window.setInterval(goNext, intervalMs);
    return () => window.clearInterval(timer);
  }, [isPaused, slideCount, intervalMs, goNext]);

  const scrollToSection = (id: string) => {
    document.getElementById(id)?.scrollIntoView({
      behavior: prefersReduced ? 'auto' : 'smooth',
    });
  };

  const handleSlideHref = (href: string) => {
    if (!href) return;
    if (href.startsWith('#') || href.startsWith('/#')) {
      scrollToSection(href.replace(/^\/?#/, ''));
      return;
    }
    navigate(href);
  };

  const handleCarouselKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowRight') {
      goNext();
    } else if (e.key === 'ArrowLeft') {
      goPrev();
    }
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartX.current = e.touches[0]?.clientX ?? null;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartX.current === null) return;
    const endX = e.changedTouches[0]?.clientX ?? touchStartX.current;
    const diff = touchStartX.current - endX;
    if (Math.abs(diff) > 45) {
      if (diff > 0) goNext();
      else goPrev();
    }
    touchStartX.current = null;
  };

  if (slideCount === 0) return null;

  const currentSlide = displaySlides[safeIndex];
  const companyName = settings.companyName || 'Amani Studio';
  const primaryHref = currentSlide.ctaHref || '#booking';
  const primaryPointsToBooking = primaryHref === '#booking' || primaryHref === '/#booking';

  return (
    <section
      id="home"
      aria-roledescription="carousel"
      aria-label={`${companyName} Production Disciplines Carousel`}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onKeyDown={handleCarouselKeyDown}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      className="relative w-full min-h-[640px] sm:min-h-[700px] lg:min-h-[800px] bg-[#0E0E10] text-white overflow-x-clip overflow-y-clip flex flex-col justify-between"
    >
      {/* Background Photographic Reel with Ken Burns Drift & Crossfade */}
      {displaySlides.map((slide, idx) => {
        const isCurrent = idx === safeIndex;
        const shouldMount = isCurrent || mountedSlides.includes(idx);
        const panOffset = idx % 2 === 0 ? -12 : 12;

        return (
          <motion.div
            key={slide.id}
            aria-hidden={!isCurrent}
            initial={false}
            animate={{
              opacity: isCurrent ? 1 : 0,
              zIndex: isCurrent ? 1 : 0,
            }}
            transition={{
              opacity: { duration: prefersReduced ? 0.01 : 0.95, ease: STUDIO_EASE },
            }}
            className={`absolute inset-0 ${isCurrent ? '' : 'pointer-events-none'}`}
          >
            <motion.div
              key={isCurrent ? `hero-motion-active-${slide.id}` : `hero-motion-rest-${slide.id}`}
              initial={
                prefersReduced
                  ? { scale: 1, x: 0 }
                  : { scale: isCurrent ? 1.075 : 1.0, x: isCurrent ? panOffset : 0 }
              }
              animate={{
                scale: prefersReduced ? 1 : isCurrent ? 1.0 : 1.03,
                x: prefersReduced ? 0 : isCurrent ? -panOffset * 0.5 : 0,
              }}
              transition={{
                duration: prefersReduced ? 0 : intervalMs / 1000 + 1.4,
                ease: [0.25, 0.1, 0.25, 1],
              }}
              className="w-full h-full will-change-transform"
            >
              {shouldMount && (
                <MediaFrame
                  src={slide.imageUrl}
                  alt={slide.altText || slide.title}
                  framing={slide.framing}
                  priority={isCurrent}
                  lazy={!isCurrent}
                  fetchPriority={isCurrent ? 'high' : 'low'}
                  imageVariant="hero"
                  sizes="100vw"
                  width={1376}
                  height={768}
                  className="w-full h-full"
                  imgClassName="w-full h-full object-cover object-center"
                />
              )}
            </motion.div>

            {/* Measured Directional Scrims: keep left typography sharp while framing the 3D camera on the right */}
            <div
              className="absolute inset-0 bg-gradient-to-r from-[#0E0E10]/90 via-[#0E0E10]/55 to-[#0E0E10]/18 lg:from-[#0E0E10]/88 lg:via-[#0E0E10]/46 lg:to-[#0E0E10]/12"
              aria-hidden="true"
            />
            <div
              className="absolute inset-0 bg-gradient-to-t from-[#0E0E10]/94 via-[#0E0E10]/18 to-[#0E0E10]/30"
              aria-hidden="true"
            />
          </motion.div>
        );
      })}

      {/* Subtle Warm Architectural Light Sweep on Slide Change */}
      {!prefersReduced && (
        <motion.div
          key={`sweep-${currentSlide.id}`}
          aria-hidden="true"
          initial={{ opacity: 0.45, x: '-65%' }}
          animate={{ opacity: 0, x: '110%' }}
          transition={{ duration: 1.35, ease: STUDIO_EASE }}
          className="pointer-events-none absolute inset-y-0 left-0 w-1/2 z-[2] will-change-transform"
          style={{
            background:
              'linear-gradient(105deg, transparent 0%, rgba(245, 158, 11, 0.14) 50%, transparent 100%)',
          }}
        />
      )}

      {/* Main Hero Stage */}
      <div className="relative z-10 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 pt-14 sm:pt-20 pb-7 flex-1 flex flex-col justify-between gap-10">
        <div className="my-auto max-w-xl lg:max-w-[54%] grid items-center pb-28 sm:pb-32 lg:pb-0">
          {displaySlides.map((slide, idx) => {
            const isCurrent = idx === safeIndex;
            const slidePrimaryHref = slide.ctaHref || '#booking';
            const slidePointsToBooking =
              slidePrimaryHref === '#booking' || slidePrimaryHref === '/#booking';

            return (
              <motion.div
                key={slide.id}
                aria-hidden={!isCurrent}
                aria-live={isCurrent ? 'polite' : 'off'}
                initial={false}
                animate={{
                  opacity: isCurrent ? 1 : 0,
                  y: prefersReduced ? 0 : isCurrent ? 0 : 12,
                }}
                transition={{ duration: prefersReduced ? 0.01 : 0.48, ease: STUDIO_EASE }}
                className={`col-start-1 row-start-1 space-y-5 sm:space-y-6 ${
                  isCurrent ? 'relative z-[2]' : 'pointer-events-none select-none z-[1]'
                }`}
              >
                {/* Slide Index + Brand Eyebrow */}
                <motion.div
                  initial={false}
                  animate={{
                    opacity: isCurrent ? 1 : 0,
                    y: prefersReduced ? 0 : isCurrent ? 0 : 8,
                  }}
                  transition={{ duration: prefersReduced ? 0.01 : 0.42, delay: isCurrent && !prefersReduced ? 0.02 : 0, ease: STUDIO_EASE }}
                  className="flex items-center gap-3 text-xs font-mono uppercase tracking-[0.22em] text-[#F59E0B] tabular-nums"
                >
                  <span>
                    {String(idx + 1).padStart(2, '0')} / {String(slideCount).padStart(2, '0')}
                  </span>
                  <span aria-hidden="true" className="w-8 h-[1px] bg-[#F59E0B]/70" />
                  <span className="text-[#F5F4F0]/90 truncate">
                    {companyName} · {settings.tagline || 'Creative Media & Production'}
                  </span>
                </motion.div>

                {/* Editorial Headline: active slide is the visible primary H1 */}
                {isCurrent ? (
                  <motion.h1
                    initial={false}
                    animate={{
                      opacity: 1,
                      y: 0,
                    }}
                    transition={{ duration: prefersReduced ? 0.01 : 0.5, delay: !prefersReduced ? 0.07 : 0, ease: STUDIO_EASE }}
                    className="font-editorial text-4xl sm:text-5xl lg:text-[3.75rem] xl:text-[4rem] font-semibold text-white tracking-tight leading-[1.06]"
                  >
                    <span className="sr-only">{companyName} — </span>
                    {slide.title}
                  </motion.h1>
                ) : (
                  <motion.p
                    aria-hidden="true"
                    initial={false}
                    animate={{
                      opacity: 0,
                      y: prefersReduced ? 0 : 12,
                    }}
                    transition={{ duration: prefersReduced ? 0.01 : 0.5, ease: STUDIO_EASE }}
                    className="font-editorial text-4xl sm:text-5xl lg:text-[3.75rem] xl:text-[4rem] font-semibold text-white tracking-tight leading-[1.06]"
                  >
                    {slide.title}
                  </motion.p>
                )}

                {/* Supporting Description */}
                <motion.p
                  initial={false}
                  animate={{
                    opacity: isCurrent ? 1 : 0,
                    y: prefersReduced ? 0 : isCurrent ? 0 : 12,
                  }}
                  transition={{ duration: prefersReduced ? 0.01 : 0.5, delay: isCurrent && !prefersReduced ? 0.13 : 0, ease: STUDIO_EASE }}
                  className="text-base sm:text-lg text-[#F5F4F0]/92 leading-relaxed max-w-xl"
                >
                  {slide.subtitle}
                </motion.p>

                {/* Action Row */}
                <motion.div
                  initial={false}
                  animate={{
                    opacity: isCurrent ? 1 : 0,
                    y: prefersReduced ? 0 : isCurrent ? 0 : 10,
                  }}
                  transition={{ duration: prefersReduced ? 0.01 : 0.48, delay: isCurrent && !prefersReduced ? 0.19 : 0, ease: STUDIO_EASE }}
                  className="pt-1 flex flex-wrap items-center gap-3.5"
                >
                  {slidePrimaryHref.startsWith('http') ? (
                    <a
                      href={slidePrimaryHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      tabIndex={isCurrent ? undefined : -1}
                      className="btn-studio group inline-flex items-center gap-2.5 px-6 py-3.5 bg-[#D97706] hover:bg-[#B45309] text-white text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <span>{slide.ctaText || 'Book Us'}</span>
                      <ArrowRight className="w-4 h-4 btn-icon-right" />
                    </a>
                  ) : (
                    <button
                      type="button"
                      tabIndex={isCurrent ? undefined : -1}
                      onClick={() => handleSlideHref(slidePrimaryHref)}
                      className="btn-studio group inline-flex items-center gap-2.5 px-6 py-3.5 bg-[#D97706] hover:bg-[#B45309] text-white text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <span>{slide.ctaText || 'Book Us'}</span>
                      <ArrowRight className="w-4 h-4 btn-icon-right" />
                    </button>
                  )}

                  {slidePointsToBooking ? (
                    <button
                      type="button"
                      tabIndex={isCurrent ? undefined : -1}
                      onClick={() => scrollToSection('gallery')}
                      className="btn-studio inline-flex items-center gap-2 px-6 py-3.5 border border-white/35 bg-black/40 hover:bg-white/15 text-white text-sm font-medium whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <span>Explore Our Work</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      tabIndex={isCurrent ? undefined : -1}
                      onClick={() => scrollToSection('booking')}
                      className="btn-studio inline-flex items-center gap-2 px-6 py-3.5 border border-white/35 bg-black/40 hover:bg-white/15 text-white text-sm font-medium whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <span>Book Us</span>
                    </button>
                  )}
                </motion.div>
              </motion.div>
            );
          })}
        </div>

        {/* Bottom Interactive 6-Slide Thumbnail Reel & Transport Controls */}
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-4">
            <span className="font-mono text-[11px] uppercase tracking-[0.2em] text-[#D6D3D1] tabular-nums">
              Featured Production Disciplines · {String(safeIndex + 1).padStart(2, '0')} of{' '}
              {String(slideCount).padStart(2, '0')}
            </span>

            <div className="flex items-center gap-1.5">
              {slideCount > 1 && (
                <button
                  type="button"
                  onClick={() => setUserPaused((p) => !p)}
                  aria-label={userPaused ? 'Resume slide rotation' : 'Pause slide rotation'}
                  aria-pressed={userPaused}
                  className="w-10 h-10 flex items-center justify-center border border-white/20 bg-black/35 text-white/85 hover:text-white hover:bg-white/15 transition-colors cursor-pointer"
                >
                  {userPaused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
                </button>
              )}
              <button
                type="button"
                onClick={goPrev}
                aria-label="Previous slide"
                className="w-10 h-10 flex items-center justify-center border border-white/20 bg-black/35 text-white/85 hover:text-white hover:bg-white/15 transition-colors cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={goNext}
                aria-label="Next slide"
                className="w-10 h-10 flex items-center justify-center border border-white/20 bg-black/35 text-white/85 hover:text-white hover:bg-white/15 transition-colors cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div
            role="tablist"
            aria-label="Production disciplines showcase"
            className={`grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-3 border-t border-white/15 pt-3.5 ${
              slideCount >= 6 ? 'lg:grid-cols-6' : 'lg:grid-cols-5'
            }`}
          >
            {displaySlides.map((slide, idx) => {
              const active = idx === safeIndex;
              return (
                <motion.button
                  key={slide.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => goToSlide(idx)}
                  whileHover={prefersReduced ? undefined : { y: -3 }}
                  whileTap={prefersReduced ? undefined : { scale: 0.985 }}
                  transition={{ duration: 0.22, ease: STUDIO_EASE }}
                  className={`group text-left p-2 sm:p-2.5 border transition-colors cursor-pointer relative overflow-hidden ${
                    active
                      ? 'bg-[#18181B]/90 border-[#F59E0B] text-white'
                      : 'bg-[#0E0E10]/65 border-white/15 hover:border-white/40 text-[#D6D3D1] hover:text-white'
                  }`}
                >
                  {/* Animated Slide Timer Progress Line */}
                  <span className="absolute top-0 inset-x-0 h-[2px] bg-white/10 overflow-hidden">
                    {active && (
                      <motion.span
                        key={`progress-${safeIndex}-${isPaused ? 'paused' : 'play'}`}
                        initial={{ scaleX: isPaused ? 1 : 0 }}
                        animate={{ scaleX: 1 }}
                        transition={{
                          duration: isPaused ? 0.2 : intervalMs / 1000,
                          ease: 'linear',
                        }}
                        className="block h-full w-full origin-left bg-[#F59E0B]"
                      />
                    )}
                  </span>

                  {/* Thumbnail Preview Representing Each Slide */}
                  <div className="hidden sm:block aspect-[16/9] w-full overflow-hidden bg-[#1C1B19] mb-2">
                    <MediaFrame
                      src={slide.imageUrl}
                      alt={slide.altText || slide.title}
                      framing={slide.framing}
                      lazy
                      imageVariant="thumb"
                      sizes="180px"
                      width={180}
                      height={101}
                      className="w-full h-full"
                      imgClassName={`w-full h-full object-cover transition-transform duration-500 ease-out ${
                        active ? 'scale-105' : 'group-hover:scale-105 opacity-80 group-hover:opacity-100'
                      }`}
                    />
                  </div>

                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="font-mono text-[10px] tracking-widest text-[#F59E0B] tabular-nums shrink-0">
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                    <span className="text-[11px] font-semibold tracking-wide truncate">
                      {slide.title}
                    </span>
                  </div>
                </motion.button>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
