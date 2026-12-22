import React, { useEffect, useRef, useState } from 'react';
import { Image as ImageIcon, Mail, Plus, Save, Shield, Trash2, Upload } from 'lucide-react';
import { useCms } from '../../context/CmsContext';
import { isBootstrapOwnerEmail } from '../../lib/seedData';
import { CURRENCY_PRESETS, isValidEmail } from '../../lib/validation';
import type { AdminRole, EmailProviderStatus, SiteSettings } from '../../types/cms';
import { MediaFrame } from '../MediaFrame';
import { MediaPickerModal } from './MediaPickerModal';

interface PanelProps {
  onNotify: (type: 'success' | 'error', text: string) => void;
}

function extractErrorMessage(err: unknown): string {
  if (!(err instanceof Error)) return '';
  try {
    const parsed = JSON.parse(err.message) as { error?: string };
    if (typeof parsed?.error === 'string' && parsed.error.trim()) {
      return parsed.error.trim();
    }
  } catch {
    // Plain error message
  }
  return err.message.trim();
}

export function AdminSettingsAndUsers({ onNotify }: PanelProps) {
  const {
    settings,
    adminUsers,
    adminRole,
    user,
    saveSiteSettings,
    addAdminUser,
    removeAdminUser,
    getAuthToken,
    uploadMediaFiles,
    deleteMediaAssetIfUnused,
  } = useCms();
  const isOwner = adminRole === 'owner';

  const [draft, setDraft] = useState<SiteSettings>(settings);
  const [saving, setSaving] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [uploadingOg, setUploadingOg] = useState(false);
  const ogUploadRef = useRef<HTMLInputElement>(null);

  const [emailStatus, setEmailStatus] = useState<EmailProviderStatus | null>(null);
  const [testingEmail, setTestingEmail] = useState(false);
  const [verifyingSmtp, setVerifyingSmtp] = useState(false);

  const [newAdminEmail, setNewAdminEmail] = useState('');
  const [newAdminName, setNewAdminName] = useState('');
  const [newAdminRole, setNewAdminRole] = useState<AdminRole>('admin');

  useEffect(() => {
    setDraft(settings);
  }, [settings]);

  useEffect(() => {
    const fetchStatus = async () => {
      try {
        const token = await getAuthToken();
        if (!token) return;
        const res = await fetch('/api/admin/email-status', {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.ok) {
          setEmailStatus((await res.json()) as EmailProviderStatus);
        }
      } catch {
        // Non-blocking
      }
    };
    void fetchStatus();
  }, [getAuthToken]);

  const handleSave = async () => {
    setSaving(true);
    try {
      await saveSiteSettings(draft);
      onNotify('success', 'Global settings, currency, and SEO configuration saved.');
    } catch (err) {
      const detail = extractErrorMessage(err);
      onNotify('error', detail ? `Failed to save global settings: ${detail}` : 'Failed to save global settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleVerifySmtp = async () => {
    setVerifyingSmtp(true);
    try {
      const token = await getAuthToken();
      const res = await fetch('/api/admin/email-verify', {
        method: 'POST',
        headers: {
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
      });
      const json = (await res.json()) as {
        ok?: boolean;
        configured?: boolean;
        smtpHost?: string;
        smtpPort?: number;
        smtpUser?: string;
        reason?: string;
      };
      if (!json.configured) {
        onNotify('error', json.reason || 'Hostinger SMTP password (SMTP_PASS) is not set in server secrets.');
      } else if (json.ok) {
        onNotify(
          'success',
          `Hostinger SMTP connection verified (${json.smtpUser} via ${json.smtpHost}:${json.smtpPort}).`
        );
      } else {
        onNotify('error', json.reason || 'Hostinger SMTP handshake failed.');
      }
    } catch {
      onNotify('error', 'Failed to reach SMTP verification endpoint.');
    } finally {
      setVerifyingSmtp(false);
    }
  };

  const handleSendTestEmail = async () => {
    setTestingEmail(true);
    try {
      const token = await getAuthToken();
      const res = await fetch('/api/admin/email-test', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ to: draft.adminNotifyEmail || user?.email }),
      });
      const json = (await res.json()) as { configured?: boolean; delivered?: boolean; reason?: string };
      if (!json.configured) {
        onNotify('error', json.reason || 'Hostinger SMTP password (SMTP_PASS) is not set in server environment secrets.');
      } else if (json.delivered) {
        onNotify('success', `Test email dispatched via Hostinger SMTP to ${draft.adminNotifyEmail || user?.email}.`);
      } else {
        onNotify('error', json.reason || 'Hostinger SMTP test email delivery failed.');
      }
    } catch {
      onNotify('error', 'Failed to reach email test endpoint.');
    } finally {
      setTestingEmail(false);
    }
  };

  const handleAddAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOwner) {
      onNotify('error', 'Only the primary studio owner can authorize new administrator accounts.');
      return;
    }
    const cleanEmail = newAdminEmail.trim().toLowerCase();
    if (!isValidEmail(cleanEmail)) {
      onNotify('error', 'Please enter a valid Google account email address.');
      return;
    }
    try {
      await addAdminUser(cleanEmail, newAdminName, newAdminRole);
      setNewAdminEmail('');
      setNewAdminName('');
      onNotify('success', `Authorized administrator "${cleanEmail}".`);
    } catch (err) {
      const detail = extractErrorMessage(err);
      onNotify('error', detail ? `Failed to authorize administrator: ${detail}` : 'Failed to authorize administrator.');
    }
  };

  return (
    <div className="space-y-8">
      {/* Global Contact, Currency & Location */}
      <div className="bg-[var(--studio-surface)] border border-[var(--studio-border)] p-6 space-y-6">
        <div className="flex items-center justify-between border-b border-[var(--studio-border)] pb-4">
          <div>
            <h2 className="text-lg font-semibold text-[var(--studio-ink)]">
              Studio Contact, Currency &amp; SEO Settings
            </h2>
            <p className="text-xs text-[var(--studio-ink-subtle)]">
              Configure official contact info, RWF/USD currency, WhatsApp contact, and global search engine metadata.
            </p>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave()}
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-[var(--studio-primary-bg)] hover:bg-[#B45309] text-[var(--studio-primary-text)] hover:text-white text-xs font-semibold cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{saving ? 'Saving...' : 'Save All Settings'}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div>
            <label className="block text-xs font-medium text-[var(--studio-ink-secondary)] mb-1">Official Contact Email</label>
            <input
              type="text"
              value={draft.contactEmail}
              onChange={(e) => setDraft({ ...draft, contactEmail: e.target.value })}
              className="w-full px-3 py-2 border border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)] text-[var(--studio-ink)] text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--studio-ink-secondary)] mb-1">Official Telephone</label>
            <input
              type="text"
              value={draft.contactPhone}
              onChange={(e) => setDraft({ ...draft, contactPhone: e.target.value })}
              className="w-full px-3 py-2 border border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)] text-[var(--studio-ink)] text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--studio-ink-secondary)] mb-1">
              WhatsApp Floating Button Number (digits with country code)
            </label>
            <input
              type="text"
              value={draft.whatsappNumber}
              onChange={(e) => setDraft({ ...draft, whatsappNumber: e.target.value })}
              placeholder="e.g. 250780000000 (leave blank to hide button)"
              className="w-full px-3 py-2 border border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)] text-[var(--studio-ink)] placeholder:text-[var(--studio-ink-subtle)] text-sm font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--studio-ink-secondary)] mb-1">Physical Studio Address</label>
            <input
              type="text"
              value={draft.physicalAddress}
              onChange={(e) => setDraft({ ...draft, physicalAddress: e.target.value })}
              className="w-full px-3 py-2 border border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)] text-[var(--studio-ink)] text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--studio-ink-secondary)] mb-1">Operating Service Area (for SEO Schema)</label>
            <input
              type="text"
              value={draft.serviceArea}
              onChange={(e) => setDraft({ ...draft, serviceArea: e.target.value })}
              placeholder="e.g. Kigali, Rwanda & East Africa"
              className="w-full px-3 py-2 border border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)] text-[var(--studio-ink)] placeholder:text-[var(--studio-ink-subtle)] text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--studio-ink-secondary)] mb-1">Active Display Currency</label>
            <select
              value={draft.currencyCode}
              onChange={(e) => {
                const preset = CURRENCY_PRESETS.find((c) => c.code === e.target.value);
                setDraft({
                  ...draft,
                  currencyCode: e.target.value,
                  currencySymbol: preset ? preset.symbol : e.target.value,
                });
              }}
              className="w-full px-3 py-2 border border-[var(--studio-border-strong)] text-sm bg-[var(--studio-surface-muted)] text-[var(--studio-ink)]"
            >
              {CURRENCY_PRESETS.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* SEO & Analytics */}
        <div className="border-t border-[var(--studio-border)] pt-5 space-y-4">
          <h3 className="text-sm font-semibold text-[var(--studio-ink)]">SEO, Search Console &amp; Analytics</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-[var(--studio-ink-muted)] mb-1">Homepage SEO Title (30–60 chars)</label>
              <input
                type="text"
                value={draft.seoTitle}
                onChange={(e) => setDraft({ ...draft, seoTitle: e.target.value })}
                className="w-full px-3 py-2 border border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)] text-[var(--studio-ink)] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs text-[var(--studio-ink-muted)] mb-1">Target Keywords (comma-separated)</label>
              <input
                type="text"
                value={draft.seoKeywords}
                onChange={(e) => setDraft({ ...draft, seoKeywords: e.target.value })}
                className="w-full px-3 py-2 border border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)] text-[var(--studio-ink)] text-sm"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs text-[var(--studio-ink-muted)] mb-1">Default Meta Description (120–160 chars)</label>
            <textarea
              rows={2}
              value={draft.seoDescription}
              onChange={(e) => setDraft({ ...draft, seoDescription: e.target.value })}
              className="w-full px-3 py-2 border border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)] text-[var(--studio-ink)] text-sm"
            />
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-[var(--studio-ink-muted)] mb-1">Google Analytics Measurement ID</label>
              <input
                type="text"
                placeholder="G-XXXXXXXXXX"
                value={draft.googleAnalyticsId}
                onChange={(e) => setDraft({ ...draft, googleAnalyticsId: e.target.value })}
                className="w-full px-3 py-2 border border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)] text-[var(--studio-ink)] placeholder:text-[var(--studio-ink-subtle)] text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs text-[var(--studio-ink-muted)] mb-1">Google Search Console Verification</label>
              <input
                type="text"
                placeholder="Verification token"
                value={draft.googleSearchConsoleCode}
                onChange={(e) => setDraft({ ...draft, googleSearchConsoleCode: e.target.value })}
                className="w-full px-3 py-2 border border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)] text-[var(--studio-ink)] placeholder:text-[var(--studio-ink-subtle)] text-sm font-mono"
              />
            </div>
          </div>

          <div className="border border-[var(--studio-border)] bg-[var(--studio-surface-muted)] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-4 min-w-0">
              <div className="w-28 h-16 bg-[#141413] border border-[var(--studio-border)] overflow-hidden shrink-0 flex items-center justify-center">
                {draft.ogImageUrl ? (
                  <MediaFrame
                    src={draft.ogImageUrl}
                    alt="Open Graph share preview"
                    className="w-full h-full"
                    imgClassName="w-full h-full object-cover"
                    lazy={false}
                  />
                ) : (
                  <span className="text-[10px] text-[#D6D3D1] font-mono">No Image</span>
                )}
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[var(--studio-ink)]">Open Graph Share Image</p>
                <p className="text-[11px] text-[var(--studio-ink-subtle)] truncate">
                  {draft.ogImageUrl || 'Used when links to your website are shared on social media.'}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <input
                ref={ogUploadRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/avif,image/gif"
                className="hidden"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  setUploadingOg(true);
                  try {
                    const created = await uploadMediaFiles([file], 'Branding');
                    const asset = created[0];
                    if (!asset) return;
                    const prev = {
                      mediaId: draft.ogImageMediaId,
                      url: draft.ogImageUrl,
                      storagePath: draft.ogImageStoragePath,
                    };
                    const next: SiteSettings = {
                      ...draft,
                      ogImageMediaId: asset.id,
                      ogImageUrl: asset.url,
                      ogImageStoragePath: asset.storagePath || '',
                    };
                    await saveSiteSettings(next);
                    setDraft(next);
                    if (prev.mediaId !== asset.id && (prev.mediaId || prev.url || prev.storagePath)) {
                      await deleteMediaAssetIfUnused(prev, next);
                    }
                    onNotify('success', 'Open Graph share image uploaded and saved.');
                  } catch (err) {
                    const detail = extractErrorMessage(err);
                    onNotify('error', detail ? `Failed to upload OG image: ${detail}` : 'Failed to upload OG image.');
                  } finally {
                    setUploadingOg(false);
                    if (ogUploadRef.current) ogUploadRef.current.value = '';
                  }
                }}
              />
              <button
                type="button"
                disabled={uploadingOg}
                onClick={() => ogUploadRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-2 bg-[#B45309] hover:bg-[#92400E] disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>{uploadingOg ? 'Uploading...' : draft.ogImageUrl ? 'Replace' : 'Upload'}</span>
              </button>
              <button
                type="button"
                onClick={() => setPickerOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 border border-[var(--studio-border-strong)] bg-[var(--studio-surface)] hover:border-[var(--studio-bronze)] text-xs font-medium text-[var(--studio-ink)] cursor-pointer"
              >
                <ImageIcon className="w-3.5 h-3.5" /> Library
              </button>
              {draft.ogImageUrl && (
                <button
                  type="button"
                  onClick={async () => {
                    const prev = {
                      mediaId: draft.ogImageMediaId,
                      url: draft.ogImageUrl,
                      storagePath: draft.ogImageStoragePath,
                    };
                    const next: SiteSettings = {
                      ...draft,
                      ogImageMediaId: '',
                      ogImageUrl: '',
                      ogImageStoragePath: '',
                    };
                    try {
                      await saveSiteSettings(next);
                      setDraft(next);
                      await deleteMediaAssetIfUnused(prev, next);
                      onNotify('success', 'Open Graph share image removed.');
                    } catch (err) {
                      const detail = extractErrorMessage(err);
                      onNotify('error', detail ? `Failed to remove OG image: ${detail}` : 'Failed to remove OG image.');
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 border border-[var(--studio-error-border)] text-[var(--studio-error-text)] hover:bg-[var(--studio-error-bg)] text-xs font-medium cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Remove
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Email Notifications Configuration */}
        <div className="border-t border-[var(--studio-border)] pt-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-[var(--studio-ink)]">Transactional Email Notifications (Hostinger SMTP)</h3>
              <p className="text-xs text-[var(--studio-ink-subtle)] mt-0.5">
                SMTP Status:{' '}
                <strong className={emailStatus?.configured ? 'text-[var(--studio-success-text)]' : 'text-[var(--studio-warning-text)]'}>
                  {emailStatus
                    ? emailStatus.configured
                      ? `Configured (${emailStatus.fromAddress} via ${emailStatus.smtpHost}:${emailStatus.smtpPort})`
                      : `Not Configured (${emailStatus.reason || 'Set SMTP_PASS for bookings@amanistudios.live in server secrets'})`
                    : 'Checking server configuration...'}
                </strong>
              </p>
              {emailStatus && (
                <p className="text-[11px] font-mono text-[var(--studio-ink-subtle)] mt-1">
                  Account: {emailStatus.smtpUser} · Host: {emailStatus.smtpHost}:{emailStatus.smtpPort} ({emailStatus.smtpSecure ? 'SSL/TLS' : 'STARTTLS'})
                </p>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={verifyingSmtp}
                onClick={() => void handleVerifySmtp()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-[var(--studio-border-strong)] hover:bg-[var(--studio-surface-muted)] text-xs font-medium text-[var(--studio-ink)] cursor-pointer"
              >
                <span>{verifyingSmtp ? 'Verifying...' : 'Verify SMTP Connection'}</span>
              </button>
              <button
                type="button"
                disabled={testingEmail}
                onClick={() => void handleSendTestEmail()}
                className="inline-flex items-center gap-1.5 px-4 py-2 border border-[var(--studio-border-strong)] hover:bg-[var(--studio-surface-muted)] text-xs font-medium text-[var(--studio-ink)] cursor-pointer"
              >
                <Mail className="w-3.5 h-3.5" />
                <span>{testingEmail ? 'Sending Test...' : 'Send Test Email'}</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-center">
            <div>
              <label className="block text-xs text-[var(--studio-ink-muted)] mb-1">Admin Notification Recipient Email</label>
              <input
                type="email"
                value={draft.adminNotifyEmail}
                onChange={(e) => setDraft({ ...draft, adminNotifyEmail: e.target.value })}
                className="w-full px-3 py-2 border border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)] text-[var(--studio-ink)] text-sm"
              />
            </div>
            <label className="inline-flex items-center gap-2 text-xs text-[var(--studio-ink)] pt-4 cursor-pointer">
              <input
                type="checkbox"
                checked={draft.notifyOnNewBooking}
                onChange={(e) => setDraft({ ...draft, notifyOnNewBooking: e.target.checked })}
              />
              <span>Email Admin on New Booking Request</span>
            </label>
            <label className="inline-flex items-center gap-2 text-xs text-[var(--studio-ink)] pt-4 cursor-pointer">
              <input
                type="checkbox"
                checked={draft.sendCustomerAckEmail}
                onChange={(e) => setDraft({ ...draft, sendCustomerAckEmail: e.target.checked })}
              />
              <span>Send Customer Acknowledgement Email</span>
            </label>
          </div>
        </div>
      </div>

      {/* Authorized Admin Accounts */}
      <div className="bg-[var(--studio-surface)] border border-[var(--studio-border)] p-6 space-y-5">
        <div className="flex items-center gap-2 border-b border-[var(--studio-border)] pb-4">
          <Shield className="w-5 h-5 text-[var(--studio-bronze)]" />
          <div>
            <h2 className="text-lg font-semibold text-[var(--studio-ink)]">Authorized Administrator Accounts</h2>
            <p className="text-xs text-[var(--studio-ink-subtle)]">
              Grant or revoke Google Sign-In dashboard access. Enforced both in Firestore Security Rules and Express API verification.
            </p>
          </div>
        </div>

        {isOwner ? (
          <form onSubmit={handleAddAdmin} className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end bg-[var(--studio-surface-muted)] p-4 border border-[var(--studio-border)]">
            <div className="sm:col-span-5">
              <label className="block text-xs text-[var(--studio-ink-muted)] mb-1">Google Account Email *</label>
              <input
                type="email"
                required
                placeholder="colleague@amanistudios.live"
                value={newAdminEmail}
                onChange={(e) => setNewAdminEmail(e.target.value)}
                className="w-full px-3 py-2 bg-[var(--studio-surface)] text-[var(--studio-ink)] placeholder:text-[var(--studio-ink-subtle)] border border-[var(--studio-border-strong)] text-sm"
              />
            </div>
            <div className="sm:col-span-3">
              <label className="block text-xs text-[var(--studio-ink-muted)] mb-1">Display Name</label>
              <input
                type="text"
                placeholder="Studio Coordinator"
                value={newAdminName}
                onChange={(e) => setNewAdminName(e.target.value)}
                className="w-full px-3 py-2 bg-[var(--studio-surface)] text-[var(--studio-ink)] placeholder:text-[var(--studio-ink-subtle)] border border-[var(--studio-border-strong)] text-sm"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs text-[var(--studio-ink-muted)] mb-1">Role</label>
              <select
                value={newAdminRole}
                onChange={(e) => setNewAdminRole(e.target.value as AdminRole)}
                className="w-full px-3 py-2 bg-[var(--studio-surface)] text-[var(--studio-ink)] border border-[var(--studio-border-strong)] text-sm"
              >
                <option value="admin">Admin</option>
                <option value="editor">Editor</option>
              </select>
            </div>
            <button
              type="submit"
              className="sm:col-span-2 py-2 px-4 bg-[var(--studio-primary-bg)] hover:bg-[#B45309] text-[var(--studio-primary-text)] hover:text-white text-xs font-semibold inline-flex items-center justify-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Authorize
            </button>
          </form>
        ) : (
          <div className="bg-[var(--studio-surface-muted)] border border-[var(--studio-border)] p-4 text-xs text-[var(--studio-ink-muted)]">
            Administrator provisioning and access revocation are restricted strictly to the primary studio owner account.
          </div>
        )}

        <table className="w-full text-left text-sm border-collapse">
          <thead>
            <tr className="border-b border-[var(--studio-border)] text-xs font-mono text-[var(--studio-ink-subtle)]">
              <th className="py-2">Email</th>
              <th className="py-2">Name</th>
              <th className="py-2">Role</th>
              <th className="py-2">Added By</th>
              <th className="py-2 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--studio-border)]">
            {adminUsers.map((adm) => {
              const isProtected =
                isBootstrapOwnerEmail(adm.email) ||
                adm.email.toLowerCase() === (user?.email || '').toLowerCase();
              return (
                <tr key={adm.id}>
                  <td className="py-2.5 font-medium text-[var(--studio-ink)]">{adm.email}</td>
                  <td className="py-2.5 text-[var(--studio-ink-muted)]">{adm.name}</td>
                  <td className="py-2.5 font-mono text-xs uppercase text-[var(--studio-bronze)]">{adm.role}</td>
                  <td className="py-2.5 text-xs text-[var(--studio-ink-subtle)]">{adm.addedBy}</td>
                  <td className="py-2.5 text-right">
                    {isProtected ? (
                      <span className="text-xs text-[var(--studio-ink-subtle)]">Protected</span>
                    ) : !isOwner ? (
                      <span className="text-xs text-[var(--studio-ink-subtle)]">Owner only</span>
                    ) : (
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await removeAdminUser(adm.id);
                            onNotify('success', `Revoked admin access for ${adm.email}.`);
                          } catch (err) {
                            const detail = extractErrorMessage(err);
                            onNotify(
                              'error',
                              detail ? `Failed to revoke admin access: ${detail}` : `Failed to revoke admin access for ${adm.email}.`
                            );
                          }
                        }}
                        className="text-[#DC2626] dark:text-[#F87171] p-1 cursor-pointer"
                        aria-label={`Revoke admin access for ${adm.email}`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <MediaPickerModal
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        defaultCategory="About & Studio"
        onSelect={async (asset) => {
          const next = {
            ...draft,
            ogImageMediaId: asset.id,
            ogImageUrl: asset.url,
            ogImageStoragePath: asset.storagePath || '',
          };
          setDraft(next);
          try {
            await saveSiteSettings(next);
            onNotify('success', 'Open Graph share image saved.');
          } catch (err) {
            const detail = extractErrorMessage(err);
            onNotify('error', detail ? `Failed to save Open Graph share image: ${detail}` : 'Failed to save Open Graph share image.');
          }
        }}
      />
    </div>
  );
}
