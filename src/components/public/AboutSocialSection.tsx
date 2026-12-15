import React, { useState } from 'react';
import {
  ArrowRight,
  ChevronDown,
  ExternalLink,
  Facebook,
  Instagram,
  Music2,
  Share2,
  Youtube,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useCms } from '../../context/CmsContext';
import { getAspectClassForOrientation } from '../../lib/mediaFraming';
import { isConfiguredSocialUrl } from '../../lib/validation';
import { MediaFrame } from '../MediaFrame';
import { Reveal, ScrollColorSection, STUDIO_EASE } from '../MotionPrimitives';

function SocialIcon({ platform }: { platform: string }) {
  const normalized = platform.toLowerCase();
  if (normalized.includes('youtube')) return <Youtube className="w-5 h-5" />;
  if (normalized.includes('instagram')) return <Instagram className="w-5 h-5" />;
  if (normalized.includes('facebook')) return <Facebook className="w-5 h-5" />;
  if (normalized.includes('tiktok')) return <Music2 className="w-5 h-5" />;
  return <Share2 className="w-5 h-5" />;
}

const STUDIO_PILLARS = [
  {
    index: '01',
    title: 'Pre-Production & Direction',
    detail: 'Structured briefs, lighting plots, venue technical walkthroughs, and shot lists before cameras roll.',
  },
  {
    index: '02',
    title: 'On-Site Crew & Engineering',
    detail: 'Tethered photography, cinema camera teams, multi-camera livestreaming, and dedicated live sound engineers working as one unit.',
  },
  {
    index: '03',
    title: 'Calibrated Post-Production',
    detail: 'Color-managed editing, broadcast loudness mastering, and organized cloud delivery built for release.',
  },
];

export function AboutSocialSection() {
  const { settings } = useCms();
  const [socialOpen, setSocialOpen] = useState(true);

  const enabledSocials = (settings.socialLinks || []).filter(
    (s) => s.enabled && isConfiguredSocialUrl(s.url)
  );

  return (
    <ScrollColorSection
      id="about"
      fromBg="#F8F7F4"
      toBg="#F8F7F4"
      className="py-20 lg:py-28 border-b border-[var(--studio-border)]"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-16 items-stretch">
          {/* Left Column — Editorial Studio Overview & Approach */}
          <Reveal className="lg:col-span-6 flex flex-col justify-between space-y-8">
            <div className="space-y-6">
              <p className="text-xs font-mono uppercase tracking-[0.18em] text-[var(--studio-bronze)]">
                About {settings.companyName || 'Amani Studio'}
              </p>

              <h2 className="font-editorial text-3xl sm:text-4xl font-semibold text-[var(--studio-ink)] leading-[1.15]">
                {settings.aboutHeading || 'Craft, Precision & End-to-End Creative Production'}
              </h2>

              <p className="text-base sm:text-lg text-[var(--studio-ink-secondary)] leading-relaxed">
                {settings.aboutDescription}
              </p>

              {settings.aboutServicesSummary && (
                <p className="text-sm sm:text-base text-[var(--studio-ink-muted)] leading-relaxed border-t border-[var(--studio-border)] pt-6">
                  {settings.aboutServicesSummary}
                </p>
              )}

              <div className="border-t border-[var(--studio-border)] pt-6 grid grid-cols-1 sm:grid-cols-3 gap-5">
                {STUDIO_PILLARS.map((pillar) => (
                  <div key={pillar.index} className="space-y-1.5">
                    <span className="font-mono text-[11px] text-[var(--studio-bronze)] tabular-nums">
                      {pillar.index}.
                    </span>
                    <h3 className="text-sm font-semibold text-[var(--studio-ink)]">{pillar.title}</h3>
                    <p className="text-xs text-[var(--studio-ink-muted)] leading-relaxed">{pillar.detail}</p>
                  </div>
                ))}
              </div>
            </div>

            <div className="pt-2 flex flex-wrap items-center gap-3.5">
              <a
                href="#services"
                onClick={(e) => {
                  e.preventDefault();
                  document.getElementById('services')?.scrollIntoView({ behavior: 'smooth' });
                }}
                className="btn-studio group inline-flex items-center gap-2 px-6 py-3 bg-[var(--studio-primary-bg)] hover:bg-[var(--studio-primary-hover)] text-[var(--studio-primary-text)] text-sm font-semibold whitespace-nowrap shrink-0"
              >
                <span>Explore Services</span>
                <ArrowRight className="w-4 h-4 btn-icon-right" />
              </a>
              <a
                href="#booking"
                onClick={(e) => {
                  e.preventDefault();
                  document.getElementById('booking')?.scrollIntoView({ behavior: 'smooth' });
                }}
                className="btn-studio px-6 py-3 border border-[var(--studio-border-strong)] text-[var(--studio-ink)] hover:bg-[var(--studio-surface-warm)] text-sm font-medium whitespace-nowrap shrink-0"
              >
                Schedule a Consultation
              </a>
            </div>
          </Reveal>

          {/* Right Column — Studio Showcase & Verified Social Channels */}
          <Reveal delay={0.08} className="lg:col-span-6 flex flex-col justify-between gap-6">
            <div
              className={`${getAspectClassForOrientation(
                settings.aboutImageFraming?.orientation,
                'aspect-[4/3]'
              )} w-full overflow-hidden border border-[var(--studio-border)] bg-[#141413] group ${
                settings.aboutImageFraming?.orientation === 'portrait' ? 'max-w-md mx-auto' : ''
              }`}
            >
              <MediaFrame
                src={settings.aboutImageUrl}
                alt={settings.aboutImageAlt || 'Amani Studio creative production crew'}
                framing={settings.aboutImageFraming}
                lazy
                imageVariant="card"
                sizes="(max-width: 1024px) 100vw, 50vw"
                width={800}
                height={600}
                className="w-full h-full"
                imgClassName="w-full h-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.03]"
              />
            </div>

            {enabledSocials.length > 0 ? (
              <div className="bg-[var(--studio-surface)] border border-[var(--studio-border)]">
                <button
                  type="button"
                  onClick={() => setSocialOpen((prev) => !prev)}
                  aria-expanded={socialOpen}
                  className="w-full px-6 py-4 flex items-center justify-between text-left hover:bg-[var(--studio-surface-hover)] transition-colors duration-200 cursor-pointer"
                >
                  <div>
                    <h3 className="text-base font-semibold text-[var(--studio-ink)]">Studio Channels</h3>
                    <p className="text-xs text-[var(--studio-ink-subtle)] mt-0.5">
                      Behind-the-scenes reels, live event recaps, and recent releases
                    </p>
                  </div>
                  <ChevronDown
                    className={`w-5 h-5 text-[var(--studio-ink-secondary)] transition-transform duration-300 ease-out ${
                      socialOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                <AnimatePresence initial={false}>
                  {socialOpen && (
                    <motion.div
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      transition={{ duration: 0.28, ease: STUDIO_EASE }}
                      className="overflow-hidden border-t border-[var(--studio-border)]"
                    >
                      <div className="divide-y divide-[var(--studio-border)]">
                        {enabledSocials.map((soc) => (
                          <a
                            key={soc.id}
                            href={soc.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="px-6 py-3.5 flex items-center justify-between gap-4 hover:bg-[var(--studio-surface-hover)] transition-colors duration-200 group"
                          >
                            <div className="flex items-center gap-3.5 min-w-0">
                              <span className="w-9 h-9 flex items-center justify-center bg-[var(--studio-surface-warm)] text-[var(--studio-ink)] group-hover:bg-[#B45309] group-hover:text-white transition-colors duration-200 shrink-0">
                                <SocialIcon platform={soc.platform} />
                              </span>
                              <div className="min-w-0">
                                <p className="text-sm font-medium text-[var(--studio-ink)]">{soc.platform}</p>
                                {soc.handle && (
                                  <p className="text-xs text-[var(--studio-ink-subtle)] truncate">{soc.handle}</p>
                                )}
                              </div>
                            </div>
                            <ExternalLink className="w-4 h-4 text-[var(--studio-ink-subtle)] group-hover:text-[var(--studio-bronze)] btn-icon-up-right shrink-0" />
                          </a>
                        ))}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            ) : (
              <div className="bg-[var(--studio-surface)] border border-[var(--studio-border)] px-6 py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h3 className="text-sm font-semibold text-[var(--studio-ink)]">
                    Multi-Disciplinary Production Execution
                  </h3>
                  <p className="text-xs text-[var(--studio-ink-muted)] mt-1 leading-relaxed">
                    Photography, cinema production, livestreaming, conference audio, and podcast sessions tailored to your brief.
                  </p>
                </div>
                <a
                  href="#gallery"
                  onClick={(e) => {
                    e.preventDefault();
                    document.getElementById('gallery')?.scrollIntoView({ behavior: 'smooth' });
                  }}
                  className="text-xs font-mono uppercase tracking-wider text-[var(--studio-bronze)] hover:underline whitespace-nowrap shrink-0"
                >
                  View Selected Works →
                </a>
              </div>
            )}
          </Reveal>
        </div>
      </div>
    </ScrollColorSection>
  );
}
