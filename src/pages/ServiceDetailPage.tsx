import React, { useEffect } from 'react';
import { ArrowLeft, ArrowRight, ArrowUpRight, Check } from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { MediaFrame } from '../components/MediaFrame';
import { Reveal, StaggerGroup, StaggerItem } from '../components/MotionPrimitives';
import { SeoHeadSync } from '../components/SeoHeadSync';
import { ContactFooterSection } from '../components/public/ContactFooterSection';
import { HeaderNav } from '../components/public/HeaderNav';
import {
  YouTubeEpisodesGrid,
  type YouTubeEpisodeEntry,
} from '../components/public/YouTubeEpisodesGrid';
import { useCms } from '../context/CmsContext';
import { getAspectClassForOrientation } from '../lib/mediaFraming';
import { formatCurrency } from '../lib/validation';
import { extractYouTubeVideoId, isYouTubeUrl } from '../lib/youtube';
import { NotFoundPage } from './NotFoundPage';

export function ServiceDetailPage() {
  const { slug } = useParams<{ slug: string }>();
  const { services, gallery, settings, setPreselectedService } = useCms();
  const navigate = useNavigate();

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [slug]);

  const service = services.find((s) => s.slug === slug && s.published !== false);

  if (!service) {
    return <NotFoundPage />;
  }

  const isPodcastService =
    service.id === 'svc_podcast' ||
    service.slug.includes('podcast') ||
    service.title.toLowerCase().includes('podcast');

  const serviceVideos: YouTubeEpisodeEntry[] = (() => {
    const list: YouTubeEpisodeEntry[] = [];
    const seen = new Set<string>();

    for (const v of service.youtubeVideos || []) {
      if (v.published === false) continue;
      const vid = extractYouTubeVideoId(v.url);
      if (!vid || seen.has(vid)) continue;
      seen.add(vid);
      list.push({
        id: v.id,
        title: v.title,
        url: v.url,
        episodeLabel: v.episodeLabel,
        caption: v.description,
      });
    }

    if (isPodcastService) {
      for (const g of gallery) {
        if (
          g.published === false ||
          g.mediaType !== 'video' ||
          !g.category?.toLowerCase().includes('podcast') ||
          !isYouTubeUrl(g.imageUrl)
        ) {
          continue;
        }
        const vid = extractYouTubeVideoId(g.imageUrl);
        if (!vid || seen.has(vid)) continue;
        seen.add(vid);
        list.push({
          id: g.id,
          title: g.title,
          url: g.imageUrl,
          episodeLabel: g.category,
          caption: g.caption,
        });
      }
    }

    return list;
  })();

  const otherServices = services
    .filter((s) => s.id !== service.id && s.published !== false)
    .slice(0, 3);

  const handleBookService = () => {
    setPreselectedService(service.title);
    navigate('/#booking');
  };

  return (
    <div className="min-h-screen bg-[var(--studio-canvas)] text-[var(--studio-ink)]">
      <SeoHeadSync
        title={service.seoTitle || `${service.title} | ${settings.companyName}`}
        description={service.seoDescription || service.shortSummary}
        ogImage={service.imageUrl || settings.ogImageUrl}
        keywords={settings.seoKeywords}
        faviconUrl={settings.faviconUrl}
      />
      <HeaderNav />

      <main className="py-12 sm:py-16 lg:py-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          {/* Accessible Breadcrumbs */}
          <nav
            aria-label="Breadcrumb"
            className="flex flex-wrap items-center gap-2 text-xs font-mono text-[var(--studio-ink-subtle)] mb-8"
          >
            <Link to="/" className="hover:text-[var(--studio-ink)] transition-colors">
              Home
            </Link>
            <span aria-hidden="true">/</span>
            <Link to="/#services" className="hover:text-[var(--studio-ink)] transition-colors">
              Services
            </Link>
            <span aria-hidden="true">/</span>
            <span className="text-[var(--studio-ink)] truncate">{service.title}</span>
          </nav>

          {/* Split Editorial Service Hero */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-start">
            <Reveal immediate className="lg:col-span-6 space-y-6">
              <p className="font-mono text-xs uppercase tracking-[0.18em] text-[var(--studio-bronze)]">
                {settings.companyName} · Production Discipline
              </p>

              <h1 className="font-editorial text-3xl sm:text-5xl font-semibold text-[var(--studio-ink)] leading-[1.1]">
                {service.title}
              </h1>

              <p className="text-base sm:text-lg text-[var(--studio-ink-secondary)] leading-relaxed">
                {service.shortSummary}
              </p>

              {service.startingPrice > 0 && (
                <div className="border-y border-[var(--studio-border)] py-4 flex items-baseline justify-between gap-4">
                  <span className="text-xs font-mono uppercase tracking-wider text-[var(--studio-ink-subtle)]">
                    Starting Investment
                  </span>
                  <span className="font-mono text-2xl font-semibold text-[var(--studio-ink)] tabular-nums">
                    {formatCurrency(
                      service.startingPrice,
                      settings.currencyCode,
                      settings.currencySymbol
                    )}
                  </span>
                </div>
              )}

              <div className="text-base text-[var(--studio-ink-secondary)] leading-relaxed whitespace-pre-line">
                {service.fullDescription || service.shortSummary}
              </div>

              {service.deliverables && service.deliverables.length > 0 && (
                <div className="bg-[var(--studio-surface)] border border-[var(--studio-border)] p-6 space-y-3.5">
                  <h2 className="text-xs font-mono uppercase tracking-wider text-[var(--studio-bronze)]">
                    Key Deliverables &amp; Technical Scope
                  </h2>
                  <ul className="space-y-2.5">
                    {service.deliverables.map((item, idx) => (
                      <li key={idx} className="flex items-start gap-2.5 text-sm text-[var(--studio-ink)]">
                        <Check className="w-4 h-4 text-[var(--studio-bronze)] shrink-0 mt-0.5" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="pt-2 flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={handleBookService}
                  className="btn-studio group inline-flex items-center gap-2 px-6 py-3 bg-[#B45309] hover:bg-[#92400E] text-white text-sm font-semibold cursor-pointer"
                >
                  <span>Book Us</span>
                  <ArrowRight className="w-4 h-4 btn-icon-right" />
                </button>
                <Link
                  to="/#services"
                  className="btn-studio group inline-flex items-center gap-2 px-5 py-3 border border-[var(--studio-border-strong)] text-sm font-medium text-[var(--studio-ink)] hover:bg-[var(--studio-surface-warm)]"
                >
                  <ArrowLeft className="w-4 h-4 btn-icon-left" />
                  <span>All Studio Services</span>
                </Link>
              </div>
            </Reveal>

            <Reveal immediate delay={0.08} className="lg:col-span-6 space-y-6">
              <div
                className={`${getAspectClassForOrientation(
                  service.framing?.orientation,
                  'aspect-[4/3]'
                )} border border-[var(--studio-border)] overflow-hidden bg-[#141413] group ${
                  service.framing?.orientation === 'portrait' ? 'max-w-md mx-auto' : ''
                }`}
              >
                <MediaFrame
                  src={service.imageUrl}
                  alt={service.altText || service.title}
                  framing={service.framing}
                  priority
                  lazy={false}
                  fetchPriority="high"
                  imageVariant="card"
                  sizes="(max-width: 1024px) 100vw, 50vw"
                  width={800}
                  height={600}
                  className="w-full h-full"
                  imgClassName="w-full h-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.03]"
                />
              </div>

              <div className="bg-[var(--studio-surface-warm)] border border-[var(--studio-border)] p-6 space-y-2.5">
                <p className="font-mono text-xs uppercase tracking-wider text-[var(--studio-bronze)]">
                  Booking &amp; Scheduling
                </p>
                <p className="text-sm text-[var(--studio-ink-secondary)] leading-relaxed">
                  Submit preferred production dates and location to receive a formal scope proposal in{' '}
                  {settings.currencyCode} tailored to your venue and deliverables.
                </p>
              </div>
            </Reveal>
          </div>

          {/* YouTube Episodes / Video Showcase */}
          {serviceVideos.length > 0 && (
            <section id="episodes" className="mt-16 pt-14 border-t border-[var(--studio-border)]">
              <Reveal className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
                <div>
                  <p className="font-mono text-xs uppercase tracking-[0.18em] text-[var(--studio-bronze)] mb-1.5">
                    {isPodcastService ? 'On YouTube · Studio Sessions' : 'On YouTube · Production Showcase'}
                  </p>
                  <h2 className="font-editorial text-2xl sm:text-3xl font-semibold text-[var(--studio-ink)]">
                    {isPodcastService
                      ? 'Podcast Episodes Filmed at Amani Studio'
                      : `${service.title} on YouTube`}
                  </h2>
                </div>
                <span className="text-xs font-mono text-[var(--studio-ink-subtle)] tabular-nums">
                  {serviceVideos.length} {serviceVideos.length === 1 ? 'Video' : 'Videos'}
                </span>
              </Reveal>

              <YouTubeEpisodesGrid episodes={serviceVideos} variant="surface" />
            </section>
          )}

          {/* Related Services with Imagery */}
          {otherServices.length > 0 && (
            <section className="mt-20 pt-14 border-t border-[var(--studio-border)]">
              <Reveal className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
                <div>
                  <p className="font-mono text-xs uppercase tracking-[0.18em] text-[var(--studio-bronze)] mb-1.5">
                    Related Capabilities
                  </p>
                  <h2 className="font-editorial text-2xl sm:text-3xl font-semibold text-[var(--studio-ink)]">
                    Explore Other Studio Disciplines
                  </h2>
                </div>
                <Link
                  to="/#gallery"
                  className="text-xs font-mono uppercase tracking-wider text-[var(--studio-ink)] hover:text-[var(--studio-bronze)] transition-colors"
                >
                  View Portfolio →
                </Link>
              </Reveal>

              <StaggerGroup
                staggerDelay={0.07}
                className="grid grid-cols-1 md:grid-cols-3 gap-6 items-stretch"
              >
                {otherServices.map((item) => (
                  <StaggerItem key={item.id} className="flex">
                    <Link
                      to={`/services/${item.slug}`}
                      className="card-studio w-full bg-[var(--studio-surface)] border border-[var(--studio-border)] hover:border-[var(--studio-bronze)] flex flex-col justify-between group"
                    >
                      <div>
                        <div className="aspect-[16/10] overflow-hidden bg-[#141413]">
                          <MediaFrame
                            src={item.imageUrl}
                            alt={item.altText || item.title}
                            framing={item.framing}
                            lazy
                            imageVariant="card"
                            sizes="(max-width: 768px) 100vw, 33vw"
                            width={640}
                            height={400}
                            className="w-full h-full"
                            imgClassName="w-full h-full object-cover group-hover:scale-[1.04] transition-transform duration-500 ease-out"
                          />
                        </div>
                        <div className="p-5 space-y-2">
                          <h3 className="font-editorial text-lg font-semibold text-[var(--studio-ink)] group-hover:text-[var(--studio-bronze)] transition-colors">
                            {item.title}
                          </h3>
                          <p className="text-xs text-[var(--studio-ink-muted)] line-clamp-2 leading-relaxed">
                            {item.shortSummary}
                          </p>
                        </div>
                      </div>
                      <div className="px-5 py-3.5 border-t border-[var(--studio-border)] flex items-center justify-between text-xs font-medium text-[var(--studio-ink)] group-hover:text-[var(--studio-bronze)]">
                        <span>View Service Scope</span>
                        <ArrowUpRight className="w-3.5 h-3.5 btn-icon-up-right" />
                      </div>
                    </Link>
                  </StaggerItem>
                ))}
              </StaggerGroup>
            </section>
          )}
        </div>
      </main>

      <ContactFooterSection />
    </div>
  );
}
