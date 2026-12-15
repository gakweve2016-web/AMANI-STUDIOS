import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Loader2 } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useCms } from '../../context/CmsContext';
import { handleFirestoreError, OperationType } from '../../lib/firebase';
import { obtainFormToken, postProtectedFormJson } from '../../lib/formToken';
import { BOOKING_SERVICES, clampString, FIELD_LIMITS, isValidEmail } from '../../lib/validation';
import { Reveal, ScrollColorSection, STUDIO_EASE } from '../MotionPrimitives';

export function BookingSection() {
  const { settings, preselectedService, setPreselectedService } = useCms();
  const mountTimeRef = useRef(Date.now());
  const submittingRef = useRef(false);

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [service, setService] = useState<string>(BOOKING_SERVICES[0]);
  const [eventDate, setEventDate] = useState('');
  const [preferredTime, setPreferredTime] = useState('');
  const [location, setLocation] = useState('');
  const [budget, setBudget] = useState('');
  const [details, setDetails] = useState('');
  const [honeypot, setHoneypot] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successRef, setSuccessRef] = useState<{
    id: string;
    service: string;
    eventDate: string;
    emailSent: boolean;
  } | null>(null);

  const todayIso = new Date().toISOString().split('T')[0];

  useEffect(() => {
    if (!preselectedService) return;
    if (preselectedService.startsWith('Promotional Offer:')) {
      setDetails((prev) =>
        prev.includes(preselectedService)
          ? prev
          : `${preselectedService}${prev ? `\n${prev}` : ''}`
      );
    } else {
      const matched = BOOKING_SERVICES.find((s) =>
        preselectedService.toLowerCase().includes(s.toLowerCase().split(' ')[0])
      );
      setService(matched || 'Other');
      if (!matched) {
        setDetails((prev) =>
          prev.includes(preselectedService)
            ? prev
            : `Interested in: ${preselectedService}${prev ? `\n${prev}` : ''}`
        );
      }
    }
    setPreselectedService('');
  }, [preselectedService, setPreselectedService]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRef.current) return;

    setErrorMsg('');
    setSuccessRef(null);

    if (honeypot.trim() !== '') {
      setErrorMsg('Submission rejected by spam protection.');
      return;
    }

    if (Date.now() - mountTimeRef.current < 1200) {
      setErrorMsg('Please review your project details before submitting.');
      return;
    }

    const cleanName = clampString(fullName, FIELD_LIMITS.fullNameMax);
    const cleanEmail = clampString(email, FIELD_LIMITS.emailMax);
    const cleanPhone = clampString(phone, FIELD_LIMITS.phoneMax);
    const cleanService = clampString(service, FIELD_LIMITS.serviceMax);
    const cleanLocation = clampString(location, FIELD_LIMITS.locationMax);
    const cleanBudget = clampString(budget, FIELD_LIMITS.budgetMax);
    const cleanDetails = clampString(details, FIELD_LIMITS.detailsMax);

    if (cleanName.length < FIELD_LIMITS.fullNameMin) {
      setErrorMsg('Please enter your full name.');
      return;
    }
    if (!isValidEmail(cleanEmail)) {
      setErrorMsg('Please provide a valid email address.');
      return;
    }
    if (cleanPhone.length < FIELD_LIMITS.phoneMin) {
      setErrorMsg('Please provide a reachable phone number.');
      return;
    }
    if (!eventDate) {
      setErrorMsg('Please select an event or project date.');
      return;
    }
    if (cleanLocation.length < FIELD_LIMITS.locationMin) {
      setErrorMsg('Please provide the venue or project location.');
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    try {
      let createdDocId = '';
      try {
        const [{ addDoc, collection, serverTimestamp }, { getFirebaseDb }] = await Promise.all([
          import('firebase/firestore'),
          import('../../lib/firebase'),
        ]);
        const db = await getFirebaseDb();
        const docRef = await addDoc(collection(db, 'bookings'), {
          fullName: cleanName,
          email: cleanEmail,
          phone: cleanPhone,
          service: cleanService,
          eventDate,
          preferredTime: clampString(preferredTime, 40),
          location: cleanLocation,
          budget: cleanBudget,
          details: cleanDetails,
          status: 'Pending',
          createdAt: serverTimestamp(),
        });
        createdDocId = docRef.id;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, 'bookings');
      }

      let emailSent = false;
      try {
        const notifyRes = await postProtectedFormJson<{
          customerDelivered?: boolean;
          businessDelivered?: boolean;
        }>(
          '/api/notify/booking',
          {
            bookingId: createdDocId,
            fullName: cleanName,
            email: cleanEmail,
            phone: cleanPhone,
            service: cleanService,
            eventDate,
            preferredTime,
            location: cleanLocation,
            budget: cleanBudget,
            details: cleanDetails,
            _hp: honeypot,
          }
        );
        if (notifyRes.ok && notifyRes.data) {
          emailSent = Boolean(notifyRes.data.customerDelivered);
        }
      } catch {
        // Booking is safely persisted in Firestore even if email endpoint is unreachable
      }

      setSuccessRef({
        id: createdDocId,
        service: cleanService,
        eventDate,
        emailSent,
      });
      setFullName('');
      setEmail('');
      setPhone('');
      setEventDate('');
      setPreferredTime('');
      setLocation('');
      setBudget('');
      setDetails('');
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? 'Could not save your booking request. Please verify your connection and try again.'
          : 'Unexpected submission error.'
      );
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <ScrollColorSection
      id="booking"
      fromBg="#FFFFFF"
      toBg="#FFFFFF"
      darkFromBg="#18181B"
      darkToBg="#18181B"
      className="py-20 lg:py-28 border-b border-[var(--studio-border)]"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
          {/* Left Explanation & Expectations */}
          <Reveal className="lg:col-span-5 space-y-6">
            <p className="text-xs font-mono uppercase tracking-[0.18em] text-[var(--studio-bronze)]">
              Booking
            </p>
            <h2 className="font-editorial text-3xl sm:text-4xl font-semibold text-[var(--studio-ink)]">
              Request Dates, Scope &amp; Crew Availability
            </h2>
            <p className="text-base text-[var(--studio-ink-secondary)] leading-relaxed">
              Share your production goals, preferred dates, and venue. Every request enters our
              studio review queue with an initial <strong>Pending</strong> status while our
              coordinator confirms crew and equipment availability.
            </p>

            <div className="border-t border-[var(--studio-border-strong)] pt-6 space-y-5 text-sm text-[var(--studio-ink-muted)]">
              <div className="space-y-1">
                <p className="font-semibold text-[var(--studio-ink)]">01. Crew &amp; Equipment Check</p>
                <p className="leading-relaxed">
                  We verify studio availability, camera units, lighting, and sound engineering gear for
                  your requested schedule.
                </p>
              </div>
              <div className="space-y-1">
                <p className="font-semibold text-[var(--studio-ink)]">02. Scope &amp; Quote Alignment</p>
                <p className="leading-relaxed">
                  Receive a tailored production scope and investment breakdown in{' '}
                  {settings.currencyCode} matching your deliverables.
                </p>
              </div>
              <div className="space-y-1">
                <p className="font-semibold text-[var(--studio-ink)]">03. Formal Confirmation</p>
                <p className="leading-relaxed">
                  Once approved and scheduled by our administrator, your request moves from Pending to
                  Confirmed with clear call-sheet timelines.
                </p>
              </div>
            </div>
          </Reveal>

          {/* Right Form */}
          <Reveal delay={0.08} className="lg:col-span-7 bg-[var(--studio-surface)] border border-[var(--studio-border)] p-6 sm:p-10">
            <AnimatePresence mode="wait">
              {successRef ? (
                <motion.div
                  key="booking-success"
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.32, ease: STUDIO_EASE }}
                  className="space-y-6 py-4"
                >
                  <div className="flex items-start gap-3.5 text-[var(--studio-success-text)]">
                    <CheckCircle2 className="w-6 h-6 shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <h3 className="font-editorial text-2xl font-semibold text-[var(--studio-ink)]">
                        Booking Request Received — Awaiting Confirmation
                      </h3>
                      <p className="text-xs font-mono text-[var(--studio-ink-muted)] tabular-nums">
                        Reference ID:{' '}
                        <span className="font-semibold text-[var(--studio-ink)]">{successRef.id}</span>
                        <span aria-hidden="true"> · </span>
                        <span>{successRef.service}</span>
                        <span aria-hidden="true"> · </span>
                        <span>{successRef.eventDate}</span>
                      </p>
                    </div>
                  </div>
                  <p className="text-sm text-[var(--studio-ink-secondary)] leading-relaxed bg-[var(--studio-surface-muted)] border border-[var(--studio-border)] p-4">
                    Your booking inquiry has been recorded with status <strong>Pending</strong>. Our
                    production coordinator will review your dates and follow up directly with scope
                    and crew confirmation.
                    {successRef.emailSent
                      ? ' An acknowledgement copy has also been sent to your email address.'
                      : ''}
                  </p>
                  <button
                    type="button"
                    onClick={() => setSuccessRef(null)}
                    className="btn-studio px-5 py-2.5 bg-[var(--studio-primary-bg)] text-[var(--studio-primary-text)] text-sm font-medium hover:bg-[#B45309] hover:text-white cursor-pointer"
                  >
                    Submit Another Request
                  </button>
                </motion.div>
              ) : (
                <motion.div
                  key="booking-form"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.25, ease: STUDIO_EASE }}
                >
                  <form
                    onSubmit={handleSubmit}
                    onFocusCapture={() => void obtainFormToken()}
                    onPointerDown={() => void obtainFormToken()}
                    noValidate
                    toolname="request_studio_booking"
                    tooldescription="Submit a photography, videography, livestreaming, event coverage, sound system, podcast production, promotional materials, or AI content creation booking inquiry to Amani Studio."
                    className="space-y-7"
                  >
                    {/* Honeypot anti-spam field */}
                    <div className="hidden" aria-hidden="true">
                      <label htmlFor="booking_website_url">Website</label>
                      <input
                        id="booking_website_url"
                        type="text"
                        tabIndex={-1}
                        autoComplete="off"
                        value={honeypot}
                        onChange={(e) => setHoneypot(e.target.value)}
                      />
                    </div>

                    {errorMsg && (
                      <div
                        role="alert"
                        className="flex items-start gap-2.5 p-3.5 bg-[var(--studio-error-bg)] border border-[var(--studio-error-border)] text-[var(--studio-error-text)] text-sm"
                      >
                        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                        <span>{errorMsg}</span>
                      </div>
                    )}

                    {/* Step 1: Contact Details */}
                    <fieldset className="space-y-4">
                      <legend className="text-xs font-mono uppercase tracking-[0.16em] text-[var(--studio-ink-subtle)] border-b border-[var(--studio-border)] pb-2 w-full">
                        01. Contact Details
                      </legend>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label htmlFor="bk-name" className="block text-xs font-medium text-[var(--studio-ink)] mb-1.5">
                            Full Name <span className="text-[var(--studio-bronze)]">*</span>
                          </label>
                          <input
                            id="bk-name"
                            name="fullName"
                            type="text"
                            required
                            autoComplete="name"
                            maxLength={FIELD_LIMITS.fullNameMax}
                            value={fullName}
                            onChange={(e) => setFullName(e.target.value)}
                            placeholder="Your full name"
                            className="w-full px-3.5 py-2.5 border border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)] text-sm text-[var(--studio-ink)] placeholder:text-[var(--studio-ink-subtle)] transition-colors duration-200 focus:outline-none focus:border-[var(--studio-bronze)]"
                          />
                        </div>
                        <div>
                          <label htmlFor="bk-email" className="block text-xs font-medium text-[var(--studio-ink)] mb-1.5">
                            Email Address <span className="text-[var(--studio-bronze)]">*</span>
                          </label>
                          <input
                            id="bk-email"
                            name="email"
                            type="email"
                            required
                            autoComplete="email"
                            maxLength={FIELD_LIMITS.emailMax}
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            placeholder="you@organization.com"
                            className="w-full px-3.5 py-2.5 border border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)] text-sm text-[var(--studio-ink)] placeholder:text-[var(--studio-ink-subtle)] transition-colors duration-200 focus:outline-none focus:border-[var(--studio-bronze)]"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label htmlFor="bk-phone" className="block text-xs font-medium text-[var(--studio-ink)] mb-1.5">
                            Phone Number <span className="text-[var(--studio-bronze)]">*</span>
                          </label>
                          <input
                            id="bk-phone"
                            name="phone"
                            type="tel"
                            required
                            autoComplete="tel"
                            maxLength={FIELD_LIMITS.phoneMax}
                            value={phone}
                            onChange={(e) => setPhone(e.target.value)}
                            placeholder="+250 ..."
                            className="w-full px-3.5 py-2.5 border border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)] text-sm text-[var(--studio-ink)] placeholder:text-[var(--studio-ink-subtle)] transition-colors duration-200 focus:outline-none focus:border-[var(--studio-bronze)]"
                          />
                        </div>
                        <div>
                          <label htmlFor="bk-budget" className="block text-xs font-medium text-[var(--studio-ink)] mb-1.5">
                            Estimated Budget ({settings.currencyCode}){' '}
                            <span className="text-[var(--studio-ink-subtle)] font-normal">(Optional)</span>
                          </label>
                          <input
                            id="bk-budget"
                            name="budget"
                            type="text"
                            maxLength={FIELD_LIMITS.budgetMax}
                            value={budget}
                            onChange={(e) => setBudget(e.target.value)}
                            placeholder={`e.g. 500,000 ${settings.currencyCode}`}
                            className="w-full px-3.5 py-2.5 border border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)] text-sm text-[var(--studio-ink)] placeholder:text-[var(--studio-ink-subtle)] transition-colors duration-200 focus:outline-none focus:border-[var(--studio-bronze)]"
                          />
                        </div>
                      </div>
                    </fieldset>

                    {/* Step 2: Production Discipline & Schedule */}
                    <fieldset className="space-y-4">
                      <legend className="text-xs font-mono uppercase tracking-[0.16em] text-[var(--studio-ink-subtle)] border-b border-[var(--studio-border)] pb-2 w-full">
                        02. Production Scope &amp; Schedule
                      </legend>

                      <div>
                        <label htmlFor="bk-service" className="block text-xs font-medium text-[var(--studio-ink)] mb-2">
                          Primary Service Required <span className="text-[var(--studio-bronze)]">*</span>
                        </label>
                        <select
                          id="bk-service"
                          name="service"
                          value={service}
                          onChange={(e) => setService(e.target.value)}
                          className="w-full px-3.5 py-2.5 border border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)] text-sm text-[var(--studio-ink)] transition-colors duration-200 focus:outline-none focus:border-[var(--studio-bronze)]"
                        >
                          {BOOKING_SERVICES.map((opt) => (
                            <option key={opt} value={opt}>
                              {opt}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label htmlFor="bk-date" className="block text-xs font-medium text-[var(--studio-ink)] mb-1.5">
                            Event / Project Date <span className="text-[var(--studio-bronze)]">*</span>
                          </label>
                          <input
                            id="bk-date"
                            name="eventDate"
                            type="date"
                            min={todayIso}
                            required
                            value={eventDate}
                            onChange={(e) => setEventDate(e.target.value)}
                            className="w-full px-3.5 py-2.5 border border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)] text-sm text-[var(--studio-ink)] font-mono transition-colors duration-200 focus:outline-none focus:border-[var(--studio-bronze)]"
                          />
                        </div>
                        <div>
                          <label htmlFor="bk-time" className="block text-xs font-medium text-[var(--studio-ink)] mb-1.5">
                            Preferred Start Time{' '}
                            <span className="text-[var(--studio-ink-subtle)] font-normal">(Optional)</span>
                          </label>
                          <input
                            id="bk-time"
                            name="preferredTime"
                            type="time"
                            value={preferredTime}
                            onChange={(e) => setPreferredTime(e.target.value)}
                            className="w-full px-3.5 py-2.5 border border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)] text-sm text-[var(--studio-ink)] font-mono transition-colors duration-200 focus:outline-none focus:border-[var(--studio-bronze)]"
                          />
                        </div>
                      </div>
                    </fieldset>

                    {/* Step 3: Venue & Brief */}
                    <fieldset className="space-y-4">
                      <legend className="text-xs font-mono uppercase tracking-[0.16em] text-[var(--studio-ink-subtle)] border-b border-[var(--studio-border)] pb-2 w-full">
                        03. Location &amp; Project Brief
                      </legend>

                      <div>
                        <label htmlFor="bk-location" className="block text-xs font-medium text-[var(--studio-ink)] mb-1.5">
                          Venue / Production Location <span className="text-[var(--studio-bronze)]">*</span>
                        </label>
                        <input
                          id="bk-location"
                          name="location"
                          type="text"
                          required
                          maxLength={FIELD_LIMITS.locationMax}
                          value={location}
                          onChange={(e) => setLocation(e.target.value)}
                          placeholder="City, hotel/conference venue, or Amani Studio"
                          className="w-full px-3.5 py-2.5 border border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)] text-sm text-[var(--studio-ink)] placeholder:text-[var(--studio-ink-subtle)] transition-colors duration-200 focus:outline-none focus:border-[var(--studio-bronze)]"
                        />
                      </div>

                      <div>
                        <label htmlFor="bk-details" className="block text-xs font-medium text-[var(--studio-ink)] mb-1.5">
                          Additional Project Details{' '}
                          <span className="text-[var(--studio-ink-subtle)] font-normal">(Optional)</span>
                        </label>
                        <textarea
                          id="bk-details"
                          name="details"
                          rows={4}
                          maxLength={FIELD_LIMITS.detailsMax}
                          value={details}
                          onChange={(e) => setDetails(e.target.value)}
                          placeholder="Share expected deliverables, audience size, podcast guest count, or sound setup requirements..."
                          className="w-full px-3.5 py-2.5 border border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)] text-sm text-[var(--studio-ink)] placeholder:text-[var(--studio-ink-subtle)] transition-colors duration-200 focus:outline-none focus:border-[var(--studio-bronze)]"
                        />
                      </div>
                    </fieldset>

                    <div className="pt-2 border-t border-[var(--studio-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <p className="text-xs text-[var(--studio-ink-subtle)]">
                        Fields marked * are required. Initial requests enter Pending review.
                      </p>
                      <button
                        type="submit"
                        disabled={submitting}
                        className="btn-studio inline-flex items-center justify-center gap-2 px-7 py-3 bg-[#B45309] hover:bg-[#92400E] disabled:opacity-60 text-white text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                        <span>{submitting ? 'Submitting Request...' : 'Request Booking & Quote'}</span>
                      </button>
                    </div>
                  </form>
                </motion.div>
              )}
            </AnimatePresence>
          </Reveal>
        </div>
      </div>
    </ScrollColorSection>
  );
}
