import React from 'react';
import { ArrowLeft } from 'lucide-react';
import { Link } from 'react-router-dom';
import { SeoHeadSync } from '../components/SeoHeadSync';
import { HeaderNav } from '../components/public/HeaderNav';
import { useCms } from '../context/CmsContext';

export function NotFoundPage() {
  const { settings } = useCms();

  return (
    <div className="min-h-screen bg-[var(--studio-canvas)] text-[var(--studio-ink)] flex flex-col">
      <SeoHeadSync
        title={`404 — Page Not Found | ${settings.companyName}`}
        description="The requested page could not be found."
        faviconUrl={settings.faviconUrl}
        noindex
      />
      <HeaderNav />

      <main className="flex-1 flex items-center justify-center px-4 py-20">
        <div className="max-w-lg w-full bg-[var(--studio-surface)] border border-[var(--studio-border)] p-8 sm:p-12 text-center space-y-5">
          <p className="font-mono text-xs uppercase tracking-[0.2em] text-[var(--studio-bronze)]">Error 404</p>
          <h1 className="font-editorial text-3xl sm:text-4xl font-semibold text-[var(--studio-ink)]">
            Page Not Found
          </h1>
          <p className="text-sm sm:text-base text-[var(--studio-ink-muted)] leading-relaxed">
            The page or service route you requested does not exist or may have been updated in our
            studio catalog.
          </p>
          <div className="pt-2 flex flex-wrap justify-center gap-3">
            <Link
              to="/"
              className="inline-flex items-center gap-2 px-6 py-3 bg-[var(--studio-primary-bg)] hover:bg-[var(--studio-primary-hover)] text-[var(--studio-primary-text)] text-sm font-medium transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Return Home</span>
            </Link>
            <Link
              to="/#services"
              className="px-6 py-3 border border-[var(--studio-border-strong)] hover:bg-[var(--studio-surface-warm)] text-sm font-medium transition-colors"
            >
              Browse Services
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}
