import nodemailer from 'nodemailer';
import { isValidEmail, sanitizeHeaderValue } from '../lib/validation';
import type { EmailProviderStatus } from '../types/cms';

const DEFAULT_SMTP_HOST = 'smtp.hostinger.com';
const DEFAULT_SMTP_PORT = 465;
const DEFAULT_SMTP_USER = 'bookings@amanistudios.live';
const DEFAULT_EMAIL_FROM = 'Amani Studio <bookings@amanistudios.live>';

export type ResolvedEmailProvider = 'hostinger' | 'smtp' | 'none';

export interface EmailPayload {
  to: string;
  subject: string;
  html: string;
  text: string;
  replyTo?: string;
}

export interface EmailSendResult {
  delivered: boolean;
  configured: boolean;
  provider: ResolvedEmailProvider;
  messageId?: string;
  reason?: string;
}

export interface SmtpVerifyResult {
  ok: boolean;
  configured: boolean;
  provider: ResolvedEmailProvider;
  smtpHost: string;
  smtpPort: number;
  smtpSecure: boolean;
  smtpUser: string;
  reason?: string;
}

interface ResolvedSmtpConfig {
  configured: boolean;
  provider: ResolvedEmailProvider;
  fromAddress: string;
  smtpHost: string;
  smtpPort: number;
  smtpSecure: boolean;
  smtpUser: string;
  smtpPass: string;
  reason?: string;
}

function stripWrappingQuotes(value: string): string {
  const trimmed = value.trim();
  if (
    trimmed.length >= 2 &&
    ((trimmed.startsWith('"') && trimmed.endsWith('"')) ||
      (trimmed.startsWith("'") && trimmed.endsWith("'")))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

export function getSmtpConfigFromEnv(env: NodeJS.ProcessEnv = process.env): ResolvedSmtpConfig {
  const explicitProvider = stripWrappingQuotes(env.EMAIL_PROVIDER || 'hostinger').toLowerCase();
  const smtpHost = stripWrappingQuotes(env.SMTP_HOST || DEFAULT_SMTP_HOST);
  const parsedPort = Number(stripWrappingQuotes(env.SMTP_PORT || String(DEFAULT_SMTP_PORT)));
  const smtpPort = Number.isFinite(parsedPort) && parsedPort > 0 ? parsedPort : DEFAULT_SMTP_PORT;
  const rawSecure = env.SMTP_SECURE;
  const smtpSecure =
    typeof rawSecure === 'string' && rawSecure.trim() !== ''
      ? stripWrappingQuotes(rawSecure).toLowerCase() === 'true'
      : smtpPort === 465;
  const smtpUser = stripWrappingQuotes(env.SMTP_USER || DEFAULT_SMTP_USER);
  const smtpPass = stripWrappingQuotes(env.SMTP_PASS || '');
  const fromAddress = stripWrappingQuotes(env.EMAIL_FROM || DEFAULT_EMAIL_FROM);

  if (explicitProvider !== 'hostinger' && explicitProvider !== 'smtp') {
    return {
      configured: false,
      provider: 'none',
      fromAddress,
      smtpHost,
      smtpPort,
      smtpSecure,
      smtpUser,
      smtpPass: '',
      reason: `Unsupported EMAIL_PROVIDER "${explicitProvider}". Set EMAIL_PROVIDER="hostinger" (or "smtp") for Hostinger SMTP.`,
    };
  }

  const resolvedProvider: ResolvedEmailProvider =
    explicitProvider === 'smtp' ? 'smtp' : 'hostinger';

  if (!smtpPass) {
    return {
      configured: false,
      provider: 'none',
      fromAddress,
      smtpHost,
      smtpPort,
      smtpSecure,
      smtpUser,
      smtpPass: '',
      reason: 'SMTP_PASS mailbox password is not set in server environment variables.',
    };
  }

  if (!smtpHost || !smtpUser || !isValidEmail(smtpUser) || !fromAddress) {
    return {
      configured: false,
      provider: 'none',
      fromAddress,
      smtpHost,
      smtpPort,
      smtpSecure,
      smtpUser,
      smtpPass: '',
      reason: 'Incomplete Hostinger SMTP host, user, or sender configuration.',
    };
  }

  return {
    configured: true,
    provider: resolvedProvider,
    fromAddress,
    smtpHost,
    smtpPort,
    smtpSecure,
    smtpUser,
    smtpPass,
  };
}

export function sanitizeSmtpError(error: unknown, secret?: string): string {
  const raw = error instanceof Error ? error.message : 'Hostinger SMTP connection or delivery failed.';
  if (secret && secret.length > 0) {
    return raw.split(secret).join('[REDACTED]');
  }
  return raw;
}

function createSmtpTransporter(cfg: ResolvedSmtpConfig) {
  return nodemailer.createTransport({
    host: cfg.smtpHost,
    port: cfg.smtpPort,
    secure: cfg.smtpSecure,
    auth: {
      user: cfg.smtpUser,
      pass: cfg.smtpPass,
    },
    connectionTimeout: 12000,
    greetingTimeout: 12000,
    socketTimeout: 15000,
  });
}

export function getEmailProviderStatus(): EmailProviderStatus {
  const cfg = getSmtpConfigFromEnv();
  return {
    configured: cfg.configured,
    provider: cfg.provider,
    fromAddress: cfg.fromAddress || null,
    smtpHost: cfg.smtpHost,
    smtpPort: cfg.smtpPort,
    smtpSecure: cfg.smtpSecure,
    smtpUser: cfg.smtpUser,
    hasPassword: cfg.configured,
    reason: cfg.reason,
  };
}

export async function verifySmtpConnection(): Promise<SmtpVerifyResult> {
  const cfg = getSmtpConfigFromEnv();
  if (!cfg.configured) {
    return {
      ok: false,
      configured: false,
      provider: 'none',
      smtpHost: cfg.smtpHost,
      smtpPort: cfg.smtpPort,
      smtpSecure: cfg.smtpSecure,
      smtpUser: cfg.smtpUser,
      reason: cfg.reason || 'Hostinger SMTP is not configured.',
    };
  }

  try {
    const transporter = createSmtpTransporter(cfg);
    await transporter.verify();
    return {
      ok: true,
      configured: true,
      provider: cfg.provider,
      smtpHost: cfg.smtpHost,
      smtpPort: cfg.smtpPort,
      smtpSecure: cfg.smtpSecure,
      smtpUser: cfg.smtpUser,
    };
  } catch (error) {
    return {
      ok: false,
      configured: true,
      provider: cfg.provider,
      smtpHost: cfg.smtpHost,
      smtpPort: cfg.smtpPort,
      smtpSecure: cfg.smtpSecure,
      smtpUser: cfg.smtpUser,
      reason: sanitizeSmtpError(error, cfg.smtpPass),
    };
  }
}

export function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function wrapEmailTemplate(
  heading: string,
  bodyHtml: string,
  companyName = 'Amani Studio',
  contactEmail = DEFAULT_SMTP_USER
): string {
  const safeCompany = escapeHtml(companyName || 'Amani Studio');
  const safeHeading = escapeHtml(heading);
  const safeContact = escapeHtml(contactEmail || DEFAULT_SMTP_USER);

  return `<!doctype html>
<html>
  <body style="margin:0;padding:24px;background-color:#F8F7F4;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#141413;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;margin:0 auto;background-color:#FFFFFF;border:1px solid #E4E0D8;">
      <tr>
        <td style="background-color:#141413;padding:20px 28px;border-bottom:3px solid #B45309;">
          <p style="margin:0;font-size:11px;letter-spacing:0.18em;text-transform:uppercase;color:#F59E0B;font-weight:600;">${safeCompany}</p>
          <h1 style="margin:6px 0 0;font-size:20px;line-height:1.3;color:#FFFFFF;font-weight:600;">${safeHeading}</h1>
        </td>
      </tr>
      <tr>
        <td style="padding:28px;font-size:14px;line-height:1.65;color:#292524;">
          ${bodyHtml}
        </td>
      </tr>
      <tr>
        <td style="padding:18px 28px;background-color:#F8F7F4;border-top:1px solid #E4E0D8;font-size:12px;color:#78716C;">
          <p style="margin:0;">Sent by <strong>${safeCompany}</strong> (${safeContact})</p>
          <p style="margin:4px 0 0;">Creative Production · Photography · Videography · Sound &amp; Events</p>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

export async function sendTransactionalEmail(payload: EmailPayload): Promise<EmailSendResult> {
  const recipient = sanitizeHeaderValue(payload.to || '', 160);
  const cfg = getSmtpConfigFromEnv();
  if (!isValidEmail(recipient)) {
    return {
      delivered: false,
      configured: cfg.configured,
      provider: cfg.provider,
      reason: 'Recipient email address is invalid.',
    };
  }

  if (!cfg.configured) {
    return {
      delivered: false,
      configured: false,
      provider: 'none',
      reason: cfg.reason || 'Hostinger SMTP is not configured in server environment variables.',
    };
  }

  const candidateReplyTo = payload.replyTo ? sanitizeHeaderValue(payload.replyTo, 160) : '';
  const validReplyTo = candidateReplyTo && isValidEmail(candidateReplyTo) ? candidateReplyTo : undefined;
  const safeSubject = sanitizeHeaderValue(payload.subject || 'Amani Studio Notification', 180);
  const safeFrom = sanitizeHeaderValue(cfg.fromAddress, 180);

  const transporter = createSmtpTransporter(cfg);

  try {
    const info = await transporter.sendMail({
      from: safeFrom,
      to: recipient,
      replyTo: validReplyTo,
      subject: safeSubject,
      text: payload.text,
      html: payload.html,
    });

    const acceptedList = Array.isArray(info.accepted) ? info.accepted.map(String) : [];
    const rejectedList = Array.isArray(info.rejected) ? info.rejected.map(String) : [];

    if (rejectedList.length > 0 && acceptedList.length === 0) {
      return {
        delivered: false,
        configured: true,
        provider: cfg.provider,
        messageId: info.messageId,
        reason: `SMTP server rejected recipient (${rejectedList.join(', ')}).`,
      };
    }

    return {
      delivered: true,
      configured: true,
      provider: cfg.provider,
      messageId: info.messageId,
    };
  } catch (error) {
    return {
      delivered: false,
      configured: true,
      provider: cfg.provider,
      reason: sanitizeSmtpError(error, cfg.smtpPass),
    };
  } finally {
    try {
      transporter.close();
    } catch {
      // Ignore transport cleanup errors
    }
  }
}
