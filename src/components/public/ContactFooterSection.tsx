import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowUp,
  ExternalLink,
  Loader2,
  MessageCircle,
} from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Link } from 'react-router-dom';
import { useCms } from '../../context/CmsContext';
import { useVerifiedMediaUrl } from '../../hooks/useVerifiedMediaUrl';
import { handleFirestoreError, OperationType } from '../../lib/firebase';
import { obtainFormToken, postProtectedFormJson } from '../../lib/formToken';
import { getMediaObjectStyle, normalizeMediaFraming } from '../../lib/mediaFraming';
import {
  resolveStudioEmail,
  resolveStudioPhone,
} from '../../lib/studioIdentity';
import {
  clampString,
  FIELD_LIMITS,
  isConfiguredContactValue,
  isConfiguredSocialUrl,
  isValidEmail,
} from '../../lib/validation';
import { Reveal, STUDIO_EASE } from '../MotionPrimitives';

export function ContactFooterSection() {
  const { settings } = useCms();
  const prefersReduced = useReducedMotion();
  const nSubmittingRef = useRef(false);

  // Newsletter State
  const [nEmail, setNEmail] = useState('');
  const [nName, setNName] = useState('');
  const [nConsent, setNConsent] = useState(false);
  const [nHoneypot, setNHoneypot] = useState('');
  const [nSubmitting, setNSubmitting] = useState(false);
  const [nError, setNError] = useState('');
  const [nSuccess, setNSuccess] = useState(false);

  // Back to top visibility & footer logo verification
  const [showTop, setShowTop] = useState(false);
  const {
    resolvedUrl: verifiedLogoUrl,
    hasError: logoError,
    markLoaded: markLogoLoaded,
    markFailed: markLogoFailed,
  } = useVerifiedMediaUrl(settings.logoUrl, 'image', { deferUntilError: true });

  useEffect(() => {
    const onScroll = () => setShowTop(window.scrollY > 500);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const handleNewsletterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (nSubmittingRef.current) return;

    setNError('');
    setNSuccess(false);

    if (nHoneypot.trim() !== '') {
      setNError('Submission rejected.');
      return;
    }

    const email = clampString(nEmail, FIELD_LIMITS.emailMax);
    const name = clampString(nName, FIELD_LIMITS.fullNameMax);

    if (!isValidEmail(email)) {
      setNError('Please enter a valid email address.');
      return;
    }
    if (!nConsent) {
      setNError('Please confirm your consent to receive studio updates.');
      return;
    }

    nSubmittingRef.current = true;
    setNSubmitting(true);
    try {
      try {
        const [{ addDoc, collection, serverTimestamp }, { getFirebaseDb }] = await Promise.all([
          import('firebase/firestore'),
          import('../../lib/firebase'),
        ]);
        const db = await getFirebaseDb();
        await addDoc(collection(db, 'newsletter_subscribers'), {
          email,
          name,
          consent: true,
          source: 'footer',
          createdAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, 'newsletter_subscribers');
      }

      try {
        await postProtectedFormJson('/api/notify/newsletter', {
          email,
          name,
          consent: true,
          _hp: nHoneypot,
        });
      } catch {
        // Subscription saved safely in Firestore
      }

      setNSuccess(true);
      setNEmail('');
      setNName('');
      setNConsent(false);
    } catch {
      setNError('Could not complete subscription. Please try again.');
    } finally {
      nSubmittingRef.current = false;
      setNSubmitting(false);
    }
  };

  const studioEmail = resolveStudioEmail(settings);
  const studioPhone = resolveStudioPhone(settings);
  const hasAddress = isConfiguredContactValue(settings.physicalAddress);
  const hasServiceArea = isConfiguredContactValue(settings.serviceArea);
  const whatsappDigits = isConfiguredContactValue(settings.whatsappNumber)
    ? (settings.whatsappNumber || '').replace(/[^0-9]/g, '')
    : '';
  const enabledSocials = (settings.socialLinks || []).filter(
    (s) => s.enabled && isConfiguredSocialUrl(s.url)
  );
  const visibleNavLinks = (settings.navLinks || []).filter(
    (n) => n.visible && n.href !== '/admin' && !n.href.startsWith('/admin/')
  );

  return (
    <>
      {/* Editorial Obsidian Footer */}
      <footer
        id="contact"
        className="relative bg-[#0E0E10] text-[#D6D3D1] pt-16 pb-10 border-t border-white/10"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <Reveal className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-10 pb-12 border-b border-white/10">
            {/* Brand Column */}
            <div className="lg:col-span-4 space-y-4">
              <div className="flex items-center gap-3">
                <span
                  className={`w-11 h-11 rounded-full overflow-hidden shrink-0 flex items-center justify-center border ${
                    verifiedLogoUrl && !logoError
                      ? 'border-white/20 bg-white'
                      : 'border-white/20 bg-[#1C1B19]'
                  }`}
                  aria-hidden={!verifiedLogoUrl || logoError}
                >
                  {verifiedLogoUrl && !logoError ? (
                    <img
                      src={verifiedLogoUrl}
                      alt={`${settings.companyName || 'Amani Studio'} logo`}
                      width={44}
                      height={44}
                      loading="lazy"
                      decoding="async"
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
                    <span className="font-editorial text-sm font-semibold tracking-tight text-[#E7E5E4]">
                      {(settings.companyName || 'Amani Studio')
                        .trim()
                        .split(/\s+/)
                        .filter(Boolean)
                        .slice(0, 2)
                        .map((p) => p[0] ?? '')
                        .join('')
                        .toUpperCase() || 'AS'}
                    </span>
                  )}
                </span>
                <span className="font-editorial text-2xl font-semibold text-white">
                  {settings.companyName || 'Amani Studio'}
                </span>
              </div>
              <p className="text-sm text-[#A8A29E] leading-relaxed">
                {settings.footerDescription}
              </p>
              {enabledSocials.length > 0 && (
                <div className="flex flex-wrap gap-4 pt-2">
                  {enabledSocials.map((soc) => (
                    <a
                      key={soc.id}
                      href={soc.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="group inline-flex items-center gap-1 text-xs text-[#E7E5E4] hover:text-[#F59E0B] transition-colors duration-200"
                    >
                      <span>{soc.platform}</span>
                      <ExternalLink className="w-3 h-3 btn-icon-up-right" />
                    </a>
                  ))}
                </div>
              )}
            </div>

            {/* Quick Links */}
            <div className="lg:col-span-2 space-y-3">
              <h3 className="text-xs font-mono uppercase tracking-wider text-white">Navigation</h3>
              <ul className="space-y-2 text-sm text-[#A8A29E]">
                {visibleNavLinks.map((n) => (
                  <li key={n.id}>
                    <a href={n.href} className="hover:text-white transition-colors duration-200">
                      {n.label}
                    </a>
                  </li>
                ))}
                <li>
                  <a href="/#products" className="hover:text-[#F59E0B] transition-colors duration-200">
                    Equipment Shop
                  </a>
                </li>
                <li>
                  <a href="/#booking" className="hover:text-[#F59E0B] transition-colors duration-200">
                    Book Us
                  </a>
                </li>
              </ul>
            </div>

            {/* Machine-Readable Contact Details */}
            <div className="lg:col-span-3 space-y-3">
              <h3 className="text-xs font-mono uppercase tracking-wider text-white">Studio Desk</h3>
              <ul className="space-y-2 text-sm text-[#A8A29E]">
                <li className="break-all">
                  <a
                    href={`mailto:${studioEmail}`}
                    className="hover:text-white transition-colors"
                  >
                    {studioEmail}
                  </a>
                </li>
                {studioPhone && (
                  <li>
                    <a
                      href={`tel:${studioPhone.replace(/[^+\d]/g, '')}`}
                      className="hover:text-white transition-colors"
                    >
                      {studioPhone}
                    </a>
                  </li>
                )}
                {hasAddress && <li>{settings.physicalAddress}</li>}
                {hasServiceArea && (
                  <li className="text-xs text-[#78716C]">Service Area: {settings.serviceArea}</li>
                )}
                <li>
                  <Link to="/contact" className="text-xs text-[#F59E0B] hover:underline">
                    Direct Contact &amp; Inquiries →
                  </Link>
                </li>
              </ul>
            </div>

            {/* Newsletter */}
            <div className="lg:col-span-3 space-y-3">
              <h3 className="text-xs font-mono uppercase tracking-wider text-white">
                Studio Dispatches
              </h3>
              <p className="text-xs text-[#A8A29E] leading-relaxed">
                Receive seasonal production availability and studio updates.
              </p>

              <AnimatePresence mode="wait">
                {nSuccess ? (
                  <motion.p
                    key="newsletter-success"
                    initial={prefersReduced ? false : { opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.28, ease: STUDIO_EASE }}
                    className="text-xs text-[#4ADE80]"
                  >
                    Subscribed. Thank you for joining our updates list.
                  </motion.p>
                ) : (
                  <motion.div
                    key="newsletter-form"
                    initial={prefersReduced ? false : { opacity: 0 }}
                    animate={{ opacity: 1 }}
                  >
                    <form
                      onSubmit={handleNewsletterSubmit}
                      onFocusCapture={() => void obtainFormToken()}
                      onPointerDown={() => void obtainFormToken()}
                      toolname="subscribe_studio_newsletter"
                      tooldescription="Subscribe an email address to Amani Studio seasonal production updates and dispatches."
                      className="space-y-2.5"
                    >
                      <input
                        type="text"
                        tabIndex={-1}
                        autoComplete="off"
                        aria-hidden="true"
                        value={nHoneypot}
                        onChange={(e) => setNHoneypot(e.target.value)}
                        className="hidden"
                      />
                      <input
                        name="name"
                        type="text"
                        aria-label="Subscriber name (optional)"
                        placeholder="Name (optional)"
                        value={nName}
                        onChange={(e) => setNName(e.target.value)}
                        className="w-full px-3 py-2 bg-[#18181B] border border-white/15 text-xs text-white placeholder:text-[#78716C] transition-colors duration-200 focus:outline-none focus:border-[#F59E0B]"
                      />
                      <input
                        name="email"
                        type="email"
                        required
                        aria-label="Email address for studio updates"
                        placeholder="Email address *"
                        value={nEmail}
                        onChange={(e) => setNEmail(e.target.value)}
                        className="w-full px-3 py-2 bg-[#18181B] border border-white/15 text-xs text-white placeholder:text-[#78716C] transition-colors duration-200 focus:outline-none focus:border-[#F59E0B]"
                      />
                      <label className="flex items-start gap-2 text-[11px] text-[#A8A29E] cursor-pointer">
                        <input
                          name="consent"
                          type="checkbox"
                          checked={nConsent}
                          onChange={(e) => setNConsent(e.target.checked)}
                          className="mt-0.5 accent-[#D97706]"
                        />
                        <span>I consent to receive occasional updates from {settings.companyName}.</span>
                      </label>
                      {nError && <p className="text-[11px] text-[#F87171]">{nError}</p>}
                      <button
                        type="submit"
                        disabled={nSubmitting}
                        className="btn-studio inline-flex items-center justify-center gap-1.5 w-full py-2.5 bg-[#D97706] hover:bg-[#B45309] disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
                      >
                        {nSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                        <span>{nSubmitting ? 'Subscribing...' : 'Subscribe'}</span>
                      </button>
                    </form>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </Reveal>

          <div className="pt-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#78716C]">
            <p>{settings.copyrightText}</p>
            <div className="flex flex-wrap items-center gap-6">
              <Link to="/about" className="hover:text-white transition-colors duration-200">
                About Us
              </Link>
              <Link to="/contact" className="hover:text-white transition-colors duration-200">
                Contact Us
              </Link>
              <Link to="/privacy" className="hover:text-white transition-colors duration-200">
                Privacy Policy
              </Link>
              <Link to="/terms" className="hover:text-white transition-colors duration-200">
                Terms and Conditions
              </Link>
              <Link to="/admin" className="hover:text-white transition-colors duration-200">
                Staff Sign-In
              </Link>
            </div>
          </div>
        </div>
      </footer>

      {/* Floating WhatsApp & Back-to-Top Controls */}
      <div className="fixed bottom-5 right-5 z-30 flex flex-col items-end gap-2.5">
        <AnimatePresence>
          {showTop && (
            <motion.button
              key="back-to-top"
              type="button"
              initial={{ opacity: 0, y: 12, scale: 0.92 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.92 }}
              transition={{ duration: 0.25, ease: STUDIO_EASE }}
              onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
              aria-label="Back to top"
              className="btn-studio w-11 h-11 flex items-center justify-center bg-[#141413] hover:bg-[#292524] text-white border border-white/20 shadow-lg cursor-pointer"
            >
              <ArrowUp className="w-4 h-4" />
            </motion.button>
          )}
        </AnimatePresence>

        {whatsappDigits && (
          <a
            href={`https://wa.me/${whatsappDigits}?text=${encodeURIComponent(
              `Hello ${settings.companyName}, I would like to inquire about your production services.`
            )}`}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Chat on WhatsApp"
            className="btn-studio inline-flex items-center gap-2 px-4 py-2.5 bg-[#15803D] hover:bg-[#166534] text-white text-xs font-semibold shadow-lg"
          >
            <MessageCircle className="w-4 h-4" />
            <span className="hidden sm:inline">WhatsApp</span>
          </a>
        )}
      </div>
    </>
  );
}
