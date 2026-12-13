import React, { useEffect, useRef, useState } from 'react';
import { Download, Image as ImageIcon, Plus, Save, SlidersHorizontal, Trash2, Upload } from 'lucide-react';
import { useCms } from '../../context/CmsContext';
import { useVerifiedMediaUrl } from '../../hooks/useVerifiedMediaUrl';
import {
  getAspectClassForOrientation,
  getMediaObjectStyle,
  normalizeMediaFraming,
} from '../../lib/mediaFraming';
import { formatTimestamp } from '../../lib/validation';
import type { HeroSlide, MediaAsset, SiteSettings } from '../../types/cms';
import { MediaFrame } from '../MediaFrame';
import { MediaFramingControls } from './MediaFramingControls';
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

export function AdminHeaderNavEditor({ onNotify }: PanelProps) {
  const { settings, saveSiteSettings, uploadMediaFiles, deleteMediaAsset, deleteMediaAssetIfUnused } = useCms();
  const [draft, setDraft] = useState<SiteSettings>(settings);
  const [pickerTarget, setPickerTarget] = useState<'logo' | 'favicon' | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploadingTarget, setUploadingTarget] = useState<'logo' | 'favicon' | null>(null);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [brandUploadError, setBrandUploadError] = useState<{ target: 'logo' | 'favicon'; message: string } | null>(null);
  const logoUploadInputRef = useRef<HTMLInputElement>(null);
  const faviconUploadInputRef = useRef<HTMLInputElement>(null);
  const uploadInFlightRef = useRef(false);
  const {
    resolvedUrl: verifiedLogoUrl,
    hasError: logoError,
    isVerifying: logoVerifying,
    markLoaded: markLogoLoaded,
    markFailed: markLogoFailed,
    retry: retryLogo,
  } = useVerifiedMediaUrl(draft.logoUrl, 'image');
  const {
    resolvedUrl: verifiedFaviconUrl,
    hasError: faviconError,
    isVerifying: faviconVerifying,
    markLoaded: markFaviconLoaded,
    markFailed: markFaviconFailed,
    retry: retryFavicon,
  } = useVerifiedMediaUrl(draft.faviconUrl, 'image');

  useEffect(() => {
    setDraft(settings);
  }, [settings]);

  const handleDirectBrandUpload = async (target: 'logo' | 'favicon', files: FileList | null) => {
    if (!files || !files[0] || uploadInFlightRef.current) return;
    const file = files[0];
    uploadInFlightRef.current = true;
    setBrandUploadError(null);
    setUploadingTarget(target);
    setUploadProgress(5);

    const previousTarget =
      target === 'logo'
        ? { mediaId: draft.logoMediaId, url: draft.logoUrl, storagePath: draft.logoStoragePath }
        : { mediaId: draft.faviconMediaId, url: draft.faviconUrl, storagePath: draft.faviconStoragePath };

    let uploadedAsset: MediaAsset | null = null;
    try {
      const framing =
        target === 'logo'
          ? normalizeMediaFraming(draft.logoFraming, 'square')
          : undefined;
      const created = await uploadMediaFiles(
        [file],
        'Branding',
        framing,
        (pct) => setUploadProgress(Math.min(95, pct))
      );
      if (!created[0]) {
        throw new Error('Upload completed without returning a media record.');
      }
      uploadedAsset = created[0];

      const next: SiteSettings =
        target === 'logo'
          ? {
              ...draft,
              logoMediaId: uploadedAsset.id,
              logoUrl: uploadedAsset.url,
              logoStoragePath: uploadedAsset.storagePath || '',
              logoFraming: normalizeMediaFraming(uploadedAsset.framing || draft.logoFraming, 'square'),
            }
          : {
              ...draft,
              faviconMediaId: uploadedAsset.id,
              faviconUrl: uploadedAsset.url,
              faviconStoragePath: uploadedAsset.storagePath || '',
            };

      await saveSiteSettings(next);
      setUploadProgress(100);
      setDraft(next);

      if (
        previousTarget.mediaId !== uploadedAsset.id &&
        (previousTarget.mediaId || previousTarget.url || previousTarget.storagePath)
      ) {
        await deleteMediaAssetIfUnused(previousTarget, next);
      }

      onNotify(
        'success',
        target === 'logo'
          ? 'Studio logo permanently uploaded and published to header and footer.'
          : 'Website favicon permanently uploaded and published.'
      );
    } catch (err) {
      if (uploadedAsset) {
        await deleteMediaAsset(uploadedAsset).catch(() => undefined);
      }
      const detail = extractErrorMessage(err) || 'Upload failed. Please check the file type and size and try again.';
      setBrandUploadError({ target, message: detail });
      onNotify('error', detail);
    } finally {
      uploadInFlightRef.current = false;
      setUploadingTarget(null);
      setUploadProgress(0);
      if (logoUploadInputRef.current) logoUploadInputRef.current.value = '';
      if (faviconUploadInputRef.current) faviconUploadInputRef.current.value = '';
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await saveSiteSettings(draft);
      onNotify('success', 'Header, navigation, and announcement settings saved.');
    } catch (err) {
      const detail = extractErrorMessage(err);
      onNotify('error', detail ? `Failed to save header settings: ${detail}` : 'Failed to save header settings.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="bg-[var(--studio-surface)] border border-[var(--studio-border)] p-6 space-y-6">
      <div className="flex items-center justify-between border-b border-[var(--studio-border)] pb-4">
        <div>
          <h2 className="text-lg font-semibold text-[var(--studio-ink)]">Header, Logo &amp; Navigation</h2>
          <p className="text-xs text-[var(--studio-ink-subtle)]">
            Replace the studio logo, manage navigation links, and configure the announcement bar.
          </p>
        </div>
        <button
          type="button"
          disabled={saving}
          onClick={() => void handleSave()}
          className="inline-flex items-center gap-2 px-4 py-2 bg-[var(--studio-primary-bg)] hover:bg-[#B45309] text-[var(--studio-primary-text)] hover:text-white text-xs font-semibold cursor-pointer"
        >
          <Save className="w-3.5 h-3.5" />
          <span>{saving ? 'Saving...' : 'Save Header Settings'}</span>
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div>
          <label className="block text-xs font-medium text-[var(--studio-ink-secondary)] mb-1">Company Name</label>
          <input
            type="text"
            value={draft.companyName}
            onChange={(e) => setDraft({ ...draft, companyName: e.target.value })}
            className="w-full px-3 py-2 border border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)] text-[var(--studio-ink)] text-sm"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-[var(--studio-ink-secondary)] mb-1">Studio Tagline</label>
          <input
            type="text"
            value={draft.tagline}
            onChange={(e) => setDraft({ ...draft, tagline: e.target.value })}
            className="w-full px-3 py-2 border border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)] text-[var(--studio-ink)] text-sm"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="border border-[var(--studio-border)] p-4 space-y-3 bg-[var(--studio-surface-muted)]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[var(--studio-ink)]">Header &amp; Footer Logo</span>
            <div className="flex flex-wrap items-center gap-2">
              {draft.logoUrl && (
                <button
                  type="button"
                  disabled={uploadingTarget !== null}
                  onClick={async () => {
                    const prev = {
                      mediaId: draft.logoMediaId,
                      url: draft.logoUrl,
                      storagePath: draft.logoStoragePath,
                    };
                    const next: SiteSettings = {
                      ...draft,
                      logoUrl: '',
                      logoMediaId: '',
                      logoStoragePath: '',
                    };
                    delete next.logoFraming;
                    try {
                      await saveSiteSettings(next);
                      setDraft(next);
                      await deleteMediaAssetIfUnused(prev, next);
                      onNotify('success', 'Logo cleared from header and footer.');
                    } catch (err) {
                      const detail = extractErrorMessage(err);
                      onNotify('error', detail ? `Failed to clear logo: ${detail}` : 'Failed to clear logo.');
                    }
                  }}
                  className="text-xs text-[#DC2626] dark:text-[#F87171] disabled:opacity-50 cursor-pointer"
                >
                  Clear
                </button>
              )}
              <input
                ref={logoUploadInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/avif,image/gif"
                className="hidden"
                onChange={(e) => void handleDirectBrandUpload('logo', e.target.files)}
              />
              <button
                type="button"
                disabled={uploadingTarget !== null}
                onClick={() => logoUploadInputRef.current?.click()}
                className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#B45309] hover:bg-[#92400E] disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
              >
                <Upload className="w-3 h-3" />
                <span>
                  {uploadingTarget === 'logo'
                    ? `Uploading ${uploadProgress}%`
                    : draft.logoUrl
                      ? 'Replace Logo'
                      : 'Upload Logo'}
                </span>
              </button>
              <button
                type="button"
                disabled={uploadingTarget !== null}
                onClick={() => setPickerTarget('logo')}
                className="inline-flex items-center gap-1 text-xs font-medium text-[var(--studio-bronze)] disabled:opacity-50 cursor-pointer"
              >
                <ImageIcon className="w-3.5 h-3.5" /> Library
              </button>
            </div>
          </div>
          {uploadingTarget === 'logo' && (
            <div className="space-y-1">
              <div className="flex justify-between text-[11px] font-mono text-[var(--studio-ink-muted)]">
                <span>Saving logo to persistent storage...</span>
                <span>{uploadProgress}%</span>
              </div>
              <div className="w-full h-1.5 bg-[var(--studio-border)] overflow-hidden">
                <div
                  className="h-full bg-[#B45309] transition-all duration-200"
                  style={{ width: `${Math.max(8, uploadProgress)}%` }}
                />
              </div>
            </div>
          )}
          {brandUploadError?.target === 'logo' && (
            <div className="px-3 py-2 bg-[var(--studio-error-bg)] border border-[var(--studio-error-border)] text-xs text-[var(--studio-error-text)]">
              {brandUploadError.message}
            </div>
          )}
          {draft.logoUrl ? (
            <div className="space-y-3">
              {logoError ? (
                <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-[var(--studio-error-bg)] border border-[var(--studio-error-border)] text-xs text-[var(--studio-error-text)]">
                  <span>Logo image file is missing — please upload or select a replacement logo.</span>
                  <div className="flex items-center gap-3 shrink-0">
                    <button
                      type="button"
                      onClick={retryLogo}
                      className="font-semibold underline cursor-pointer"
                    >
                      Retry
                    </button>
                    <button
                      type="button"
                      disabled={uploadingTarget !== null}
                      onClick={() => logoUploadInputRef.current?.click()}
                      className="font-semibold text-[var(--studio-bronze)] underline cursor-pointer"
                    >
                      Upload Logo
                    </button>
                  </div>
                </div>
              ) : verifiedLogoUrl ? (
                <>
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="w-11 h-11 rounded-full overflow-hidden shrink-0 border border-[var(--studio-border)] bg-[var(--studio-surface)] flex items-center justify-center">
                        <img
                          src={verifiedLogoUrl}
                          alt="Logo preview"
                          referrerPolicy="no-referrer"
                          onLoad={markLogoLoaded}
                          onError={markLogoFailed}
                          style={getMediaObjectStyle(draft.logoFraming)}
                          className={`w-full h-full transition-opacity ${
                            draft.logoFraming?.fitMode === 'contain' ? 'object-contain' : 'object-cover'
                          } ${logoVerifying ? 'opacity-70' : 'opacity-100'}`}
                        />
                      </span>
                      <span className="font-editorial text-lg font-semibold text-[var(--studio-ink)] truncate">
                        {draft.companyName || 'Amani Studio'}
                      </span>
                    </div>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void handleSave()}
                      className="shrink-0 px-3 py-1.5 bg-[var(--studio-primary-bg)] hover:bg-[#B45309] disabled:opacity-60 text-[var(--studio-primary-text)] hover:text-white text-[11px] font-semibold cursor-pointer"
                    >
                      {saving ? 'Saving...' : 'Apply Fit to Live Site'}
                    </button>
                  </div>
                  <MediaFramingControls
                    imageUrl={draft.logoUrl}
                    alt="Studio logo fit preview"
                    value={draft.logoFraming}
                    onChange={(nextFraming) => setDraft({ ...draft, logoFraming: nextFraming })}
                    variant="circle"
                    allowOrientation={false}
                    title="Logo Fit Inside Circle"
                  />
                </>
              ) : (
                <div className="flex items-center gap-3">
                  <span className="w-11 h-11 rounded-full border border-[var(--studio-border-strong)] bg-[var(--studio-surface-warm)] shrink-0 flex items-center justify-center font-editorial text-sm font-semibold text-[var(--studio-ink-secondary)] animate-pulse">
                    {(draft.companyName || 'Amani Studio')
                      .trim()
                      .split(/\s+/)
                      .filter(Boolean)
                      .slice(0, 2)
                      .map((p) => p[0] ?? '')
                      .join('')
                      .toUpperCase() || 'AS'}
                  </span>
                  <p className="text-xs text-[var(--studio-ink-subtle)]">Verifying logo file...</p>
                </div>
              )}
              <p className="text-[11px] text-[var(--studio-ink-subtle)] truncate">{draft.logoUrl}</p>
            </div>
          ) : (
            <div className="flex items-center gap-3">
              <span className="w-11 h-11 rounded-full border border-[var(--studio-border-strong)] bg-[var(--studio-surface-warm)] shrink-0 flex items-center justify-center font-editorial text-sm font-semibold text-[var(--studio-ink-secondary)]">
                {(draft.companyName || 'Amani Studio')
                  .trim()
                  .split(/\s+/)
                  .filter(Boolean)
                  .slice(0, 2)
                  .map((p) => p[0] ?? '')
                  .join('')
                  .toUpperCase() || 'AS'}
              </span>
              <p className="text-xs text-[var(--studio-ink-subtle)]">
                Circular logo slot reserved to the left of &ldquo;{draft.companyName || 'Amani Studio'}&rdquo;.
              </p>
            </div>
          )}
        </div>

        <div className="border border-[var(--studio-border)] p-4 space-y-3 bg-[var(--studio-surface-muted)]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[var(--studio-ink)]">Website Favicon</span>
            <div className="flex flex-wrap items-center gap-2">
              {draft.faviconUrl && (
                <button
                  type="button"
                  disabled={uploadingTarget !== null}
                  onClick={async () => {
                    const prev = {
                      mediaId: draft.faviconMediaId,
                      url: draft.faviconUrl,
                      storagePath: draft.faviconStoragePath,
                    };
                    const next: SiteSettings = {
                      ...draft,
                      faviconUrl: '',
                      faviconMediaId: '',
                      faviconStoragePath: '',
                    };
                    try {
                      await saveSiteSettings(next);
                      setDraft(next);
                      await deleteMediaAssetIfUnused(prev, next);
                      onNotify('success', 'Favicon cleared.');
                    } catch (err) {
                      const detail = extractErrorMessage(err);
                      onNotify('error', detail ? `Failed to clear favicon: ${detail}` : 'Failed to clear favicon.');
                    }
                  }}
                  className="text-xs text-[#DC2626] dark:text-[#F87171] disabled:opacity-50 cursor-pointer"
                >
                  Clear
                </button>
              )}
              <input
                ref={faviconUploadInputRef}
                type="file"
                accept="image/png,image/x-icon,image/vnd.microsoft.icon,image/webp,image/jpeg"
                className="hidden"
                onChange={(e) => void handleDirectBrandUpload('favicon', e.target.files)}
              />
              <button
                type="button"
                disabled={uploadingTarget !== null}
                onClick={() => faviconUploadInputRef.current?.click()}
                className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#B45309] hover:bg-[#92400E] disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
              >
                <Upload className="w-3 h-3" />
                <span>
                  {uploadingTarget === 'favicon'
                    ? `Uploading ${uploadProgress}%`
                    : draft.faviconUrl
                      ? 'Replace Favicon'
                      : 'Upload Favicon'}
                </span>
              </button>
              <button
                type="button"
                disabled={uploadingTarget !== null}
                onClick={() => setPickerTarget('favicon')}
                className="inline-flex items-center gap-1 text-xs font-medium text-[var(--studio-bronze)] disabled:opacity-50 cursor-pointer"
              >
                <ImageIcon className="w-3.5 h-3.5" /> Library
              </button>
            </div>
          </div>
          {uploadingTarget === 'favicon' && (
            <div className="space-y-1">
              <div className="flex justify-between text-[11px] font-mono text-[var(--studio-ink-muted)]">
                <span>Saving favicon to persistent storage...</span>
                <span>{uploadProgress}%</span>
              </div>
              <div className="w-full h-1.5 bg-[var(--studio-border)] overflow-hidden">
                <div
                  className="h-full bg-[#B45309] transition-all duration-200"
                  style={{ width: `${Math.max(8, uploadProgress)}%` }}
                />
              </div>
            </div>
          )}
          {brandUploadError?.target === 'favicon' && (
            <div className="px-3 py-2 bg-[var(--studio-error-bg)] border border-[var(--studio-error-border)] text-xs text-[var(--studio-error-text)]">
              {brandUploadError.message}
            </div>
          )}
          {draft.faviconUrl ? (
            faviconError ? (
              <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-[var(--studio-error-bg)] border border-[var(--studio-error-border)] text-xs text-[var(--studio-error-text)]">
                <span>Favicon image file is missing — please upload or select a replacement favicon.</span>
                <div className="flex items-center gap-3 shrink-0">
                  <button
                    type="button"
                    onClick={retryFavicon}
                    className="font-semibold underline cursor-pointer"
                  >
                    Retry
                  </button>
                  <button
                    type="button"
                    disabled={uploadingTarget !== null}
                    onClick={() => faviconUploadInputRef.current?.click()}
                    className="font-semibold text-[var(--studio-bronze)] underline cursor-pointer"
                  >
                    Upload Favicon
                  </button>
                </div>
              </div>
            ) : verifiedFaviconUrl ? (
              <img
                src={verifiedFaviconUrl}
                alt="Favicon preview"
                referrerPolicy="no-referrer"
                onLoad={markFaviconLoaded}
                onError={markFaviconFailed}
                className={`h-10 w-10 object-contain bg-[var(--studio-surface)] border border-[var(--studio-border)] p-1 transition-opacity ${
                  faviconVerifying ? 'opacity-70' : 'opacity-100'
                }`}
              />
            ) : (
              <p className="text-xs text-[var(--studio-ink-subtle)]">Verifying favicon file...</p>
            )
          ) : (
            <p className="text-xs text-[var(--studio-ink-subtle)]">No custom favicon selected yet.</p>
          )}
        </div>
      </div>

      {/* Announcement Bar */}
      <div className="border-t border-[var(--studio-border)] pt-5 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-[var(--studio-ink)]">Top Announcement Bar</h3>
          <label className="inline-flex items-center gap-2 text-xs font-medium text-[var(--studio-ink)] cursor-pointer">
            <input
              type="checkbox"
              checked={draft.announcementEnabled}
              onChange={(e) => setDraft({ ...draft, announcementEnabled: e.target.checked })}
              className="accent-[#B45309]"
            />
            <span>Show Announcement Bar</span>
          </label>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="md:col-span-2">
            <label className="block text-xs text-[var(--studio-ink-muted)] mb-1">Announcement Message</label>
            <input
              type="text"
              value={draft.announcementText}
              onChange={(e) => setDraft({ ...draft, announcementText: e.target.value })}
              className="w-full px-3 py-2 border border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)] text-[var(--studio-ink)] text-sm"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-xs text-[var(--studio-ink-muted)] mb-1">Link Label</label>
              <input
                type="text"
                value={draft.announcementLinkText}
                onChange={(e) => setDraft({ ...draft, announcementLinkText: e.target.value })}
                className="w-full px-3 py-2 border border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)] text-[var(--studio-ink)] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs text-[var(--studio-ink-muted)] mb-1">Destination</label>
              <input
                type="text"
                value={draft.announcementLinkHref}
                onChange={(e) => setDraft({ ...draft, announcementLinkHref: e.target.value })}
                className="w-full px-3 py-2 border border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)] text-[var(--studio-ink)] text-sm"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Navigation Links */}
      <div className="border-t border-[var(--studio-border)] pt-5 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-[var(--studio-ink)]">Navigation Links</h3>
          <button
            type="button"
            onClick={() =>
              setDraft({
                ...draft,
                navLinks: [
                  ...draft.navLinks,
                  { id: `nav_${Date.now()}`, label: 'New Link', href: '/#services', visible: true },
                ],
              })
            }
            className="inline-flex items-center gap-1 text-xs font-medium text-[var(--studio-bronze)] cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> Add Nav Link
          </button>
        </div>

        <div className="space-y-2">
          {draft.navLinks.map((link, idx) => (
            <div key={link.id} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center bg-[var(--studio-surface-muted)] p-2.5 border border-[var(--studio-border)]">
              <input
                type="text"
                value={link.label}
                onChange={(e) => {
                  const next = [...draft.navLinks];
                  next[idx] = { ...link, label: e.target.value };
                  setDraft({ ...draft, navLinks: next });
                }}
                placeholder="Label"
                className="sm:col-span-4 px-2.5 py-1.5 bg-[var(--studio-surface)] text-[var(--studio-ink)] placeholder:text-[var(--studio-ink-subtle)] border border-[var(--studio-border-strong)] text-xs"
              />
              <input
                type="text"
                value={link.href}
                onChange={(e) => {
                  const next = [...draft.navLinks];
                  next[idx] = { ...link, href: e.target.value };
                  setDraft({ ...draft, navLinks: next });
                }}
                placeholder="/#section or /services/photography"
                className="sm:col-span-5 px-2.5 py-1.5 bg-[var(--studio-surface)] text-[var(--studio-ink)] placeholder:text-[var(--studio-ink-subtle)] border border-[var(--studio-border-strong)] text-xs font-mono"
              />
              <label className="sm:col-span-2 inline-flex items-center gap-1.5 text-xs text-[var(--studio-ink)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={link.visible}
                  onChange={(e) => {
                    const next = [...draft.navLinks];
                    next[idx] = { ...link, visible: e.target.checked };
                    setDraft({ ...draft, navLinks: next });
                  }}
                />
                <span>Visible</span>
              </label>
              <button
                type="button"
                onClick={() =>
                  setDraft({
                    ...draft,
                    navLinks: draft.navLinks.filter((n) => n.id !== link.id),
                  })
                }
                className="sm:col-span-1 text-[#DC2626] dark:text-[#F87171] justify-self-end cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>
      </div>

      <MediaPickerModal
        open={pickerTarget !== null}
        onClose={() => setPickerTarget(null)}
        defaultCategory="Branding"
        framingVariant={pickerTarget === 'logo' ? 'circle' : 'frame'}
        allowOrientation={false}
        defaultAspectClass="aspect-square"
        onSelect={async (asset: MediaAsset) => {
          const target = pickerTarget;
          if (target === 'logo') {
            const prev = {
              mediaId: draft.logoMediaId,
              url: draft.logoUrl,
              storagePath: draft.logoStoragePath,
            };
            const next: SiteSettings = {
              ...draft,
              logoMediaId: asset.id,
              logoUrl: asset.url,
              logoStoragePath: asset.storagePath || '',
              logoFraming: normalizeMediaFraming(asset.framing, 'square'),
            };
            try {
              await saveSiteSettings(next);
              setDraft(next);
              if (prev.mediaId !== asset.id && (prev.mediaId || prev.url || prev.storagePath)) {
                await deleteMediaAssetIfUnused(prev, next);
              }
              onNotify('success', 'Studio logo and framing saved and published to the website.');
            } catch (err) {
              const detail = extractErrorMessage(err);
              onNotify(
                'error',
                detail
                  ? `Logo selected, but failed to save to site settings: ${detail}`
                  : 'Logo selected, but failed to save to site settings.'
              );
            }
          } else if (target === 'favicon') {
            const prev = {
              mediaId: draft.faviconMediaId,
              url: draft.faviconUrl,
              storagePath: draft.faviconStoragePath,
            };
            const next: SiteSettings = {
              ...draft,
              faviconMediaId: asset.id,
              faviconUrl: asset.url,
              faviconStoragePath: asset.storagePath || '',
            };
            try {
              await saveSiteSettings(next);
              setDraft(next);
              if (prev.mediaId !== asset.id && (prev.mediaId || prev.url || prev.storagePath)) {
                await deleteMediaAssetIfUnused(prev, next);
              }
              onNotify('success', 'Website favicon saved and published.');
            } catch (err) {
              const detail = extractErrorMessage(err);
              onNotify(
                'error',
                detail
                  ? `Favicon selected, but failed to save to site settings: ${detail}`
                  : 'Favicon selected, but failed to save to site settings.'
              );
            }
          }
        }}
      />
    </div>
  );
}

export function AdminHeroCarouselEditor({ onNotify }: PanelProps) {
  const { heroSlides, settings, saveHeroSlide, saveSiteSettings } = useCms();
  const [slidesDraft, setSlidesDraft] = useState<HeroSlide[]>(heroSlides);
  const [intervalMs, setIntervalMs] = useState(settings.heroIntervalMs);
  const [pickerSlideId, setPickerSlideId] = useState<string | null>(null);
  const [expandedFramingSlideId, setExpandedFramingSlideId] = useState<string | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);

  useEffect(() => {
    setSlidesDraft(heroSlides);
  }, [heroSlides]);

  useEffect(() => {
    setIntervalMs(settings.heroIntervalMs);
  }, [settings.heroIntervalMs]);

  const handleSaveSlide = async (slide: HeroSlide) => {
    setSavingId(slide.id);
    try {
      await saveHeroSlide(slide);
      onNotify('success', `Hero Slide "${slide.title}" updated.`);
    } catch (err) {
      const detail = extractErrorMessage(err);
      onNotify('error', detail ? `Failed to update hero slide: ${detail}` : 'Failed to update hero slide.');
    } finally {
      setSavingId(null);
    }
  };

  const handleSaveTiming = async () => {
    try {
      await saveSiteSettings({ ...settings, heroIntervalMs: Number(intervalMs) || 6500 });
      onNotify('success', 'Carousel auto-slide interval updated.');
    } catch (err) {
      const detail = extractErrorMessage(err);
      onNotify('error', detail ? `Failed to update timing: ${detail}` : 'Failed to update timing.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-[var(--studio-surface)] border border-[var(--studio-border)] p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-[var(--studio-ink)]">Hero Carousel Slides</h2>
          <p className="text-xs text-[var(--studio-ink-subtle)]">
            Edit slide titles, subtitles, CTAs, images from the Media Library, and automatic slide timing.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <label className="text-xs text-[var(--studio-ink-secondary)]">Slide Interval (ms):</label>
          <input
            type="number"
            min={2500}
            max={20000}
            step={500}
            value={intervalMs}
            onChange={(e) => setIntervalMs(Number(e.target.value))}
            className="w-24 px-2.5 py-1.5 border border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)] text-[var(--studio-ink)] text-xs font-mono"
          />
          <button
            type="button"
            onClick={() => void handleSaveTiming()}
            className="px-3.5 py-1.5 bg-[var(--studio-primary-bg)] hover:bg-[#B45309] text-[var(--studio-primary-text)] hover:text-white text-xs font-semibold cursor-pointer"
          >
            Save Timing
          </button>
        </div>
      </div>

      <div className="space-y-4">
        {slidesDraft.map((slide, idx) => (
          <div key={slide.id} className="bg-[var(--studio-surface)] border border-[var(--studio-border)] p-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-4 space-y-3">
              <div className="aspect-[16/9] bg-[#141413] border border-[var(--studio-border)] overflow-hidden">
                <MediaFrame
                  src={slide.imageUrl}
                  alt={slide.altText || slide.title}
                  framing={slide.framing}
                  className="w-full h-full"
                  imgClassName="w-full h-full object-cover"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setPickerSlideId(slide.id)}
                  className="py-2 px-2 border border-[var(--studio-border-strong)] hover:border-[var(--studio-bronze)] text-xs font-medium text-[var(--studio-ink)] flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <ImageIcon className="w-3.5 h-3.5" /> Replace Image
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setExpandedFramingSlideId(expandedFramingSlideId === slide.id ? null : slide.id)
                  }
                  className={`py-2 px-2 border text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer ${
                    expandedFramingSlideId === slide.id
                      ? 'border-[var(--studio-primary-bg)] bg-[var(--studio-primary-bg)] text-[var(--studio-primary-text)]'
                      : 'border-[var(--studio-border-strong)] hover:border-[var(--studio-bronze)] text-[var(--studio-ink)]'
                  }`}
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" /> Adjust Fit
                </button>
              </div>
              {expandedFramingSlideId === slide.id && slide.imageUrl && (
                <MediaFramingControls
                  imageUrl={slide.imageUrl}
                  alt={slide.altText || slide.title}
                  value={slide.framing}
                  onChange={(nextFraming) => {
                    const next = [...slidesDraft];
                    next[idx] = { ...slide, framing: nextFraming };
                    setSlidesDraft(next);
                  }}
                  allowOrientation={false}
                  defaultAspectClass="aspect-[16/9]"
                  title="Slide Photo Fit"
                />
              )}
            </div>

            <div className="lg:col-span-8 space-y-4">
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs text-[var(--studio-bronze)] font-semibold">
                  SLIDE {String(idx + 1).padStart(2, '0')}
                </span>
                <label className="inline-flex items-center gap-2 text-xs text-[var(--studio-ink)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={slide.active}
                    onChange={(e) => {
                      const next = [...slidesDraft];
                      next[idx] = { ...slide, active: e.target.checked };
                      setSlidesDraft(next);
                    }}
                  />
                  <span>Active on Homepage</span>
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs text-[var(--studio-ink-muted)] mb-1">Slide Title</label>
                  <input
                    type="text"
                    value={slide.title}
                    onChange={(e) => {
                      const next = [...slidesDraft];
                      next[idx] = { ...slide, title: e.target.value };
                      setSlidesDraft(next);
                    }}
                    className="w-full px-3 py-2 border border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)] text-[var(--studio-ink)] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[var(--studio-ink-muted)] mb-1">Image Alt Text</label>
                  <input
                    type="text"
                    value={slide.altText}
                    onChange={(e) => {
                      const next = [...slidesDraft];
                      next[idx] = { ...slide, altText: e.target.value };
                      setSlidesDraft(next);
                    }}
                    className="w-full px-3 py-2 border border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)] text-[var(--studio-ink)] text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs text-[var(--studio-ink-muted)] mb-1">Descriptive Subtitle</label>
                <textarea
                  rows={2}
                  value={slide.subtitle}
                  onChange={(e) => {
                    const next = [...slidesDraft];
                    next[idx] = { ...slide, subtitle: e.target.value };
                    setSlidesDraft(next);
                  }}
                  className="w-full px-3 py-2 border border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)] text-[var(--studio-ink)] text-sm"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs text-[var(--studio-ink-muted)] mb-1">CTA Button Text</label>
                  <input
                    type="text"
                    value={slide.ctaText}
                    onChange={(e) => {
                      const next = [...slidesDraft];
                      next[idx] = { ...slide, ctaText: e.target.value };
                      setSlidesDraft(next);
                    }}
                    className="w-full px-3 py-2 border border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)] text-[var(--studio-ink)] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[var(--studio-ink-muted)] mb-1">CTA Destination</label>
                  <input
                    type="text"
                    value={slide.ctaHref}
                    onChange={(e) => {
                      const next = [...slidesDraft];
                      next[idx] = { ...slide, ctaHref: e.target.value };
                      setSlidesDraft(next);
                    }}
                    className="w-full px-3 py-2 border border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)] text-[var(--studio-ink)] text-sm font-mono"
                  />
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={savingId === slide.id}
                  onClick={() => void handleSaveSlide(slide)}
                  className="inline-flex items-center gap-2 px-5 py-2 bg-[var(--studio-primary-bg)] hover:bg-[#B45309] text-[var(--studio-primary-text)] hover:text-white text-xs font-semibold cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{savingId === slide.id ? 'Saving...' : `Save Slide 0${idx + 1}`}</span>
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>

      <MediaPickerModal
        open={pickerSlideId !== null}
        onClose={() => setPickerSlideId(null)}
        defaultCategory="Hero Slides"
        allowOrientation={false}
        defaultAspectClass="aspect-[16/9]"
        onSelect={(asset) => {
          setSlidesDraft((prev) =>
            prev.map((s) =>
              s.id === pickerSlideId
                ? {
                    ...s,
                    mediaId: asset.id,
                    imageUrl: asset.url,
                    altText: asset.altText || s.altText,
                    framing: normalizeMediaFraming(asset.framing),
                  }
                : s
            )
          );
        }}
      />
    </div>
  );
}

export function AdminAboutSocialEditor({ onNotify }: PanelProps) {
  const { settings, saveSiteSettings, deleteMediaAssetIfUnused } = useCms();
  const [draft, setDraft] = useState<SiteSettings>(settings);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setDraft(settings);
  }, [settings]);

  const handleSave = async () => {
    setSaving(true);
    try {
      await saveSiteSettings(draft);
      onNotify('success', 'About section and social media links saved.');
    } catch (err) {
      const detail = extractErrorMessage(err);
      onNotify('error', detail ? `Failed to save About & Social settings: ${detail}` : 'Failed to save About & Social settings.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="bg-[var(--studio-surface)] border border-[var(--studio-border)] p-6 space-y-6">
      <div className="flex items-center justify-between border-b border-[var(--studio-border)] pb-4">
        <div>
          <h2 className="text-lg font-semibold text-[var(--studio-ink)]">About Us &amp; Social Media Panel</h2>
          <p className="text-xs text-[var(--studio-ink-subtle)]">
            Update your studio story, featured photograph, and official social media URLs.
          </p>
        </div>
        <button
          type="button"
          disabled={saving}
          onClick={() => void handleSave()}
          className="inline-flex items-center gap-2 px-4 py-2 bg-[var(--studio-primary-bg)] hover:bg-[#B45309] text-[var(--studio-primary-text)] hover:text-white text-xs font-semibold cursor-pointer"
        >
          <Save className="w-3.5 h-3.5" />
          <span>{saving ? 'Saving...' : 'Save Changes'}</span>
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 space-y-4">
          <div>
            <label className="block text-xs font-medium text-[var(--studio-ink-secondary)] mb-1">About Us Heading</label>
            <input
              type="text"
              value={draft.aboutHeading}
              onChange={(e) => setDraft({ ...draft, aboutHeading: e.target.value })}
              className="w-full px-3 py-2 border border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)] text-[var(--studio-ink)] text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--studio-ink-secondary)] mb-1">Company Description</label>
            <textarea
              rows={4}
              value={draft.aboutDescription}
              onChange={(e) => setDraft({ ...draft, aboutDescription: e.target.value })}
              className="w-full px-3 py-2 border border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)] text-[var(--studio-ink)] text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--studio-ink-secondary)] mb-1">Services Overview</label>
            <textarea
              rows={3}
              value={draft.aboutServicesSummary}
              onChange={(e) => setDraft({ ...draft, aboutServicesSummary: e.target.value })}
              className="w-full px-3 py-2 border border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)] text-[var(--studio-ink)] text-sm"
            />
          </div>
        </div>

        <div className="lg:col-span-5 space-y-3">
          <label className="block text-xs font-medium text-[var(--studio-ink-secondary)]">About Studio Photograph</label>
          <div
            className={`${getAspectClassForOrientation(
              draft.aboutImageFraming?.orientation,
              'aspect-[4/3]'
            )} bg-[#141413] border border-[var(--studio-border)] overflow-hidden`}
          >
            <MediaFrame
              src={draft.aboutImageUrl}
              alt={draft.aboutImageAlt}
              framing={draft.aboutImageFraming}
              className="w-full h-full"
              imgClassName="w-full h-full object-cover"
            />
          </div>
          <button
            type="button"
            onClick={() => setPickerOpen(true)}
            className="w-full py-2 border border-[var(--studio-border-strong)] hover:border-[var(--studio-bronze)] text-xs font-medium text-[var(--studio-ink)] flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <ImageIcon className="w-3.5 h-3.5" /> Choose About Image
          </button>
          {draft.aboutImageUrl && (
            <MediaFramingControls
              imageUrl={draft.aboutImageUrl}
              alt={draft.aboutImageAlt}
              value={draft.aboutImageFraming}
              onChange={(nextFraming) => setDraft({ ...draft, aboutImageFraming: nextFraming })}
              allowOrientation
              defaultAspectClass="aspect-[4/3]"
              title="About Photo Fit & Orientation"
            />
          )}
        </div>
      </div>

      <div className="border-t border-[var(--studio-border)] pt-5 space-y-3">
        <h3 className="text-sm font-semibold text-[var(--studio-ink)]">Official Social Media Links</h3>
        <div className="space-y-2.5">
          {draft.socialLinks.map((soc, idx) => (
            <div key={soc.id} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center bg-[var(--studio-surface-muted)] p-3 border border-[var(--studio-border)]">
              <input
                type="text"
                value={soc.platform}
                onChange={(e) => {
                  const next = [...draft.socialLinks];
                  next[idx] = { ...soc, platform: e.target.value };
                  setDraft({ ...draft, socialLinks: next });
                }}
                className="sm:col-span-2 px-2.5 py-1.5 bg-[var(--studio-surface)] text-[var(--studio-ink)] border border-[var(--studio-border-strong)] text-xs font-medium"
              />
              <input
                type="text"
                value={soc.handle || ''}
                onChange={(e) => {
                  const next = [...draft.socialLinks];
                  next[idx] = { ...soc, handle: e.target.value };
                  setDraft({ ...draft, socialLinks: next });
                }}
                placeholder="@amanistudio"
                className="sm:col-span-3 px-2.5 py-1.5 bg-[var(--studio-surface)] text-[var(--studio-ink)] placeholder:text-[var(--studio-ink-subtle)] border border-[var(--studio-border-strong)] text-xs"
              />
              <input
                type="url"
                value={soc.url}
                onChange={(e) => {
                  const next = [...draft.socialLinks];
                  next[idx] = { ...soc, url: e.target.value };
                  setDraft({ ...draft, socialLinks: next });
                }}
                placeholder="https://..."
                className="sm:col-span-5 px-2.5 py-1.5 bg-[var(--studio-surface)] text-[var(--studio-ink)] placeholder:text-[var(--studio-ink-subtle)] border border-[var(--studio-border-strong)] text-xs font-mono"
              />
              <label className="sm:col-span-2 inline-flex items-center gap-1.5 text-xs text-[var(--studio-ink)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={soc.enabled}
                  onChange={(e) => {
                    const next = [...draft.socialLinks];
                    next[idx] = { ...soc, enabled: e.target.checked };
                    setDraft({ ...draft, socialLinks: next });
                  }}
                />
                <span>Enabled</span>
              </label>
            </div>
          ))}
        </div>
      </div>

      <MediaPickerModal
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        defaultCategory="About & Studio"
        allowOrientation
        defaultAspectClass="aspect-[4/3]"
        onSelect={async (asset) => {
          const prev = {
            mediaId: draft.aboutImageMediaId,
            url: draft.aboutImageUrl,
            storagePath: draft.aboutImageStoragePath,
          };
          const next: SiteSettings = {
            ...draft,
            aboutImageMediaId: asset.id,
            aboutImageUrl: asset.url,
            aboutImageStoragePath: asset.storagePath || '',
            aboutImageAlt: asset.altText || draft.aboutImageAlt,
            aboutImageFraming: normalizeMediaFraming(asset.framing),
          };
          try {
            await saveSiteSettings(next);
            setDraft(next);
            if (prev.mediaId !== asset.id && (prev.mediaId || prev.url || prev.storagePath)) {
              await deleteMediaAssetIfUnused(prev, next);
            }
            onNotify('success', 'About section image and framing saved and published.');
          } catch (err) {
            const detail = extractErrorMessage(err);
            onNotify(
              'error',
              detail
                ? `About image selected, but failed to save: ${detail}`
                : 'About image selected, but failed to save to site settings.'
            );
          }
        }}
      />
    </div>
  );
}

export function AdminInquiriesFooterPanel({ onNotify }: PanelProps) {
  const {
    contactMessages,
    subscribers,
    settings,
    updateContactStatus,
    deleteContactMessage,
    deleteSubscriber,
    saveSiteSettings,
  } = useCms();

  const [subTab, setSubTab] = useState<'messages' | 'newsletter' | 'footer'>('messages');
  const [draft, setDraft] = useState<SiteSettings>(settings);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setDraft(settings);
  }, [settings]);

  const exportSubscribers = () => {
    const csv = [
      'Email,Name,Consent,Source,Date',
      ...subscribers.map(
        (s) =>
          `"${s.email.replace(/"/g, '""')}","${(s.name || '').replace(/"/g, '""')}",${s.consent},"${s.source || 'footer'}","${formatTimestamp(s.createdAt)}"`
      ),
    ].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `amani-studio-subscribers-${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="bg-[var(--studio-surface)] border border-[var(--studio-border)] p-4 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setSubTab('messages')}
          className={`px-4 py-2 text-xs font-medium cursor-pointer ${
            subTab === 'messages' ? 'bg-[var(--studio-primary-bg)] text-[var(--studio-primary-text)]' : 'bg-[var(--studio-surface-muted)] text-[var(--studio-ink-secondary)] hover:text-[var(--studio-ink)]'
          }`}
        >
          Contact Messages ({contactMessages.length})
        </button>
        <button
          type="button"
          onClick={() => setSubTab('newsletter')}
          className={`px-4 py-2 text-xs font-medium cursor-pointer ${
            subTab === 'newsletter' ? 'bg-[var(--studio-primary-bg)] text-[var(--studio-primary-text)]' : 'bg-[var(--studio-surface-muted)] text-[var(--studio-ink-secondary)] hover:text-[var(--studio-ink)]'
          }`}
        >
          Newsletter Subscribers ({subscribers.length})
        </button>
        <button
          type="button"
          onClick={() => setSubTab('footer')}
          className={`px-4 py-2 text-xs font-medium cursor-pointer ${
            subTab === 'footer' ? 'bg-[var(--studio-primary-bg)] text-[var(--studio-primary-text)]' : 'bg-[var(--studio-surface-muted)] text-[var(--studio-ink-secondary)] hover:text-[var(--studio-ink)]'
          }`}
        >
          Footer &amp; Legal Pages
        </button>
      </div>

      {subTab === 'messages' && (
        <div className="bg-[var(--studio-surface)] border border-[var(--studio-border)] divide-y divide-[var(--studio-border)]">
          {contactMessages.length === 0 ? (
            <p className="p-8 text-center text-sm text-[var(--studio-ink-subtle)]">No contact inquiries yet.</p>
          ) : (
            contactMessages.map((m) => (
              <div key={m.id} className="p-5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-[var(--studio-ink)]">
                      {m.subject} — <span className="font-normal text-[var(--studio-ink-muted)]">{m.fullName}</span>
                    </p>
                    <p className="text-xs font-mono text-[var(--studio-ink-subtle)]">
                      {m.email} {m.phone ? `· ${m.phone}` : ''} · {formatTimestamp(m.createdAt)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <select
                      value={m.status}
                      onChange={async (e) => {
                        await updateContactStatus(m.id, e.target.value as 'Unread' | 'Read' | 'Replied');
                        onNotify('success', 'Inquiry status updated.');
                      }}
                      className="px-2.5 py-1 border border-[var(--studio-border-strong)] text-xs bg-[var(--studio-surface-muted)] text-[var(--studio-ink)]"
                    >
                      <option value="Unread">Unread</option>
                      <option value="Read">Read</option>
                      <option value="Replied">Replied</option>
                    </select>
                    <button
                      type="button"
                      onClick={async () => {
                        await deleteContactMessage(m.id);
                        onNotify('success', 'Message deleted.');
                      }}
                      className="p-1.5 text-[#DC2626] dark:text-[#F87171] cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
                <p className="text-sm text-[var(--studio-ink-secondary)] whitespace-pre-wrap">{m.message}</p>
              </div>
            ))
          )}
        </div>
      )}

      {subTab === 'newsletter' && (
        <div className="bg-[var(--studio-surface)] border border-[var(--studio-border)] p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-semibold text-[var(--studio-ink)]">Opted-In Subscribers</h3>
            <button
              type="button"
              disabled={subscribers.length === 0}
              onClick={exportSubscribers}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 border border-[var(--studio-border-strong)] text-xs font-medium text-[var(--studio-ink)] hover:bg-[var(--studio-surface-muted)] cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" /> Export CSV
            </button>
          </div>
          {subscribers.length === 0 ? (
            <p className="text-sm text-[var(--studio-ink-subtle)]">No newsletter subscribers yet.</p>
          ) : (
            <table className="w-full text-left text-sm border-collapse">
              <thead>
                <tr className="border-b border-[var(--studio-border)] text-xs font-mono text-[var(--studio-ink-subtle)]">
                  <th className="py-2">Email</th>
                  <th className="py-2">Name</th>
                  <th className="py-2">Subscribed</th>
                  <th className="py-2 text-right">Remove</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--studio-border)]">
                {subscribers.map((s) => (
                  <tr key={s.id}>
                    <td className="py-2.5 font-medium text-[var(--studio-ink)]">{s.email}</td>
                    <td className="py-2.5 text-[var(--studio-ink-muted)]">{s.name || '—'}</td>
                    <td className="py-2.5 font-mono text-xs text-[var(--studio-ink-subtle)]">{formatTimestamp(s.createdAt)}</td>
                    <td className="py-2.5 text-right">
                      <button
                        type="button"
                        onClick={async () => {
                          await deleteSubscriber(s.id);
                          onNotify('success', 'Subscriber removed.');
                        }}
                        className="text-[#DC2626] dark:text-[#F87171] p-1 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {subTab === 'footer' && (
        <div className="bg-[var(--studio-surface)] border border-[var(--studio-border)] p-6 space-y-5">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-semibold text-[var(--studio-ink)]">Footer Copy &amp; Legal Pages</h3>
            <button
              type="button"
              disabled={saving}
              onClick={async () => {
                setSaving(true);
                try {
                  await saveSiteSettings(draft);
                  onNotify('success', 'Footer & legal copy saved.');
                } catch (err) {
                  const detail = extractErrorMessage(err);
                  onNotify('error', detail ? `Failed to save footer content: ${detail}` : 'Failed to save footer content.');
                } finally {
                  setSaving(false);
                }
              }}
              className="inline-flex items-center gap-2 px-4 py-2 bg-[var(--studio-primary-bg)] hover:bg-[#B45309] text-[var(--studio-primary-text)] hover:text-white text-xs font-semibold cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" /> Save Footer &amp; Legal
            </button>
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--studio-ink-secondary)] mb-1">Footer Company Description</label>
            <textarea
              rows={2}
              value={draft.footerDescription}
              onChange={(e) => setDraft({ ...draft, footerDescription: e.target.value })}
              className="w-full px-3 py-2 border border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)] text-[var(--studio-ink)] text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--studio-ink-secondary)] mb-1">Copyright Line</label>
            <input
              type="text"
              value={draft.copyrightText}
              onChange={(e) => setDraft({ ...draft, copyrightText: e.target.value })}
              className="w-full px-3 py-2 border border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)] text-[var(--studio-ink)] text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--studio-ink-secondary)] mb-1">Privacy Policy (/privacy)</label>
            <textarea
              rows={5}
              value={draft.privacyPolicyContent}
              onChange={(e) => setDraft({ ...draft, privacyPolicyContent: e.target.value })}
              className="w-full px-3 py-2 border border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)] text-[var(--studio-ink)] text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--studio-ink-secondary)] mb-1">Terms &amp; Conditions (/terms)</label>
            <textarea
              rows={5}
              value={draft.termsContent}
              onChange={(e) => setDraft({ ...draft, termsContent: e.target.value })}
              className="w-full px-3 py-2 border border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)] text-[var(--studio-ink)] text-sm"
            />
          </div>
        </div>
      )}
    </div>
  );
}
