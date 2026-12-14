import {
  DOC_ID_PATTERN,
  FIELD_LIMITS,
  clampString,
  isValidEmail,
} from '../lib/validation';
import type { EmailProviderStatus, SiteSettings } from '../types/cms';
import {
  escapeHtml,
  getEmailProviderStatus,
  sanitizeSmtpError,
  sendTransactionalEmail,
  wrapEmailTemplate,
  type EmailPayload,
  type EmailSendResult,
} from './email';

export const BUSINESS_BOOKING_NOTIFICATION_EMAIL = 'bookings@amanistudios.live' as const;

export interface ValidatedBookingNotificationPayload {
  bookingId: string;
  fullName: string;
  email: string;
  phone: string;
  service: string;
  eventDate: string;
  preferredTime: string;
  location: string;
  budget: string;
  details: string;
  status: 'Pending';
}

export interface BookingEmailDispatchResult {
  configured: boolean;
  bookingId: string;
  businessRecipient: typeof BUSINESS_BOOKING_NOTIFICATION_EMAIL;
  customerDelivered: boolean;
  businessDelivered: boolean;
  adminDelivered: boolean;
  reason?: string;
}

export function sanitizeBookingId(rawId: unknown): string {
  if (typeof rawId !== 'string') return 'Pending Assignment';
  const trimmed = rawId.trim();
  if (
    trimmed.length >= 4 &&
    trimmed.length <= 128 &&
    DOC_ID_PATTERN.test(trimmed)
  ) {
    return trimmed;
  }
  return 'Pending Assignment';
}

export function validateAndNormalizeBookingPayload(
  rawBody: unknown
): ValidatedBookingNotificationPayload | null {
  const body = (rawBody && typeof rawBody === 'object' ? rawBody : {}) as Record<
    string,
    unknown
  >;

  const fullName =
    typeof body.fullName === 'string'
      ? clampString(body.fullName, FIELD_LIMITS.fullNameMax)
      : '';
  const email =
    typeof body.email === 'string'
      ? clampString(body.email, FIELD_LIMITS.emailMax)
      : '';
  const phone =
    typeof body.phone === 'string'
      ? clampString(body.phone, FIELD_LIMITS.phoneMax)
      : '';
  const service =
    typeof body.service === 'string'
      ? clampString(body.service, FIELD_LIMITS.serviceMax)
      : '';
  const eventDate =
    typeof body.eventDate === 'string' ? clampString(body.eventDate, 40) : '';
  const preferredTime =
    typeof body.preferredTime === 'string'
      ? clampString(body.preferredTime, 40)
      : '';
  const location =
    typeof body.location === 'string'
      ? clampString(body.location, FIELD_LIMITS.locationMax)
      : '';
  const budget =
    typeof body.budget === 'string'
      ? clampString(body.budget, FIELD_LIMITS.budgetMax)
      : '';
  const details =
    typeof body.details === 'string'
      ? clampString(body.details, FIELD_LIMITS.detailsMax)
      : '';

  if (
    fullName.length < FIELD_LIMITS.fullNameMin ||
    !isValidEmail(email) ||
    phone.length < FIELD_LIMITS.phoneMin ||
    service.length < FIELD_LIMITS.serviceMin ||
    !eventDate ||
    location.length < FIELD_LIMITS.locationMin
  ) {
    return null;
  }

  return {
    bookingId: sanitizeBookingId(body.bookingId),
    fullName,
    email,
    phone,
    service,
    eventDate,
    preferredTime,
    location,
    budget,
    details,
    status: 'Pending',
  };
}

export function formatBookingSubmissionTimestamp(date: Date = new Date()): string {
  const iso = date.toISOString();
  try {
    const formatted = new Intl.DateTimeFormat('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'Africa/Kigali',
      hour12: true,
    }).format(date);
    return `${formatted} CAT (${iso})`;
  } catch {
    return iso;
  }
}

export function sanitizeAdminDashboardUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return `${parsed.origin}/admin`;
    }
  } catch {
    // Fallback below
  }
  return 'https://amanistudios.live/admin';
}

export function buildCustomerBookingConfirmationEmail(params: {
  booking: ValidatedBookingNotificationPayload;
  companyName: string;
  replyToEmail: string;
}): EmailPayload {
  const { booking, companyName, replyToEmail } = params;
  const company = companyName || 'Amani Studio';

  return {
    to: booking.email,
    replyTo: replyToEmail,
    subject: `${company} — We Received Your Booking Request`,
    text: `Hello ${booking.fullName},\n\nThank you for requesting ${booking.service} with ${company} for ${booking.eventDate}. Your request is currently Pending review by our production coordinator, who will confirm crew and studio availability shortly.\n\nWarm regards,\n${company}`,
    html: wrapEmailTemplate(
      'Booking Request Received',
      `<p>Hello ${escapeHtml(booking.fullName)},</p>
       <p>Thank you for contacting <strong>${escapeHtml(company)}</strong> regarding <strong>${escapeHtml(booking.service)}</strong> on <strong>${escapeHtml(booking.eventDate)}</strong>.</p>
       <p>Your request is currently marked as <strong>Pending</strong> while our production coordinator verifies crew, equipment, and studio availability. You will receive an official confirmation email once approved.</p>`,
      company,
      replyToEmail
    ),
  };
}

export function buildBusinessBookingNotificationEmail(params: {
  booking: ValidatedBookingNotificationPayload;
  companyName: string;
  replyToEmail: string;
  adminDashboardUrl: string;
  submittedAtDisplay: string;
}): EmailPayload {
  const { booking, companyName, replyToEmail, submittedAtDisplay } = params;
  const company = companyName || 'Amani Studio';
  const safeDashboardUrl = sanitizeAdminDashboardUrl(params.adminDashboardUrl);
  const scheduleDisplay = booking.preferredTime
    ? `${booking.eventDate} · ${booking.preferredTime}`
    : booking.eventDate;
  const budgetDisplay = booking.budget || 'Not specified';
  const detailsDisplay = booking.details || 'None provided';

  return {
    to: BUSINESS_BOOKING_NOTIFICATION_EMAIL,
    replyTo: booking.email,
    subject: `${company} — New Booking Request: ${booking.service} (${booking.fullName})`,
    text: [
      `New Booking Request (${booking.status})`,
      `Booking Reference: ${booking.bookingId}`,
      `Status: ${booking.status}`,
      `Submitted: ${submittedAtDisplay}`,
      '',
      `Client: ${booking.fullName}`,
      `Email: ${booking.email}`,
      `Phone: ${booking.phone}`,
      `Requested Service: ${booking.service}`,
      `Event Date & Time: ${scheduleDisplay}`,
      `Event Location: ${booking.location}`,
      `Estimated Budget: ${budgetDisplay}`,
      `Customer Message / Special Requirements:\n${detailsDisplay}`,
      '',
      `Review in Admin Dashboard: ${safeDashboardUrl}`,
    ].join('\n'),
    html: wrapEmailTemplate(
      'New Booking Request (Pending)',
      `<p>A new production booking request has been submitted through the <strong>${escapeHtml(company)}</strong> website and saved with status <strong>${escapeHtml(booking.status)}</strong>.</p>
       <table style="width:100%;border-collapse:collapse;font-size:14px;border:1px solid #E4E0D8;">
         <tr><td style="padding:8px 12px;border-bottom:1px solid #E4E0D8;color:#78716C;width:36%;">Booking Reference</td><td style="padding:8px 12px;border-bottom:1px solid #E4E0D8;font-family:monospace;font-weight:600;">${escapeHtml(booking.bookingId)}</td></tr>
         <tr><td style="padding:8px 12px;border-bottom:1px solid #E4E0D8;color:#78716C;">Booking Status</td><td style="padding:8px 12px;border-bottom:1px solid #E4E0D8;"><span style="display:inline-block;padding:2px 8px;background:#FEF3C7;color:#92400E;border:1px solid #F59E0B;font-size:12px;font-weight:600;">${escapeHtml(booking.status)}</span></td></tr>
         <tr><td style="padding:8px 12px;border-bottom:1px solid #E4E0D8;color:#78716C;">Submitted At</td><td style="padding:8px 12px;border-bottom:1px solid #E4E0D8;">${escapeHtml(submittedAtDisplay)}</td></tr>
         <tr><td style="padding:8px 12px;border-bottom:1px solid #E4E0D8;color:#78716C;">Client Name</td><td style="padding:8px 12px;border-bottom:1px solid #E4E0D8;font-weight:600;">${escapeHtml(booking.fullName)}</td></tr>
         <tr><td style="padding:8px 12px;border-bottom:1px solid #E4E0D8;color:#78716C;">Client Email</td><td style="padding:8px 12px;border-bottom:1px solid #E4E0D8;">${escapeHtml(booking.email)}</td></tr>
         <tr><td style="padding:8px 12px;border-bottom:1px solid #E4E0D8;color:#78716C;">Client Phone</td><td style="padding:8px 12px;border-bottom:1px solid #E4E0D8;">${escapeHtml(booking.phone)}</td></tr>
         <tr><td style="padding:8px 12px;border-bottom:1px solid #E4E0D8;color:#78716C;">Requested Service</td><td style="padding:8px 12px;border-bottom:1px solid #E4E0D8;font-weight:600;">${escapeHtml(booking.service)}</td></tr>
         <tr><td style="padding:8px 12px;border-bottom:1px solid #E4E0D8;color:#78716C;">Event Date &amp; Time</td><td style="padding:8px 12px;border-bottom:1px solid #E4E0D8;">${escapeHtml(scheduleDisplay)}</td></tr>
         <tr><td style="padding:8px 12px;border-bottom:1px solid #E4E0D8;color:#78716C;">Event Location</td><td style="padding:8px 12px;border-bottom:1px solid #E4E0D8;">${escapeHtml(booking.location)}</td></tr>
         <tr><td style="padding:8px 12px;color:#78716C;">Estimated Budget</td><td style="padding:8px 12px;">${escapeHtml(budgetDisplay)}</td></tr>
       </table>
       <div style="margin-top:16px;background:#F8F7F4;padding:12px 16px;border:1px solid #E4E0D8;">
         <p style="margin:0 0 6px;font-size:12px;font-weight:600;color:#57534E;text-transform:uppercase;letter-spacing:0.06em;">Customer Message &amp; Special Requirements</p>
         <p style="margin:0;white-space:pre-wrap;color:#141413;">${escapeHtml(detailsDisplay)}</p>
       </div>
       <div style="margin-top:22px;">
         <a href="${escapeHtml(safeDashboardUrl)}" style="display:inline-block;padding:11px 20px;background-color:#B45309;color:#FFFFFF;text-decoration:none;font-weight:600;font-size:14px;">Review Booking in Admin Dashboard</a>
         <p style="margin:10px 0 0;font-size:12px;color:#78716C;">Admin Dashboard URL: <a href="${escapeHtml(safeDashboardUrl)}" style="color:#B45309;">${escapeHtml(safeDashboardUrl)}</a></p>
       </div>`,
      company,
      replyToEmail
    ),
  };
}

export async function dispatchBookingNotificationEmails(params: {
  booking: ValidatedBookingNotificationPayload;
  settings: Pick<SiteSettings, 'companyName' | 'contactEmail' | 'sendCustomerAckEmail'>;
  adminDashboardUrl: string;
  submittedAt?: Date;
  sendEmail?: (payload: EmailPayload) => Promise<EmailSendResult>;
  getProviderStatus?: () => EmailProviderStatus;
  logger?: {
    info?: (message: string, meta?: Record<string, unknown>) => void;
    warn: (message: string, meta?: Record<string, unknown>) => void;
    error: (message: string, meta?: Record<string, unknown>) => void;
  };
}): Promise<BookingEmailDispatchResult> {
  const {
    booking,
    settings,
    adminDashboardUrl,
    submittedAt = new Date(),
    sendEmail = sendTransactionalEmail,
    getProviderStatus = getEmailProviderStatus,
    logger = console,
  } = params;

  const company = settings.companyName || 'Amani Studio';
  const status = getProviderStatus();
  const businessEmail = status.smtpUser || BUSINESS_BOOKING_NOTIFICATION_EMAIL;
  const replyToEmail = isValidEmail(settings.contactEmail)
    ? settings.contactEmail.trim()
    : businessEmail;

  if (!status.configured) {
    logger.warn('[booking-email] SMTP not configured; booking preserved without email dispatch', {
      bookingId: booking.bookingId,
      reason: status.reason || 'SMTP configuration missing.',
    });
    return {
      configured: false,
      bookingId: booking.bookingId,
      businessRecipient: BUSINESS_BOOKING_NOTIFICATION_EMAIL,
      customerDelivered: false,
      businessDelivered: false,
      adminDelivered: false,
      reason: status.reason,
    };
  }

  let customerDelivered = false;
  let businessDelivered = false;
  let customerMessageId: string | undefined;
  let businessMessageId: string | undefined;
  let lastError: string | undefined;

  // 1. Customer Confirmation Email (preserved branding, details, Pending status)
  if (settings.sendCustomerAckEmail !== false) {
    const customerPayload = buildCustomerBookingConfirmationEmail({
      booking,
      companyName: company,
      replyToEmail,
    });
    try {
      const custRes = await sendEmail(customerPayload);
      customerDelivered = custRes.delivered;
      customerMessageId = custRes.messageId;
      if (!custRes.delivered) {
        const reason = custRes.reason || 'Customer confirmation email failed.';
        lastError = reason;
        logger.error('[booking-email] Customer confirmation email delivery failed', {
          bookingId: booking.bookingId,
          reason,
        });
      }
    } catch (err) {
      const reason = sanitizeSmtpError(err, process.env.SMTP_PASS);
      lastError = reason;
      logger.error('[booking-email] Unexpected error sending customer confirmation email', {
        bookingId: booking.bookingId,
        reason,
      });
    }
  }

  // 2. Business Booking Notification Email (fixed to bookings@amanistudios.live)
  const businessPayload = buildBusinessBookingNotificationEmail({
    booking,
    companyName: company,
    replyToEmail,
    adminDashboardUrl,
    submittedAtDisplay: formatBookingSubmissionTimestamp(submittedAt),
  });
  try {
    const businessRes = await sendEmail(businessPayload);
    businessDelivered = businessRes.delivered;
    businessMessageId = businessRes.messageId;
    if (!businessRes.delivered) {
      const reason = businessRes.reason || 'Business booking notification email failed.';
      lastError = reason;
      logger.error('[booking-email] Business notification email delivery failed', {
        bookingId: booking.bookingId,
        recipient: BUSINESS_BOOKING_NOTIFICATION_EMAIL,
        reason,
      });
    }
  } catch (err) {
    const reason = sanitizeSmtpError(err, process.env.SMTP_PASS);
    lastError = reason;
    logger.error('[booking-email] Unexpected error sending business notification email', {
      bookingId: booking.bookingId,
      recipient: BUSINESS_BOOKING_NOTIFICATION_EMAIL,
      reason,
    });
  }

  logger.info?.('[booking-email] Dispatch completed', {
    bookingId: booking.bookingId,
    businessRecipient: BUSINESS_BOOKING_NOTIFICATION_EMAIL,
    customerDelivered,
    businessDelivered,
    ...(customerMessageId ? { customerMessageId } : {}),
    ...(businessMessageId ? { businessMessageId } : {}),
  });

  return {
    configured: true,
    bookingId: booking.bookingId,
    businessRecipient: BUSINESS_BOOKING_NOTIFICATION_EMAIL,
    customerDelivered,
    businessDelivered,
    adminDelivered: businessDelivered,
    ...(lastError ? { reason: lastError } : {}),
  };
}
