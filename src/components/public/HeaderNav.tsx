import React, { useEffect, useState } from 'react';
import { ArrowRight, Menu, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useCms } from '../../context/CmsContext';
import { useVerifiedMediaUrl } from '../../hooks/useVerifiedMediaUrl';
import { getOptimizedImageSources } from '../../lib/imageOptimization';
import { getMediaObjectStyle, normalizeMediaFraming } from '../../lib/mediaFraming';
import { STUDIO_EASE } from '../MotionPrimitives';
import { GoogleTranslator } from '../GoogleTranslator';
import { ThemeToggle } from '../ThemeToggle';

function getBrandInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'AS';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ''}${parts[1][0] ?? ''}`.toUpperCase();
}

export function HeaderNav() {
  const { settings } = useCms();
  const [scrolled, setScrolled] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [announcementDismissed, setAnnouncementDismissed] = useState(false);
  const [activeSection, setActiveSection] = useState('home');
  const {
    resolvedUrl: verifiedLogoUrl,
    hasError: logoError,
    markLoaded: markLogoLoaded,
    markFailed: markLogoFailed,
  } = useVerifiedMediaUrl(settings.logoUrl, 'image', { deferUntilError: true });
  const optimizedLogo = getOptimizedImageSources(verifiedLogoUrl, 'logo');
  const headerLogoSrc = optimizedLogo.webpSrc || optimizedLogo.fallbackSrc;
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    if (!mobileOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileOpen]);

  const visibleLinks = (settings.navLinks || [])
    .filter((n) => n.visible && n.href !== '/admin' && !n.href.startsWith('/admin/'))
    .slice(0, 6);

  // Track active section in viewport for smooth underline indicator (attached after initial paint)
  useEffect(() => {
    if (location.pathname !== '/') {
      setActiveSection('');
      return;
    }

    let observer: IntersectionObserver | null = null;
    const attachTimer = window.setTimeout(() => {
      const sectionIds = [
        'home',
        'about',
        'services',
        'offers',
        'products',
        'gallery',
        'booking',
        'team',
        'contact',
      ];
      const elements = sectionIds
        .map((id) => document.getElementById(id))
        .filter((el): el is HTMLElement => Boolean(el));

      if (elements.length === 0) return;

      observer = new IntersectionObserver(
        (entries) => {
          const visible = entries
            .filter((entry) => entry.isIntersecting)
            .sort((a, b) => b.intersectionRatio - a.intersectionRatio);
          if (visible[0]?.target?.id) {
            setActiveSection(visible[0].target.id);
          }
        },
        {
          rootMargin: '-32% 0px -52% 0px',
          threshold: [0.05, 0.25, 0.5],
        }
      );

      elements.forEach((el) => observer!.observe(el));
    }, 450);

    return () => {
      window.clearTimeout(attachTimer);
      if (observer) observer.disconnect();
    };
  }, [location.pathname, visibleLinks.length]);

  const handleNavClick = (e: React.MouseEvent<HTMLAnchorElement>, href: string) => {
    setMobileOpen(false);
    if (href.startsWith('/#') || href.startsWith('#')) {
      e.preventDefault();
      const targetId = href.replace(/^\/?#/, '');
      setActiveSection(targetId);
      if (location.pathname !== '/') {
        navigate(`/#${targetId}`);
      } else {
        document.getElementById(targetId)?.scrollIntoView({ behavior: 'smooth' });
      }
    }
  };

  const isLinkActive = (href: string) => {
    if (href.startsWith('/') && !href.startsWith('/#')) {
      return location.pathname === href;
    }
    if (location.pathname !== '/') return false;
    const id = href.replace(/^\/?#/, '');
    if (id === 'services' && activeSection === 'offers') return false;
    return activeSection === id;
  };

  return (
    <div className="sticky top-0 z-40">
      <AnimatePresence initial={false}>
        {settings.announcementEnabled && settings.announcementText && !announcementDismissed && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.28, ease: STUDIO_EASE }}
            className="overflow-hidden bg-[#141413] text-[#F5F4F0] text-[11px] sm:text-xs border-b border-white/10"
          >
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-1.5 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3 min-w-0">
                <p className="truncate tracking-wide text-[#E7E5E4]">{settings.announcementText}</p>
                {settings.announcementLinkText && settings.announcementLinkHref && (
                  <a
                    href={settings.announcementLinkHref}
                    onClick={(e) => handleNavClick(e, settings.announcementLinkHref)}
                    className="text-[#F59E0B] hover:text-[#FBBF24] underline underline-offset-4 font-medium whitespace-nowrap shrink-0 transition-colors duration-200"
                  >
                    {settings.announcementLinkText}
                  </a>
                )}
              </div>
              <button
                type="button"
                onClick={() => setAnnouncementDismissed(true)}
                aria-label="Dismiss announcement"
                className="text-[#A8A29E] hover:text-white p-1 shrink-0 cursor-pointer transition-colors duration-200"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <header
        className={`transition-all duration-300 border-b ${
          scrolled
            ? 'bg-[var(--studio-canvas-95)] backdrop-blur-md border-[var(--studio-border-strong)] shadow-[0_8px_28px_-18px_var(--studio-header-shadow)]'
            : 'bg-[var(--studio-canvas-98)] border-[var(--studio-border)]'
        }`}
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 md:h-[74px] flex items-center justify-between gap-4 lg:gap-8">
          {/* Zone 1: Circular Logo + Studio Wordmark */}
          <Link
            to="/"
            onClick={() => {
              setMobileOpen(false);
              if (location.pathname === '/') {
                setActiveSection('home');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }
            }}
            className="flex items-center gap-3 whitespace-nowrap shrink-0 transition-opacity duration-200 hover:opacity-85"
          >
            <span
              className={`w-10 h-10 md:w-11 md:h-11 rounded-full overflow-hidden shrink-0 flex items-center justify-center border transition-colors duration-200 ${
                verifiedLogoUrl && !logoError
                  ? 'border-[var(--studio-border-strong)] bg-white'
                  : 'border-[var(--studio-border-strong)] bg-[var(--studio-surface-warm)]'
              }`}
              aria-hidden={!verifiedLogoUrl || logoError}
            >
              {headerLogoSrc && !logoError ? (
                <img
                  src={headerLogoSrc}
                  alt={`${settings.companyName || 'Amani Studio'} logo`}
                  width={44}
                  height={44}
                  loading="eager"
                  decoding="sync"
                  fetchPriority="high"
                  referrerPolicy="no-referrer"
                  onLoad={markLogoLoaded}
                  onError={markLogoFailed}
                  style={getMediaObjectStyle(settings.logoFraming)}
                  className={`w-full h-full ${
                    normalizeMediaFraming(settings.logoFraming).fitMode === 'contain'
                      ? 'object-contain'
                      : 'object-cover'
                  }`}
                />
              ) : (
                <span className="notranslate font-editorial text-sm md:text-base font-semibold tracking-tight text-[var(--studio-ink)]">
                  {getBrandInitials(settings.companyName || 'Amani Studio')}
                </span>
              )}
            </span>
            <span className="font-editorial text-lg sm:text-xl md:text-2xl font-semibold tracking-tight text-[var(--studio-ink)] truncate">
              {settings.companyName || 'Amani Studio'}
            </span>
          </Link>

          {/* Zone 2: Clean Single-Line Navigation Links */}
          <nav aria-label="Primary Navigation" className="hidden lg:flex items-center gap-6 xl:gap-8">
            {visibleLinks.map((item) => {
              const active = isLinkActive(item.href);
              const linkClass = `relative py-1.5 text-sm font-medium transition-colors duration-200 whitespace-nowrap shrink-0 group ${
                active ? 'text-[var(--studio-ink)]' : 'text-[var(--studio-ink-secondary)] hover:text-[var(--studio-ink)]'
              }`;

              const underline = active ? (
                <span className="absolute inset-x-0 -bottom-0.5 h-[2px] bg-[var(--studio-bronze)] origin-left scale-x-100 transition-transform duration-200 ease-out" />
              ) : (
                <span className="absolute inset-x-0 -bottom-0.5 h-[1.5px] bg-[var(--studio-ink)]/70 origin-left scale-x-0 group-hover:scale-x-100 transition-transform duration-300 ease-out" />
              );

              return item.href.startsWith('/') && !item.href.startsWith('/#') ? (
                <Link
                  key={item.id}
                  to={item.href}
                  aria-current={active ? 'page' : undefined}
                  className={linkClass}
                >
                  <span>{item.label}</span>
                  {underline}
                </Link>
              ) : (
                <a
                  key={item.id}
                  href={item.href}
                  onClick={(e) => handleNavClick(e, item.href)}
                  aria-current={active ? 'location' : undefined}
                  className={linkClass}
                >
                  <span>{item.label}</span>
                  {underline}
                </a>
              );
            })}
          </nav>

          {/* Zone 3: Primary Conversion Action + Translator + Top-Right Theme Toggle + Mobile Drawer Toggle */}
          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            <a
              href="/#booking"
              onClick={(e) => handleNavClick(e, '/#booking')}
              className="btn-studio group hidden sm:inline-flex items-center gap-2 px-4 sm:px-5 py-2.5 bg-[var(--studio-primary-bg)] hover:bg-[#B45309] text-[var(--studio-primary-text)] hover:text-white text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0"
            >
              <span>Book Us</span>
              <ArrowRight className="w-3.5 h-3.5 btn-icon-right" />
            </a>

            <GoogleTranslator />

            <ThemeToggle />

            <button
              type="button"
              onClick={() => setMobileOpen((prev) => !prev)}
              aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileOpen}
              aria-controls="mobile-primary-nav"
              className="btn-studio lg:hidden w-10 h-10 flex items-center justify-center text-[var(--studio-ink)] border border-[var(--studio-border-strong)] bg-[var(--studio-surface)] hover:bg-[var(--studio-surface-warm)] cursor-pointer"
            >
              <AnimatePresence mode="wait" initial={false}>
                <motion.span
                  key={mobileOpen ? 'close' : 'menu'}
                  initial={{ opacity: 0, rotate: -45, scale: 0.85 }}
                  animate={{ opacity: 1, rotate: 0, scale: 1 }}
                  exit={{ opacity: 0, rotate: 45, scale: 0.85 }}
                  transition={{ duration: 0.18, ease: STUDIO_EASE }}
                  className="block"
                >
                  {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
                </motion.span>
              </AnimatePresence>
            </button>
          </div>
        </div>

        <AnimatePresence initial={false}>
          {mobileOpen && (
            <motion.div
              id="mobile-primary-nav"
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.28, ease: STUDIO_EASE }}
              className="lg:hidden overflow-hidden border-t border-[var(--studio-border)] bg-[var(--studio-canvas)]"
            >
              <nav aria-label="Mobile Navigation" className="px-4 sm:px-6 py-4 flex flex-col divide-y divide-[var(--studio-border)]">
                {visibleLinks.map((item, idx) => {
                  const active = isLinkActive(item.href);
                  const cls = `flex items-center justify-between py-3.5 text-base font-medium transition-colors ${
                    active ? 'text-[var(--studio-bronze)]' : 'text-[var(--studio-ink)] hover:text-[var(--studio-bronze)]'
                  }`;
                  return (
                    <motion.div
                      key={item.id}
                      initial={{ opacity: 0, x: -8 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ duration: 0.22, delay: idx * 0.03, ease: STUDIO_EASE }}
                    >
                      {item.href.startsWith('/') && !item.href.startsWith('/#') ? (
                        <Link to={item.href} onClick={() => setMobileOpen(false)} className={cls}>
                          <span>{item.label}</span>
                        </Link>
                      ) : (
                        <a href={item.href} onClick={(e) => handleNavClick(e, item.href)} className={cls}>
                          <span>{item.label}</span>
                        </a>
                      )}
                    </motion.div>
                  );
                })}
                <div className="pt-4 space-y-3">
                  <GoogleTranslator showLabel fullWidth align="left" />
                  <a
                    href="/#booking"
                    onClick={(e) => handleNavClick(e, '/#booking')}
                    className="w-full py-3 px-4 bg-[#B45309] hover:bg-[#92400E] text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
                  >
                    <span>Book a Consultation</span>
                    <ArrowRight className="w-4 h-4" />
                  </a>
                </div>
              </nav>
            </motion.div>
          )}
        </AnimatePresence>
      </header>
    </div>
  );
}
