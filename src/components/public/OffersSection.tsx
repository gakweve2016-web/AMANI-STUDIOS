import React from 'react';
import { ArrowRight, Calendar } from 'lucide-react';
import { useCms } from '../../context/CmsContext';
import { getAspectClassForOrientation } from '../../lib/mediaFraming';
import { formatCurrency } from '../../lib/validation';
import { MediaFrame } from '../MediaFrame';
import { Reveal, ScrollColorSection, StaggerGroup, StaggerItem } from '../MotionPrimitives';

export function OffersSection() {
  const { offers, settings, setPreselectedService } = useCms();

  const today = new Date().toISOString().split('T')[0];
  const visibleOffers = offers.filter((o) => {
    if (!o.published) return false;
    if (o.expiresAt && o.expiresAt < today) return false;
    return true;
  });

  if (visibleOffers.length === 0) return null;

  const handleSelectOffer = (offerTitle: string) => {
    setPreselectedService(`Promotional Offer: ${offerTitle}`);
    document.getElementById('booking')?.scrollIntoView({ behavior: 'smooth' });
  };

  return (
    <ScrollColorSection
      id="offers"
      fromBg="#EFECE6"
      toBg="#F8F7F4"
      className="py-20 lg:py-28 border-b border-[var(--studio-border)]"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <Reveal className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-14">
          <div className="max-w-2xl space-y-3">
            <p className="text-xs font-mono uppercase tracking-[0.18em] text-[var(--studio-bronze)]">
              Production Packages &amp; Rates
            </p>
            <h2 className="font-editorial text-3xl sm:text-4xl font-semibold text-[var(--studio-ink)]">
              Bundled Studio &amp; Event Packages
            </h2>
          </div>
          <p className="text-sm text-[var(--studio-ink-muted)] max-w-md leading-relaxed">
            Pre-scoped production packages pairing studio crew, calibrated equipment, and post-production
            deliverables in {settings.currencyCode}.
          </p>
        </Reveal>

        <StaggerGroup
          staggerDelay={0.08}
          className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 items-stretch"
        >
          {visibleOffers.map((offer) => {
            const calculatedDiscount =
              offer.discountPercent > 0
                ? offer.discountPercent
                : offer.originalPrice > offer.discountedPrice && offer.originalPrice > 0
                  ? Math.round(
                      ((offer.originalPrice - offer.discountedPrice) / offer.originalPrice) * 100
                    )
                  : 0;

            const isDemoOffer = /^demonstration offer:/i.test((offer.description || '').trim());
            const cleanDescription = offer.description
              .replace(/^demonstration offer:\s*/i, '')
              .trim();

            return (
              <StaggerItem key={offer.id} className="flex">
                <article className="card-studio w-full bg-[var(--studio-surface)] border border-[var(--studio-border)] hover:border-[var(--studio-border-strong)] flex flex-col justify-between group">
                  <div>
                    <div
                      className={`${getAspectClassForOrientation(
                        offer.framing?.orientation,
                        'aspect-[4/3]'
                      )} overflow-hidden bg-[#141413]`}
                    >
                      <MediaFrame
                        src={offer.imageUrl}
                        alt={offer.altText || offer.title}
                        framing={offer.framing}
                        lazy
                        imageVariant="card"
                        sizes="(max-width: 768px) 100vw, (max-width: 1024px) 50vw, 33vw"
                        width={640}
                        height={480}
                        className="w-full h-full"
                        imgClassName="w-full h-full object-cover group-hover:scale-[1.04] transition-transform duration-500 ease-out"
                      />
                    </div>

                    <div className="p-6 space-y-3.5">
                      <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-[var(--studio-ink-subtle)] tabular-nums">
                        {isDemoOffer ? (
                          <span className="text-[var(--studio-ink-muted)]">Sample Package Guide</span>
                        ) : calculatedDiscount > 0 ? (
                          <span className="text-[var(--studio-bronze)] font-semibold">
                            Save {calculatedDiscount}%
                          </span>
                        ) : (
                          <span>Studio Package</span>
                        )}
                        {offer.expiresAt && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-1">
                              <Calendar className="w-3.5 h-3.5" />
                              Valid until {offer.expiresAt}
                            </span>
                          </>
                        )}
                      </div>

                      <h3 className="font-editorial text-xl font-semibold text-[var(--studio-ink)] leading-snug">
                        {offer.title}
                      </h3>

                      <p className="text-sm text-[var(--studio-ink-muted)] leading-relaxed">{cleanDescription}</p>
                    </div>
                  </div>

                  <div className="px-6 py-5 border-t border-[var(--studio-border)] space-y-4 bg-[var(--studio-surface-muted-50)]">
                    <div className="flex items-baseline justify-between gap-3">
                      <div>
                        <span className="block text-[11px] font-mono uppercase tracking-wider text-[var(--studio-ink-subtle)]">
                          Package Rate
                        </span>
                        <span className="font-mono text-xl font-semibold text-[var(--studio-ink)] tabular-nums">
                          {formatCurrency(
                            offer.discountedPrice,
                            settings.currencyCode,
                            settings.currencySymbol
                          )}
                        </span>
                      </div>
                      {offer.originalPrice > offer.discountedPrice && (
                        <div className="text-right">
                          <span className="block text-[11px] font-mono uppercase tracking-wider text-[var(--studio-ink-subtle)]">
                            Standard
                          </span>
                          <span className="font-mono text-sm text-[var(--studio-ink-subtle)] line-through tabular-nums">
                            {formatCurrency(
                              offer.originalPrice,
                              settings.currencyCode,
                              settings.currencySymbol
                            )}
                          </span>
                        </div>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => handleSelectOffer(offer.title)}
                      className="btn-studio group/btn w-full px-5 py-2.5 bg-[var(--studio-primary-bg)] hover:bg-[#B45309] text-[var(--studio-primary-text)] hover:text-white text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <span>{offer.ctaText || 'Request This Package'}</span>
                      <ArrowRight className="w-4 h-4 btn-icon-right" />
                    </button>
                  </div>
                </article>
              </StaggerItem>
            );
          })}
        </StaggerGroup>
      </div>
    </ScrollColorSection>
  );
}
