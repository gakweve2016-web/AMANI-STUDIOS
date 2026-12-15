import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Loader2,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { Reveal } from '../components/MotionPrimitives';
import { SeoHeadSync } from '../components/SeoHeadSync';
import { ContactFooterSection } from '../components/public/ContactFooterSection';
import { HeaderNav } from '../components/public/HeaderNav';
import { useCms } from '../context/CmsContext';
import { handleFirestoreError, OperationType } from '../lib/firebase';
import { obtainFormToken, postProtectedFormJson } from '../lib/formToken';
import { APP_ROUTES } from '../lib/routes';
import { resolveStudioEmail, resolveStudioPhone } from '../lib/studioIdentity';
import {
  clampString,
  FIELD_LIMITS,
  isConfiguredContactValue,
  isValidEmail,
} from '../lib/validation';

export function ContactPage() {
  const { settings } = useCms();
  const submittingRef = useRef(false);

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [honeypot, setHoneypot] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [sent, setSent] = useState(false);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  const company = settings.companyName || 'Amani Studio';
  const studioEmail = resolveStudioEmail(settings);
  const studioPhone = resolveStudioPhone(settings);
  const hasAddress = isConfiguredContactValue(settings.physicalAddress);
  const hasServiceArea = isConfiguredContactValue(settings.serviceArea);
  const whatsappDigits = isConfiguredContactValue(settings.whatsappNumber)
    ? (settings.whatsappNumber || '').replace(/[^0-9]/g, '')
    : '';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRef.current) return;

    setErrorMsg('');
    setSent(false);

    if (honeypot.trim() !== '') {
      setErrorMsg('Submission rejected.');
      return;
    }

    const cleanName = clampString(fullName, FIELD_LIMITS.fullNameMax);
    const cleanEmail = clampString(email, FIELD_LIMITS.emailMax);
    const cleanPhone = clampString(phone, FIELD_LIMITS.phoneMax);
    const cleanSubject = clampString(subject, FIELD_LIMITS.subjectMax);
    const cleanMessage = clampString(message, FIELD_LIMITS.messageMax);

    if (cleanName.length < FIELD_LIMITS.fullNameMin) {
      setErrorMsg('Please enter your full name.');
      return;
    }
    if (!isValidEmail(cleanEmail)) {
      setErrorMsg('Please enter a valid email address.');
      return;
    }
    if (cleanSubject.length < FIELD_LIMITS.subjectMin) {
      setErrorMsg('Please include a brief subject for your inquiry.');
      return;
    }
    if (cleanMessage.length < FIELD_LIMITS.messageMin) {
      setErrorMsg('Please write your inquiry message (at least 5 characters).');
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    try {
      try {
        const [{ addDoc, collection, serverTimestamp }, { getFirebaseDb }] = await Promise.all([
          import('firebase/firestore'),
          import('../lib/firebase'),
        ]);
        const db = await getFirebaseDb();
        await addDoc(collection(db, 'contact_messages'), {
          fullName: cleanName,
          email: cleanEmail,
          ...(cleanPhone ? { phone: cleanPhone } : {}),
          subject: cleanSubject,
          message: cleanMessage,
          status: 'Unread',
          createdAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, 'contact_messages');
      }

      try {
        await postProtectedFormJson('/api/notify/contact', {
          fullName: cleanName,
          email: cleanEmail,
          phone: cleanPhone,
          subject: cleanSubject,
          message: cleanMessage,
          _hp: honeypot,
        });
      } catch {
        // Inquiry stored safely in Firestore
      }

      setSent(true);
      setFullName('');
      setEmail('');
      setPhone('');
      setSubject('');
      setMessage('');
    } catch {
      setErrorMsg('Unable to send your message right now. Please email us directly.');
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[var(--studio-canvas)] text-[var(--studio-ink)]">
      <SeoHeadSync
        title={`Contact Us | ${company}`}
        description={`Reach ${company} for studio bookings, production quotes, livestreaming, podcast sessions, and equipment orders.`}
        ogImage={settings.ogImageUrl}
        keywords={settings.seoKeywords}
        faviconUrl={settings.faviconUrl}
      />
      <HeaderNav />

      <main className="py-14 sm:py-18 lg:py-24">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
          <Reveal immediate className="space-y-6">
            <Link
              to={APP_ROUTES.HOME}
              className="group inline-flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-[var(--studio-bronze)] hover:underline"
            >
              <ArrowLeft className="w-3.5 h-3.5 btn-icon-left" />
              <span>Back to {company}</span>
            </Link>

            <div className="max-w-3xl space-y-4">
              <p className="font-mono text-xs uppercase tracking-[0.18em] text-[var(--studio-bronze)]">
                Studio Coordination Desk
              </p>
              <h1 className="font-editorial text-3xl sm:text-5xl font-semibold text-[var(--studio-ink)] leading-[1.1]">
                Contact {company}
              </h1>
              <p className="text-base sm:text-lg text-[var(--studio-ink-secondary)] leading-relaxed">
                Speak directly with our producers about commercial shoots, conference audio-visual
                readiness, multi-camera livestreaming, podcast bookings, or studio gear orders.
              </p>
            </div>
          </Reveal>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
            {/* Direct Machine-Readable Channels */}
            <Reveal immediate delay={0.05} className="lg:col-span-5 space-y-6">
              <div className="bg-[var(--studio-surface)] border border-[var(--studio-border)] p-6 sm:p-8 space-y-6">
                <h2 className="font-editorial text-2xl font-semibold text-[var(--studio-ink)]">
                  Direct Contact Details
                </h2>

                <ul className="space-y-4 text-sm">
                  <li className="flex items-start gap-3">
                    <Mail className="w-4 h-4 text-[var(--studio-bronze)] shrink-0 mt-1" />
                    <div className="space-y-0.5 min-w-0">
                      <span className="block font-mono text-[11px] uppercase tracking-wider text-[var(--studio-ink-subtle)]">
                        Official Email
                      </span>
                      <a
                        href={`mailto:${studioEmail}`}
                        className="font-medium text-[var(--studio-ink)] hover:text-[var(--studio-bronze)] break-all"
                      >
                        {studioEmail}
                      </a>
                    </div>
                  </li>

                  {studioPhone && (
                    <li className="flex items-start gap-3">
                      <Phone className="w-4 h-4 text-[var(--studio-bronze)] shrink-0 mt-1" />
                      <div className="space-y-0.5">
                        <span className="block font-mono text-[11px] uppercase tracking-wider text-[var(--studio-ink-subtle)]">
                          Telephone
                        </span>
                        <a
                          href={`tel:${studioPhone.replace(/[^+\d]/g, '')}`}
                          className="font-medium text-[var(--studio-ink)] hover:text-[var(--studio-bronze)]"
                        >
                          {studioPhone}
                        </a>
                      </div>
                    </li>
                  )}

                  {whatsappDigits && (
                    <li className="flex items-start gap-3">
                      <MessageCircle className="w-4 h-4 text-[var(--studio-bronze)] shrink-0 mt-1" />
                      <div className="space-y-0.5">
                        <span className="block font-mono text-[11px] uppercase tracking-wider text-[var(--studio-ink-subtle)]">
                          WhatsApp Desk
                        </span>
                        <a
                          href={`https://wa.me/${whatsappDigits}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-medium text-[var(--studio-ink)] hover:text-[var(--studio-bronze)]"
                        >
                          Message via WhatsApp
                        </a>
                      </div>
                    </li>
                  )}

                  {(hasAddress || hasServiceArea) && (
                    <li className="flex items-start gap-3">
                      <MapPin className="w-4 h-4 text-[var(--studio-bronze)] shrink-0 mt-1" />
                      <div className="space-y-0.5 text-[var(--studio-ink-secondary)]">
                        <span className="block font-mono text-[11px] uppercase tracking-wider text-[var(--studio-ink-subtle)]">
                          Studio &amp; Coverage
                        </span>
                        {hasAddress && <p>{settings.physicalAddress}</p>}
                        {hasServiceArea && (
                          <p className="text-xs text-[var(--studio-ink-muted)]">
                            Service Area: {settings.serviceArea}
                          </p>
                        )}
                      </div>
                    </li>
                  )}
                </ul>

                <div className="border-t border-[var(--studio-border)] pt-5 space-y-3">
                  <p className="text-xs text-[var(--studio-ink-muted)] leading-relaxed">
                    Need to reserve a shoot date or conference crew immediately?
                  </p>
                  <Link
                    to="/#booking"
                    className="btn-studio inline-flex items-center gap-2 px-5 py-2.5 bg-[var(--studio-primary-bg)] hover:bg-[#B45309] text-[var(--studio-primary-text)] hover:text-white text-xs font-semibold"
                  >
                    <span>Open Booking Request Form</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              </div>
            </Reveal>

            {/* Contact Inquiry Form */}
            <Reveal immediate delay={0.1} className="lg:col-span-7 bg-[var(--studio-surface)] border border-[var(--studio-border)] p-6 sm:p-10">
              {sent ? (
                <div className="space-y-5 py-4">
                  <div className="flex items-start gap-3 text-[var(--studio-success-text)]">
                    <CheckCircle2 className="w-6 h-6 shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <h2 className="font-editorial text-2xl font-semibold text-[var(--studio-ink)]">
                        Inquiry Sent to Studio Desk
                      </h2>
                      <p className="text-sm text-[var(--studio-ink-secondary)]">
                        Thank you for contacting {company}. Our coordinator will respond via{' '}
                        <span className="font-mono">{studioEmail}</span>.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSent(false)}
                    className="btn-studio px-5 py-2.5 bg-[var(--studio-primary-bg)] text-[var(--studio-primary-text)] text-xs font-semibold hover:bg-[#B45309] hover:text-white cursor-pointer"
                  >
                    Send Another Message
                  </button>
                </div>
              ) : (
                <form
                  onSubmit={handleSubmit}
                  onFocusCapture={() => void obtainFormToken()}
                  onPointerDown={() => void obtainFormToken()}
                  noValidate
                  toolname="send_contact_inquiry"
                  tooldescription="Send a direct contact message or general production inquiry to Amani Studio."
                  className="space-y-5"
                >
                  <div className="space-y-1">
                    <h2 className="font-editorial text-2xl font-semibold text-[var(--studio-ink)]">
                      Send a Direct Message
                    </h2>
                    <p className="text-xs text-[var(--studio-ink-muted)]">
                      For general questions, partnership proposals, or custom equipment inquiries.
                    </p>
                  </div>

                  <input
                    type="text"
                    tabIndex={-1}
                    autoComplete="off"
                    aria-hidden="true"
                    value={honeypot}
                    onChange={(e) => setHoneypot(e.target.value)}
                    className="hidden"
                  />

                  {errorMsg && (
                    <div
                      role="alert"
                      className="flex items-start gap-2.5 p-3.5 bg-[var(--studio-error-bg)] border border-[var(--studio-error-border)] text-[var(--studio-error-text)] text-sm"
                    >
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{errorMsg}</span>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label htmlFor="ct-name" className="block text-xs font-medium text-[var(--studio-ink)] mb-1.5">
                        Full Name <span className="text-[var(--studio-bronze)]">*</span>
                      </label>
                      <input
                        id="ct-name"
                        name="fullName"
                        type="text"
                        required
                        autoComplete="name"
                        maxLength={FIELD_LIMITS.fullNameMax}
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="Your full name"
                        className="w-full px-3.5 py-2.5 border border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)] text-sm text-[var(--studio-ink)] focus:outline-none focus:border-[var(--studio-bronze)]"
                      />
                    </div>
                    <div>
                      <label htmlFor="ct-email" className="block text-xs font-medium text-[var(--studio-ink)] mb-1.5">
                        Email Address <span className="text-[var(--studio-bronze)]">*</span>
                      </label>
                      <input
                        id="ct-email"
                        name="email"
                        type="email"
                        required
                        autoComplete="email"
                        maxLength={FIELD_LIMITS.emailMax}
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="you@organization.com"
                        className="w-full px-3.5 py-2.5 border border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)] text-sm text-[var(--studio-ink)] focus:outline-none focus:border-[var(--studio-bronze)]"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label htmlFor="ct-phone" className="block text-xs font-medium text-[var(--studio-ink)] mb-1.5">
                        Phone Number <span className="text-[var(--studio-ink-subtle)]">(Optional)</span>
                      </label>
                      <input
                        id="ct-phone"
                        name="phone"
                        type="tel"
                        autoComplete="tel"
                        maxLength={FIELD_LIMITS.phoneMax}
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="+250 ..."
                        className="w-full px-3.5 py-2.5 border border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)] text-sm text-[var(--studio-ink)] focus:outline-none focus:border-[var(--studio-bronze)]"
                      />
                    </div>
                    <div>
                      <label htmlFor="ct-subject" className="block text-xs font-medium text-[var(--studio-ink)] mb-1.5">
                        Subject <span className="text-[var(--studio-bronze)]">*</span>
                      </label>
                      <input
                        id="ct-subject"
                        name="subject"
                        type="text"
                        required
                        maxLength={FIELD_LIMITS.subjectMax}
                        value={subject}
                        onChange={(e) => setSubject(e.target.value)}
                        placeholder="Production question or partnership"
                        className="w-full px-3.5 py-2.5 border border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)] text-sm text-[var(--studio-ink)] focus:outline-none focus:border-[var(--studio-bronze)]"
                      />
                    </div>
                  </div>

                  <div>
                    <label htmlFor="ct-message" className="block text-xs font-medium text-[var(--studio-ink)] mb-1.5">
                      Message <span className="text-[var(--studio-bronze)]">*</span>
                    </label>
                    <textarea
                      id="ct-message"
                      name="message"
                      rows={5}
                      required
                      maxLength={FIELD_LIMITS.messageMax}
                      value={message}
                      onChange={(e) => setMessage(e.target.value)}
                      placeholder="How can Amani Studio support your team?"
                      className="w-full px-3.5 py-2.5 border border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)] text-sm text-[var(--studio-ink)] focus:outline-none focus:border-[var(--studio-bronze)]"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="btn-studio inline-flex items-center justify-center gap-2 px-7 py-3 bg-[#B45309] hover:bg-[#92400E] disabled:opacity-60 text-white text-sm font-semibold cursor-pointer"
                  >
                    {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                    <span>{submitting ? 'Sending Message...' : 'Send Message'}</span>
                  </button>
                </form>
              )}
            </Reveal>
          </div>
        </div>
      </main>

      <ContactFooterSection />
    </div>
  );
}
