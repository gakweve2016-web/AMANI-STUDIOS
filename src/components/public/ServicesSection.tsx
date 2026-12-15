import React from 'react';
import { ArrowUpRight, Check } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useCms } from '../../context/CmsContext';
import { getAspectClassForOrientation } from '../../lib/mediaFraming';
import { formatCurrency } from '../../lib/validation';
import { MediaFrame } from '../MediaFrame';
import { Reveal, ScrollColorSection, StaggerGroup, StaggerItem } from '../MotionPrimitives';

export function ServicesSection() {
  const { services, gallery, settings, setPreselectedService } = useCms();
  const visibleServices = services.filter((s) => s.published !== false);

  const podcastGalleryVideoCount = gallery.filter(
    (g) => g.mediaType === 'video' && g.category?.toLowerCase().includes('podcast')
  ).length;

  const handleQuickBook = (serviceTitle: string) => {
    setPreselectedService(serviceTitle);
    document.getElementById('booking')?.scrollIntoView({ behavior: 'smooth' });
  };

  return (
    <ScrollColorSection
      id="services"
      fromBg="#F8F7F4"
      toBg="#EFECE6"
      className="py-20 lg:py-28 border-b border-[var(--studio-border)]"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <Reveal className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-14">
          <div className="max-w-2xl space-y-3">
            <p className="text-xs font-mono uppercase tracking-[0.18em] text-[var(--studio-bronze)]">
              Production Disciplines
            </p>
            <h2 className="font-editorial text-3xl sm:text-4xl font-semibold text-[var(--studio-ink)]">
              Specialized Creative Services Built for Scale
            </h2>
          </div>
          <p className="text-sm text-[var(--studio-ink-muted)] max-w-md leading-relaxed">
            Review deliverables, technical scope, and starting production rates in{' '}
            {settings.currencyCode} across our core studio disciplines.
          </p>
        </Reveal>

        <StaggerGroup
          staggerDelay={0.07}
          className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-6 gap-6 items-stretch"
        >
          {visibleServices.map((svc, index) => {
            const total = visibleServices.length;
            const remainder = total % 3;
            const isFullWidthFeature = remainder === 1 && index === total - 1;
            const isHalfWidthTrailing = remainder === 2 && index >= total - 2;

            const spanClass = isFullWidthFeature
              ? 'md:col-span-2 lg:col-span-6'
              : isHalfWidthTrailing
                ? 'lg:col-span-3'
                : 'lg:col-span-2';

            const isPodcast =
              svc.id === 'svc_podcast' ||
              svc.slug.includes('podcast') ||
              svc.title.toLowerCase().includes('podcast');
            const videoCount =
              (svc.youtubeVideos?.length || 0) || (isPodcast ? podcastGalleryVideoCount : 0);

            return (
              <StaggerItem key={svc.id} className={`flex ${spanClass}`}>
                <article
                  className={`card-studio w-full bg-[var(--studio-surface)] border border-[var(--studio-border)] hover:border-[var(--studio-border-strong)] flex flex-col justify-between group ${
                    isFullWidthFeature ? 'lg:grid lg:grid-cols-12' : ''
                  }`}
                >
                  <div className={isFullWidthFeature ? 'lg:col-span-5 flex flex-col' : ''}>
                    <Link
                      to={`/services/${svc.slug}`}
                      className={`block ${
                        isFullWidthFeature
                          ? 'aspect-[4/3] lg:aspect-auto lg:h-full lg:min-h-[260px]'
                          : getAspectClassForOrientation(svc.framing?.orientation, 'aspect-[4/3]')
                      } overflow-hidden bg-[#141413]`}
                    >
                      <MediaFrame
                        src={svc.imageUrl}
                        alt={svc.altText || svc.title}
                        framing={svc.framing}
                        lazy
                        imageVariant="card"
                        sizes="(max-width: 768px) 100vw, (max-width: 1024px) 50vw, 33vw"
                        width={640}
                        height={480}
                        className="w-full h-full"
                        imgClassName="w-full h-full object-cover group-hover:scale-[1.04] transition-transform duration-500 ease-out"
                      />
                    </Link>

                    {!isFullWidthFeature && (
                      <div className="p-6 space-y-4">
                        <div className="flex items-center justify-between gap-3 text-xs font-mono text-[var(--studio-ink-subtle)] tabular-nums">
                          <span className="text-[var(--studio-bronze)] font-semibold">
                            {String(index + 1).padStart(2, '0')}.
                            {videoCount > 0 ? ` · ${videoCount} YouTube` : ''}
                          </span>
                          {svc.startingPrice > 0 && (
                            <span>
                              From{' '}
                              {formatCurrency(
                                svc.startingPrice,
                                settings.currencyCode,
                                settings.currencySymbol
                              )}
                            </span>
                          )}
                        </div>

                        <h3 className="font-editorial text-xl font-semibold text-[var(--studio-ink)] leading-snug">
                          <Link
                            to={`/services/${svc.slug}`}
                            className="hover:text-[var(--studio-bronze)] transition-colors duration-200"
                          >
                            {svc.title}
                          </Link>
                        </h3>

                        <p className="text-sm text-[var(--studio-ink-muted)] leading-relaxed">{svc.shortSummary}</p>

                        {svc.deliverables && svc.deliverables.length > 0 && (
                          <ul className="border-t border-[var(--studio-border)] pt-3.5 space-y-2">
                            {svc.deliverables.slice(0, 2).map((item, idx) => (
                              <li key={idx} className="flex items-start gap-2 text-xs text-[var(--studio-ink-secondary)]">
                                <Check className="w-3.5 h-3.5 text-[var(--studio-bronze)] shrink-0 mt-0.5" />
                                <span className="line-clamp-2">{item}</span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    )}
                  </div>

                  {isFullWidthFeature ? (
                    <div className="lg:col-span-7 flex flex-col justify-between">
                      <div className="p-6 sm:p-8 space-y-4">
                        <div className="flex items-center justify-between gap-3 text-xs font-mono text-[var(--studio-ink-subtle)] tabular-nums">
                          <span className="text-[var(--studio-bronze)] font-semibold">
                            {String(index + 1).padStart(2, '0')}. · Live Broadcast
                          </span>
                          {svc.startingPrice > 0 && (
                            <span>
                              From{' '}
                              {formatCurrency(
                                svc.startingPrice,
                                settings.currencyCode,
                                settings.currencySymbol
                              )}
                            </span>
                          )}
                        </div>

                        <h3 className="font-editorial text-2xl font-semibold text-[var(--studio-ink)] leading-snug">
                          <Link
                            to={`/services/${svc.slug}`}
                            className="hover:text-[var(--studio-bronze)] transition-colors duration-200"
                          >
                            {svc.title}
                          </Link>
                        </h3>

                        <p className="text-sm sm:text-base text-[var(--studio-ink-muted)] leading-relaxed">
                          {svc.shortSummary}
                        </p>

                        {svc.deliverables && svc.deliverables.length > 0 && (
                          <ul className="border-t border-[var(--studio-border)] pt-4 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            {svc.deliverables.slice(0, 4).map((item, idx) => (
                              <li key={idx} className="flex items-start gap-2 text-xs text-[var(--studio-ink-secondary)]">
                                <Check className="w-3.5 h-3.5 text-[var(--studio-bronze)] shrink-0 mt-0.5" />
                                <span>{item}</span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>

                      <div className="px-6 sm:px-8 py-4 border-t border-[var(--studio-border)] bg-[var(--studio-surface-muted-50)] flex items-center justify-between gap-4">
                        <Link
                          to={`/services/${svc.slug}`}
                          className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--studio-ink)] hover:text-[var(--studio-bronze)] transition-colors duration-200 whitespace-nowrap group/link"
                        >
                          <span>Explore Scope</span>
                          <ArrowUpRight className="w-4 h-4 btn-icon-up-right" />
                        </Link>
                        <button
                          type="button"
                          onClick={() => handleQuickBook(svc.title)}
                          className="btn-studio px-4 py-2 border border-[var(--studio-bronze)]/45 text-xs font-semibold text-[var(--studio-bronze)] hover:text-white hover:bg-[#B45309] hover:border-[#B45309] whitespace-nowrap cursor-pointer"
                        >
                          Book Us
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="px-6 py-4 border-t border-[var(--studio-border)] bg-[var(--studio-surface-muted-50)] flex items-center justify-between gap-4">
                      <Link
                        to={`/services/${svc.slug}`}
                        className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--studio-ink)] hover:text-[var(--studio-bronze)] transition-colors duration-200 whitespace-nowrap group/link"
                      >
                        <span>Explore Scope</span>
                        <ArrowUpRight className="w-4 h-4 btn-icon-up-right" />
                      </Link>
                      <button
                        type="button"
                        onClick={() => handleQuickBook(svc.title)}
                        className="btn-studio px-3.5 py-2 border border-[var(--studio-bronze)]/45 text-xs font-semibold text-[var(--studio-bronze)] hover:text-white hover:bg-[#B45309] hover:border-[#B45309] whitespace-nowrap cursor-pointer"
                      >
                        Book Us
                      </button>
                    </div>
                  )}
                </article>
              </StaggerItem>
            );
          })}
        </StaggerGroup>
      </div>
    </ScrollColorSection>
  );
}
