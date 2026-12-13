import React, { useEffect } from 'react';
import { ArrowLeft } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Reveal } from '../components/MotionPrimitives';
import { SeoHeadSync } from '../components/SeoHeadSync';
import { ContactFooterSection } from '../components/public/ContactFooterSection';
import { HeaderNav } from '../components/public/HeaderNav';
import { useCms } from '../context/CmsContext';

interface LegalPageProps {
  type: 'privacy' | 'terms';
}

export function LegalPage({ type }: LegalPageProps) {
  const { settings } = useCms();

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [type]);

  const title = type === 'privacy' ? 'Privacy Policy' : 'Terms and Conditions';
  const content = type === 'privacy' ? settings.privacyPolicyContent : settings.termsContent;

  return (
    <div className="min-h-screen bg-[var(--studio-canvas)] text-[var(--studio-ink)]">
      <SeoHeadSync
        title={`${title} | ${settings.companyName}`}
        description={`${title} for ${settings.companyName}.`}
        faviconUrl={settings.faviconUrl}
      />
      <HeaderNav />

      <main className="py-16 lg:py-24">
        <Reveal immediate className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
          <Link
            to="/"
            className="group inline-flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-[var(--studio-bronze)] hover:underline"
          >
            <ArrowLeft className="w-3.5 h-3.5 btn-icon-left" />
            <span>Back to {settings.companyName}</span>
          </Link>

          <h1 className="font-editorial text-3xl sm:text-4xl font-semibold text-[var(--studio-ink)]">
            {title}
          </h1>

          <div className="bg-[var(--studio-surface)] border border-[var(--studio-border)] p-8 text-base text-[var(--studio-ink-secondary)] leading-relaxed whitespace-pre-line">
            {content}
          </div>
        </Reveal>
      </main>

      <ContactFooterSection />
    </div>
  );
}
