import React from 'react';
import { Check, ExternalLink, Quote } from 'lucide-react';
import { useCms } from '../../context/CmsContext';
import { getAspectClassForOrientation } from '../../lib/mediaFraming';
import { isConfiguredSocialUrl, isSampleTestimonial } from '../../lib/validation';
import { MediaFrame } from '../MediaFrame';
import { Reveal, ScrollColorSection, StaggerGroup, StaggerItem } from '../MotionPrimitives';

const EXECUTION_STANDARDS = [
  {
    index: '01',
    title: 'Tethered & On-Set Review',
    detail:
      'Live client monitoring for commercial photography and video shoots so framing and lighting decisions happen in real time.',
  },
  {
    index: '02',
    title: 'Redundant Audio & Camera Capture',
    detail:
      'Dual-channel wireless systems, calibrated conference acoustics, and synchronized multi-camera recording with safety backups.',
  },
  {
    index: '03',
    title: 'Organized Post-Production Handoff',
    detail:
      'Consistent color grading, broadcast audio loudness mastering, and structured asset delivery tailored to web, print, and press.',
  },
];

export function TeamTestimonialsSection() {
  const { team, testimonials } = useCms();

  // Only publish genuinely authorized client testimonials; withhold unverified starter samples
  const verifiedTestimonials = testimonials.filter(
    (t) => t.published !== false && !isSampleTestimonial(t)
  );

  return (
    <>
      {/* Our Team */}
      <ScrollColorSection
        id="team"
        fromBg="#FFFFFF"
        toBg="#F8F7F4"
        darkFromBg="#18181B"
        darkToBg="#0E0E10"
        className="py-20 lg:py-28 border-b border-[var(--studio-border)]"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <Reveal className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-14">
            <div className="max-w-2xl space-y-3">
              <p className="text-xs font-mono uppercase tracking-[0.18em] text-[var(--studio-bronze)]">
                Our Team
              </p>
              <h2 className="font-editorial text-3xl sm:text-4xl font-semibold text-[var(--studio-ink)]">
                Specialists Behind the Lens &amp; Console
              </h2>
            </div>
            <p className="text-sm text-[var(--studio-ink-muted)] max-w-md leading-relaxed">
              Creative directors, cinematographers, and live audio engineers coordinating every studio
              session and event production.
            </p>
          </Reveal>

          <StaggerGroup
            staggerDelay={0.08}
            className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8 items-stretch"
          >
            {team.map((member) => {
              const showInstagram = isConfiguredSocialUrl(member.instagramUrl);
              const showLinkedIn = isConfiguredSocialUrl(member.linkedinUrl);
              const showTwitter = isConfiguredSocialUrl(member.twitterUrl);
              const hasAnySocial = showInstagram || showLinkedIn || showTwitter;

              return (
                <StaggerItem key={member.id} className="flex">
                  <article className="card-studio w-full bg-[var(--studio-surface)] border border-[var(--studio-border)] hover:border-[var(--studio-border-strong)] flex flex-col justify-between group">
                    <div>
                      <div
                        className={`${getAspectClassForOrientation(
                          member.framing?.orientation,
                          'aspect-square'
                        )} overflow-hidden bg-[var(--studio-surface-warm)]`}
                      >
                        <MediaFrame
                          src={member.imageUrl}
                          alt={member.altText || member.name}
                          framing={member.framing}
                          lazy
                          imageVariant="thumb"
                          sizes="(max-width: 768px) 100vw, (max-width: 1024px) 50vw, 33vw"
                          width={640}
                          height={640}
                          className="w-full h-full"
                          imgClassName="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-500 ease-out"
                        />
                      </div>
                      <div className="p-6 space-y-2.5">
                        <h3 className="font-editorial text-xl font-semibold text-[var(--studio-ink)]">
                          {member.name}
                        </h3>
                        <p className="text-xs font-mono uppercase tracking-wider text-[var(--studio-bronze)]">
                          {member.role}
                        </p>
                        <p className="text-sm text-[var(--studio-ink-muted)] leading-relaxed pt-1">{member.bio}</p>
                      </div>
                    </div>

                    {hasAnySocial && (
                      <div className="px-6 py-4 border-t border-[var(--studio-border)] flex flex-wrap items-center gap-5 text-xs font-medium text-[var(--studio-ink-secondary)]">
                        {showInstagram && (
                          <a
                            href={member.instagramUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="group/soc inline-flex items-center gap-1 hover:text-[var(--studio-bronze)] transition-colors duration-200"
                          >
                            <span>Instagram</span>
                            <ExternalLink className="w-3 h-3 btn-icon-up-right" />
                          </a>
                        )}
                        {showLinkedIn && (
                          <a
                            href={member.linkedinUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="group/soc inline-flex items-center gap-1 hover:text-[var(--studio-bronze)] transition-colors duration-200"
                          >
                            <span>LinkedIn</span>
                            <ExternalLink className="w-3 h-3 btn-icon-up-right" />
                          </a>
                        )}
                        {showTwitter && (
                          <a
                            href={member.twitterUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="group/soc inline-flex items-center gap-1 hover:text-[var(--studio-bronze)] transition-colors duration-200"
                          >
                            <span>X / Twitter</span>
                            <ExternalLink className="w-3 h-3 btn-icon-up-right" />
                          </a>
                        )}
                      </div>
                    )}
                  </article>
                </StaggerItem>
              );
            })}
          </StaggerGroup>
        </div>
      </ScrollColorSection>

      {/* Verified Client Testimonials or Production Quality Commitments */}
      {verifiedTestimonials.length > 0 ? (
        <ScrollColorSection
          id="testimonials"
          fromBg="#F8F7F4"
          toBg="#FFFFFF"
          className="py-20 lg:py-24"
        >
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <Reveal className="max-w-2xl space-y-3 mb-12">
              <p className="text-xs font-mono uppercase tracking-[0.18em] text-[var(--studio-bronze)]">
                Client Endorsements
              </p>
              <h2 className="font-editorial text-3xl sm:text-4xl font-semibold text-[var(--studio-ink)]">
                Trusted by Organizers &amp; Creative Teams
              </h2>
            </Reveal>

            <StaggerGroup staggerDelay={0.08} className="grid grid-cols-1 md:grid-cols-3 gap-6 items-stretch">
              {verifiedTestimonials.map((item) => (
                <StaggerItem key={item.id} className="flex">
                  <blockquote className="card-studio w-full bg-[var(--studio-surface-muted)] border border-[var(--studio-border)] p-6 sm:p-8 flex flex-col justify-between space-y-6">
                    <div className="space-y-4">
                      <Quote className="w-5 h-5 text-[var(--studio-bronze)]" />
                      <p className="text-sm sm:text-base text-[var(--studio-ink)] leading-relaxed">
                        “{item.quote}”
                      </p>
                    </div>

                    <div className="border-t border-[var(--studio-border)] pt-4 space-y-1">
                      <p className="text-sm font-semibold text-[var(--studio-ink)]">{item.clientName}</p>
                      <p className="text-xs text-[var(--studio-ink-muted)]">
                        {[item.role, item.organization].filter(Boolean).join(' · ')}
                      </p>
                      {item.outcome && (
                        <p className="text-xs font-mono text-[var(--studio-bronze)] pt-1">{item.outcome}</p>
                      )}
                    </div>
                  </blockquote>
                </StaggerItem>
              ))}
            </StaggerGroup>
          </div>
        </ScrollColorSection>
      ) : (
        <ScrollColorSection
          id="standards"
          fromBg="#F8F7F4"
          toBg="#FFFFFF"
          className="py-16 lg:py-20"
        >
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <Reveal className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-10">
              <div className="max-w-2xl space-y-2.5">
                <p className="text-xs font-mono uppercase tracking-[0.18em] text-[var(--studio-bronze)]">
                  Production Standards
                </p>
                <h2 className="font-editorial text-2xl sm:text-3xl font-semibold text-[var(--studio-ink)]">
                  How Amani Studio Protects Every Deliverable
                </h2>
              </div>
              <p className="text-xs text-[var(--studio-ink-subtle)] max-w-sm">
                Every studio booking follows clear pre-production checks, redundant technical capture,
                and documented handoff schedules.
              </p>
            </Reveal>

            <StaggerGroup staggerDelay={0.07} className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {EXECUTION_STANDARDS.map((std) => (
                <StaggerItem key={std.index} className="flex">
                  <div className="w-full bg-[var(--studio-surface-muted)] border border-[var(--studio-border)] p-6 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-xs text-[var(--studio-bronze)] tabular-nums">
                        {std.index}.
                      </span>
                      <Check className="w-4 h-4 text-[var(--studio-bronze)]" />
                    </div>
                    <h3 className="text-base font-semibold text-[var(--studio-ink)]">{std.title}</h3>
                    <p className="text-sm text-[var(--studio-ink-muted)] leading-relaxed">{std.detail}</p>
                  </div>
                </StaggerItem>
              ))}
            </StaggerGroup>
          </div>
        </ScrollColorSection>
      )}
    </>
  );
}
