import React, { useEffect } from 'react';
import { ArrowLeft, ArrowRight, ArrowUpRight, CheckCircle2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { MediaFrame } from '../components/MediaFrame';
import { Reveal, StaggerGroup, StaggerItem } from '../components/MotionPrimitives';
import { SeoHeadSync } from '../components/SeoHeadSync';
import { ContactFooterSection } from '../components/public/ContactFooterSection';
import { HeaderNav } from '../components/public/HeaderNav';
import { useCms } from '../context/CmsContext';
import { getAspectClassForOrientation } from '../lib/mediaFraming';
import { APP_ROUTES, getServiceDetailPath } from '../lib/routes';

const PILLARS = [
  {
    index: '01',
    title: 'Pre-Production & Direction',
    detail:
      'Structured creative briefs, venue walkthroughs, lighting plots, and production call sheets finalized before shoot day.',
  },
  {
    index: '02',
    title: 'On-Site Crew & Engineering',
    detail:
      'Tethered commercial photography, cinema gimbal teams, multi-camera livestream switching, and calibrated live conference audio.',
  },
  {
    index: '03',
    title: 'Calibrated Post-Production',
    detail:
      'Color-managed editing, broadcast loudness mastering (-14 LUFS), and organized delivery built for web, print, and broadcast.',
  },
] as const;

export function AboutPage() {
  const { settings, services, team } = useCms();

  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  const company = settings.companyName || 'Amani Studio';
  const publishedServices = services.filter((s) => s.published !== false);

  return (
    <div className="min-h-screen bg-[var(--studio-canvas)] text-[var(--studio-ink)]">
      <SeoHeadSync
        title={`About Us | ${company}`}
        description={settings.aboutDescription || settings.seoDescription}
        ogImage={settings.aboutImageUrl || settings.ogImageUrl}
        keywords={settings.seoKeywords}
        faviconUrl={settings.faviconUrl}
      />
      <HeaderNav />

      <main className="py-14 sm:py-18 lg:py-24">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-20">
          <Reveal immediate className="space-y-10">
            <Link
              to={APP_ROUTES.HOME}
              className="group inline-flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-[var(--studio-bronze)] hover:underline"
            >
              <ArrowLeft className="w-3.5 h-3.5 btn-icon-left" />
              <span>Back to {company}</span>
            </Link>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-center">
              <div className="lg:col-span-6 space-y-6">
                <p className="font-mono text-xs uppercase tracking-[0.18em] text-[var(--studio-bronze)]">
                  About {company}
                </p>
                <h1 className="font-editorial text-3xl sm:text-5xl font-semibold text-[var(--studio-ink)] leading-[1.1]">
                  {settings.aboutHeading || 'Craft, Precision & End-to-End Creative Production'}
                </h1>
                <p className="text-base sm:text-lg text-[var(--studio-ink-secondary)] leading-relaxed">
                  {settings.aboutDescription}
                </p>
                {settings.aboutServicesSummary && (
                  <p className="text-sm sm:text-base text-[var(--studio-ink-muted)] leading-relaxed border-t border-[var(--studio-border)] pt-5">
                    {settings.aboutServicesSummary}
                  </p>
                )}

                <div className="pt-2 flex flex-wrap items-center gap-4">
                  <Link
                    to={APP_ROUTES.CONTACT}
                    className="btn-studio group inline-flex items-center gap-2 px-6 py-3 bg-[#B45309] hover:bg-[#92400E] text-white text-sm font-semibold"
                  >
                    <span>Contact Studio Desk</span>
                    <ArrowRight className="w-4 h-4 btn-icon-right" />
                  </Link>
                  <Link
                    to="/#booking"
                    className="btn-studio inline-flex items-center gap-2 px-6 py-3 border border-[var(--studio-border-strong)] text-sm font-medium text-[var(--studio-ink)] hover:bg-[var(--studio-surface-warm)]"
                  >
                    <span>Request a Booking</span>
                  </Link>
                </div>
              </div>

              <div className="lg:col-span-6">
                <div
                  className={`${getAspectClassForOrientation(
                    settings.aboutImageFraming?.orientation,
                    'aspect-[4/3]'
                  )} border border-[var(--studio-border)] overflow-hidden bg-[#141413]`}
                >
                  <MediaFrame
                    src={settings.aboutImageUrl}
                    alt={settings.aboutImageAlt || `${company} creative production crew`}
                    framing={settings.aboutImageFraming}
                    priority
                    lazy={false}
                    fetchPriority="high"
                    imageVariant="card"
                    sizes="(max-width: 1024px) 100vw, 50vw"
                    width={800}
                    height={600}
                    className="w-full h-full"
                    imgClassName="w-full h-full object-cover"
                  />
                </div>
              </div>
            </div>
          </Reveal>

          {/* Studio Execution Pillars */}
          <section className="border-t border-[var(--studio-border)] pt-14 space-y-8">
            <div className="max-w-2xl space-y-2">
              <p className="font-mono text-xs uppercase tracking-[0.18em] text-[var(--studio-bronze)]">
                How We Work
              </p>
              <h2 className="font-editorial text-2xl sm:text-3xl font-semibold text-[var(--studio-ink)]">
                Three-Stage Studio Production Workflow
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {PILLARS.map((pillar) => (
                <div
                  key={pillar.index}
                  className="bg-[var(--studio-surface)] border border-[var(--studio-border)] p-6 space-y-3"
                >
                  <span className="font-mono text-xs text-[var(--studio-bronze)] tabular-nums">
                    {pillar.index}.
                  </span>
                  <h3 className="text-base font-semibold text-[var(--studio-ink)]">{pillar.title}</h3>
                  <p className="text-sm text-[var(--studio-ink-muted)] leading-relaxed">{pillar.detail}</p>
                </div>
              ))}
            </div>
          </section>

          {/* Leadership & Crew */}
          {team.length > 0 && (
            <section className="border-t border-[var(--studio-border)] pt-14 space-y-8">
              <div className="max-w-2xl space-y-2">
                <p className="font-mono text-xs uppercase tracking-[0.18em] text-[var(--studio-bronze)]">
                  Studio Leadership
                </p>
                <h2 className="font-editorial text-2xl sm:text-3xl font-semibold text-[var(--studio-ink)]">
                  Specialists Behind the Lens &amp; Console
                </h2>
              </div>

              <StaggerGroup staggerDelay={0.06} className="grid grid-cols-1 md:grid-cols-3 gap-6">
                {team.map((member) => (
                  <StaggerItem key={member.id} className="flex">
                    <article className="w-full bg-[var(--studio-surface)] border border-[var(--studio-border)] flex flex-col">
                      <div className="aspect-square overflow-hidden bg-[var(--studio-surface-warm)]">
                        <MediaFrame
                          src={member.imageUrl}
                          alt={member.altText || member.name}
                          framing={member.framing}
                          lazy
                          imageVariant="thumb"
                          sizes="(max-width: 768px) 100vw, 33vw"
                          width={640}
                          height={640}
                          className="w-full h-full"
                          imgClassName="w-full h-full object-cover"
                        />
                      </div>
                      <div className="p-5 space-y-2">
                        <h3 className="font-editorial text-lg font-semibold text-[var(--studio-ink)]">
                          {member.name}
                        </h3>
                        <p className="font-mono text-[11px] uppercase tracking-wider text-[var(--studio-bronze)]">
                          {member.role}
                        </p>
                        <p className="text-sm text-[var(--studio-ink-muted)] leading-relaxed">
                          {member.bio}
                        </p>
                      </div>
                    </article>
                  </StaggerItem>
                ))}
              </StaggerGroup>
            </section>
          )}

          {/* Published Production Disciplines Directory */}
          {publishedServices.length > 0 && (
            <section className="border-t border-[var(--studio-border)] pt-14 space-y-8">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                <div className="space-y-2">
                  <p className="font-mono text-xs uppercase tracking-[0.18em] text-[var(--studio-bronze)]">
                    Capabilities Directory
                  </p>
                  <h2 className="font-editorial text-2xl sm:text-3xl font-semibold text-[var(--studio-ink)]">
                    Explore {company} Services
                  </h2>
                </div>
                <Link
                  to={APP_ROUTES.TERMS}
                  className="text-xs font-mono uppercase tracking-wider text-[var(--studio-ink-muted)] hover:text-[var(--studio-bronze)]"
                >
                  Review Booking Terms →
                </Link>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                {publishedServices.map((svc) => (
                  <Link
                    key={svc.id}
                    to={getServiceDetailPath(svc.slug)}
                    className="card-studio bg-[var(--studio-surface)] border border-[var(--studio-border)] hover:border-[var(--studio-bronze)] p-5 flex flex-col justify-between gap-4 group"
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="font-editorial text-lg font-semibold text-[var(--studio-ink)] group-hover:text-[var(--studio-bronze)] transition-colors">
                          {svc.title}
                        </h3>
                        <ArrowUpRight className="w-4 h-4 text-[var(--studio-ink-subtle)] group-hover:text-[var(--studio-bronze)] shrink-0" />
                      </div>
                      <p className="text-xs text-[var(--studio-ink-muted)] leading-relaxed">
                        {svc.shortSummary}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 text-xs font-mono text-[var(--studio-bronze)]">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>View deliverables &amp; scope</span>
                    </div>
                  </Link>
                ))}
              </div>
            </section>
          )}
        </div>
      </main>

      <ContactFooterSection />
    </div>
  );
}
