import React, { useEffect } from 'react';
import { useReducedMotion } from 'motion/react';
import { useLocation } from 'react-router-dom';
import { SectionTransitionBridge } from '../components/MotionPrimitives';
import { SeoHeadSync } from '../components/SeoHeadSync';
import { AboutSocialSection } from '../components/public/AboutSocialSection';
import { BookingSection } from '../components/public/BookingSection';
import { ContactFooterSection } from '../components/public/ContactFooterSection';
import { GallerySection } from '../components/public/GallerySection';
import { HeaderNav } from '../components/public/HeaderNav';
import { HeroCarousel } from '../components/public/HeroCarousel';
import { OffersSection } from '../components/public/OffersSection';
import { ProductsSection } from '../components/public/ProductsSection';
import { ServicesSection } from '../components/public/ServicesSection';
import { TeamTestimonialsSection } from '../components/public/TeamTestimonialsSection';
import { useCms } from '../context/CmsContext';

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
        <AboutSocialSection />
        <ServicesSection />
        <OffersSection />
        <ProductsSection />
        <SectionTransitionBridge
          fromColor="#EFECE6"
          toColor="#0E0E10"
          darkFromColor="#141417"
          darkToColor="#0E0E10"
          heightClass="h-16 sm:h-24"
        />
        <GallerySection />
        <SectionTransitionBridge
          fromColor="#0E0E10"
          toColor="#FFFFFF"
          darkFromColor="#0E0E10"
          darkToColor="#18181B"
          heightClass="h-20 sm:h-28"
        />
        <BookingSection />
        <TeamTestimonialsSection />
        <SectionTransitionBridge
          fromColor="#FFFFFF"
          toColor="#0E0E10"
          darkFromColor="#18181B"
          darkToColor="#09090B"
          heightClass="h-14 sm:h-20"
        />
      </main>
      <ContactFooterSection />
    </div>
  );
}
