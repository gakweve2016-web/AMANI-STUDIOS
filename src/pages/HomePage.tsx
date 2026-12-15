import React, { Suspense, lazy, useEffect } from 'react';
import { useReducedMotion } from 'motion/react';
import { useLocation } from 'react-router-dom';
import { SectionTransitionBridge } from '../components/MotionPrimitives';
import { SeoHeadSync } from '../components/SeoHeadSync';
import { HeaderNav } from '../components/public/HeaderNav';
import { HeroCarousel } from '../components/public/HeroCarousel';
import { useCms } from '../context/CmsContext';

const AboutSocialSection = lazy(() =>
  import('../components/public/AboutSocialSection').then((m) => ({
    default: m.AboutSocialSection,
  }))
);
const ServicesSection = lazy(() =>
  import('../components/public/ServicesSection').then((m) => ({
    default: m.ServicesSection,
  }))
);
const OffersSection = lazy(() =>
  import('../components/public/OffersSection').then((m) => ({
    default: m.OffersSection,
  }))
);
const ProductsSection = lazy(() =>
  import('../components/public/ProductsSection').then((m) => ({
    default: m.ProductsSection,
  }))
);
const GallerySection = lazy(() =>
  import('../components/public/GallerySection').then((m) => ({
    default: m.GallerySection,
  }))
);
const BookingSection = lazy(() =>
  import('../components/public/BookingSection').then((m) => ({
    default: m.BookingSection,
  }))
);
const TeamTestimonialsSection = lazy(() =>
  import('../components/public/TeamTestimonialsSection').then((m) => ({
    default: m.TeamTestimonialsSection,
  }))
);
const ContactFooterSection = lazy(() =>
  import('../components/public/ContactFooterSection').then((m) => ({
    default: m.ContactFooterSection,
  }))
);

function SectionSkeleton({
  id,
  className = 'min-h-[420px] bg-[var(--studio-canvas)]',
}: {
  id?: string;
  className?: string;
}) {
  return <section id={id} aria-hidden="true" className={className} />;
}

export function HomePage() {
  const { settings } = useCms();
  const location = useLocation();
  const prefersReducedMotion = useReducedMotion();

  useEffect(() => {
    if (!location.hash) return;
    const targetId = location.hash.replace(/^#/, '');
    const frame = window.requestAnimationFrame(() => {
      document.getElementById(targetId)?.scrollIntoView({
        behavior: prefersReducedMotion ? 'auto' : 'smooth',
      });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [location.hash, prefersReducedMotion]);

  return (
    <div className="min-h-screen bg-[var(--studio-canvas)] text-[var(--studio-ink)]">
      <SeoHeadSync
        title={settings.seoTitle || `${settings.companyName} — Creative Media Production`}
        description={settings.seoDescription || settings.aboutDescription}
        ogImage={settings.ogImageUrl}
        keywords={settings.seoKeywords}
        faviconUrl={settings.faviconUrl}
      />
      <HeaderNav />
      <main>
        <HeroCarousel />
        <SectionTransitionBridge
          fromColor="#0E0E10"
          toColor="#F8F7F4"
          darkFromColor="#0E0E10"
          darkToColor="#0E0E10"
          heightClass="h-14 sm:h-20"
        />
        <Suspense
          fallback={
            <SectionSkeleton
              id="about"
              className="min-h-[540px] bg-[#F8F7F4] dark:bg-[var(--studio-canvas)]"
            />
          }
        >
          <AboutSocialSection />
        </Suspense>
        <Suspense
          fallback={
            <SectionSkeleton
              id="services"
              className="min-h-[620px] bg-[#F8F7F4] dark:bg-[var(--studio-canvas)]"
            />
          }
        >
          <ServicesSection />
        </Suspense>
        <Suspense
          fallback={
            <SectionSkeleton
              id="offers"
              className="min-h-[420px] bg-[#EFECE6] dark:bg-[var(--studio-canvas)]"
            />
          }
        >
          <OffersSection />
        </Suspense>
        <Suspense
          fallback={
            <SectionSkeleton
              id="products"
              className="min-h-[480px] bg-[#F8F7F4] dark:bg-[var(--studio-canvas)]"
            />
          }
        >
          <ProductsSection />
        </Suspense>
        <SectionTransitionBridge
          fromColor="#EFECE6"
          toColor="#0E0E10"
          darkFromColor="#141417"
          darkToColor="#0E0E10"
          heightClass="h-16 sm:h-24"
        />
        <Suspense fallback={<SectionSkeleton id="gallery" className="min-h-[640px] bg-[#0E0E10]" />}>
          <GallerySection />
        </Suspense>
        <SectionTransitionBridge
          fromColor="#0E0E10"
          toColor="#FFFFFF"
          darkFromColor="#0E0E10"
          darkToColor="#18181B"
          heightClass="h-20 sm:h-28"
        />
        <Suspense
          fallback={
            <SectionSkeleton
              id="booking"
              className="min-h-[640px] bg-white dark:bg-[#18181B]"
            />
          }
        >
          <BookingSection />
        </Suspense>
        <Suspense
          fallback={
            <SectionSkeleton
              id="team"
              className="min-h-[520px] bg-white dark:bg-[#18181B]"
            />
          }
        >
          <TeamTestimonialsSection />
        </Suspense>
        <SectionTransitionBridge
          fromColor="#FFFFFF"
          toColor="#0E0E10"
          darkFromColor="#18181B"
          darkToColor="#09090B"
          heightClass="h-14 sm:h-20"
        />
      </main>
      <Suspense fallback={<footer id="contact" aria-hidden="true" className="min-h-[340px] bg-[#0E0E10]" />}>
        <ContactFooterSection />
      </Suspense>
    </div>
  );
}
