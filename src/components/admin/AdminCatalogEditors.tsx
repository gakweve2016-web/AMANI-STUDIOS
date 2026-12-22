import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ExternalLink,
  Eye,
  EyeOff,
  Film,
  Image as ImageIcon,
  Link2,
  Mic,
  Play,
  Plus,
  Save,
  Trash2,
  Upload,
} from 'lucide-react';
import { useCms } from '../../context/CmsContext';
import { getAspectClassForOrientation, normalizeMediaFraming } from '../../lib/mediaFraming';
import { formatCurrency, isSampleTestimonial, slugify } from '../../lib/validation';
import {
  extractYouTubeVideoId,
  getYouTubeEmbedUrl,
  getYouTubeThumbnailUrl,
  isYouTubeUrl,
  normalizeYouTubeWatchUrl,
} from '../../lib/youtube';
import type {
  GalleryItem,
  PromotionalOffer,
  ServiceItem,
  ServiceVideoItem,
  TeamMember,
  TestimonialItem,
} from '../../types/cms';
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

export function AdminServicesEditor({ onNotify }: PanelProps) {
  const { services, settings, adminRole, saveService, deleteService, uploadMediaFiles } = useCms();
  const canDelete = adminRole === 'owner' || adminRole === 'admin';
  const [editing, setEditing] = useState<ServiceItem | null>(null);
  const [deliverablesText, setDeliverablesText] = useState('');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleUploadImage = async (files: FileList | null) => {
    if (!files || files.length === 0 || !editing) return;
    setUploadingImage(true);
    try {
      const created = await uploadMediaFiles([files[0]], 'Services');
      if (created[0]) {
        const asset = created[0];
        setEditing((prev) =>
          prev
            ? {
                ...prev,
                mediaId: asset.id,
                imageUrl: asset.url,
                altText: asset.altText || prev.title,
                framing: normalizeMediaFraming(asset.framing),
              }
            : prev
        );
        onNotify('success', 'Service image uploaded. Click "Save Service" to apply.');
      }
    } catch (err) {
      const detail = extractErrorMessage(err);
      onNotify('error', detail ? `Failed to upload image: ${detail}` : 'Failed to upload service image.');
    } finally {
      setUploadingImage(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  useEffect(() => {
    if (!editing || pickerOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setEditing(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [editing, pickerOpen]);

  const openEditor = (svc: ServiceItem) => {
    setEditing({ ...svc });
    setDeliverablesText((svc.deliverables || []).join('\n'));
  };

  const handleSave = async () => {
    if (!editing) return;
    const cleanSlug = slugify(editing.slug || editing.title);
    if (!cleanSlug || editing.title.trim().length < 2) {
      onNotify('error', 'Service title and URL slug are required.');
      return;
    }
    try {
      await saveService({
        ...editing,
        slug: cleanSlug,
        deliverables: deliverablesText
          .split('\n')
          .map((l) => l.trim())
          .filter(Boolean)
          .slice(0, 20),
      });
      setEditing(null);
      onNotify('success', `Service "${editing.title}" saved.`);
    } catch (err) {
      const detail = extractErrorMessage(err);
      onNotify('error', detail ? `Failed to save service: ${detail}` : 'Failed to save service.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-[var(--studio-surface)] border border-[var(--studio-border)] p-6 flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold text-[var(--studio-ink)]">Services &amp; Detail Pages</h2>
          <p className="text-xs text-[var(--studio-ink-subtle)]">
            Manage service cards, dedicated /services/:slug pages, deliverables, and SEO metadata.
          </p>
        </div>
        <button
          type="button"
          onClick={() =>
            openEditor({
              id: '',
              slug: '',
              title: '',
              shortSummary: '',
              fullDescription: '',
              deliverables: [],
              startingPrice: 0,
              mediaId: '',
              imageUrl: '',
              altText: '',
              seoTitle: '',
              seoDescription: '',
              order: services.length + 1,
              published: true,
            })
          }
          className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#B45309] hover:bg-[#92400E] text-white text-xs font-semibold cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" /> Add Service
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {services.map((svc) => (
          <div key={svc.id} className="bg-[var(--studio-surface)] border border-[var(--studio-border)] flex flex-col justify-between">
            <div>
              <div
                className={`${getAspectClassForOrientation(
                  svc.framing?.orientation,
                  'aspect-[4/3]'
                )} bg-[#141413] overflow-hidden`}
              >
                <MediaFrame
                  src={svc.imageUrl}
                  alt={svc.title}
                  framing={svc.framing}
                  className="w-full h-full"
                />
              </div>
              <div className="p-4 space-y-1.5">
                <p className="text-[11px] font-mono text-[var(--studio-ink-subtle)]">
                  /services/{svc.slug} · {svc.published ? 'Published' : 'Draft'}
                  {(svc.youtubeVideos?.length || 0) > 0
                    ? ` · ${svc.youtubeVideos?.length} YouTube ${svc.youtubeVideos?.length === 1 ? 'Video' : 'Videos'}`
                    : ''}
                </p>
                <h3 className="text-base font-semibold text-[var(--studio-ink)]">{svc.title}</h3>
                <p className="text-xs text-[var(--studio-ink-muted)] line-clamp-2">{svc.shortSummary}</p>
              </div>
            </div>
            <div className="px-4 py-3 border-t border-[var(--studio-border)] flex justify-between text-xs">
              <button type="button" onClick={() => openEditor(svc)} className="font-medium text-[var(--studio-bronze)] cursor-pointer">
                Edit Service
              </button>
              {canDelete && (
                <button
                  type="button"
                  onClick={async () => {
                    await deleteService(svc.id);
                    onNotify('success', 'Service removed.');
                  }}
                  className="text-[#DC2626] dark:text-[#F87171] cursor-pointer"
                >
                  Delete
                </button>
              )}
            </div>
          </div>
        ))}
      </div>

      {editing && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-[var(--studio-surface)] border border-[var(--studio-border)] max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-4">
            <h3 className="text-lg font-semibold text-[var(--studio-ink)]">
              {editing.id ? 'Edit Service' : 'New Service'}
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs text-[var(--studio-ink-muted)] mb-1">Service Title *</label>
                <input
                  type="text"
                  value={editing.title}
                  onChange={(e) => setEditing({ ...editing, title: e.target.value })}
                  className="w-full px-3 py-2 border border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)] text-[var(--studio-ink)] text-sm"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--studio-ink-muted)] mb-1">URL Slug *</label>
                <input
                  type="text"
                  value={editing.slug}
                  onChange={(e) => setEditing({ ...editing, slug: slugify(e.target.value) })}
                  placeholder="photography"
                  className="w-full px-3 py-2 border border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)] text-[var(--studio-ink)] placeholder:text-[var(--studio-ink-subtle)] text-sm font-mono"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs text-[var(--studio-ink-muted)] mb-1">
                  Starting Rate ({settings.currencyCode})
                </label>
                <input
                  type="number"
                  min={0}
                  value={editing.startingPrice}
                  onChange={(e) => setEditing({ ...editing, startingPrice: Number(e.target.value) })}
                  className="w-full px-3 py-2 border border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)] text-[var(--studio-ink)] text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--studio-ink-muted)] mb-1">Display Order</label>
                <input
                  type="number"
                  value={editing.order}
                  onChange={(e) => setEditing({ ...editing, order: Number(e.target.value) })}
                  className="w-full px-3 py-2 border border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)] text-[var(--studio-ink)] text-sm font-mono"
                />
              </div>
              <label className="flex items-center gap-2 text-xs text-[var(--studio-ink)] pt-5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={editing.published}
                  onChange={(e) => setEditing({ ...editing, published: e.target.checked })}
                />
                <span>Published</span>
              </label>
            </div>

            <div>
              <label className="block text-xs text-[var(--studio-ink-muted)] mb-1">Short Summary *</label>
              <textarea
                rows={2}
                value={editing.shortSummary}
                onChange={(e) => setEditing({ ...editing, shortSummary: e.target.value })}
                className="w-full px-3 py-2 border border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)] text-[var(--studio-ink)] text-sm"
              />
            </div>

            <div>
              <label className="block text-xs text-[var(--studio-ink-muted)] mb-1">Full Detail Page Description</label>
              <textarea
                rows={4}
                value={editing.fullDescription}
                onChange={(e) => setEditing({ ...editing, fullDescription: e.target.value })}
                className="w-full px-3 py-2 border border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)] text-[var(--studio-ink)] text-sm"
              />
            </div>

            <div>
              <label className="block text-xs text-[var(--studio-ink-muted)] mb-1">Deliverables (one per line)</label>
              <textarea
                rows={3}
                value={deliverablesText}
                onChange={(e) => setDeliverablesText(e.target.value)}
                className="w-full px-3 py-2 border border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)] text-[var(--studio-ink)] text-sm"
              />
            </div>

            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-4">
                {editing.imageUrl ? (
                  <div className="w-24 h-16 overflow-hidden border border-[var(--studio-border)] bg-[#141413] shrink-0">
                    <MediaFrame
                      src={editing.imageUrl}
                      alt={editing.title || 'Service preview'}
                      framing={editing.framing}
                      className="w-full h-full"
                      imgClassName="w-full h-full object-cover"
                      lazy={false}
                    />
                  </div>
                ) : (
                  <div className="w-24 h-16 border border-dashed border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)] flex items-center justify-center text-[10px] font-mono text-[var(--studio-ink-subtle)] shrink-0">
                    No Image
                  </div>
                )}
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/avif,image/gif"
                  className="hidden"
                  onChange={(e) => void handleUploadImage(e.target.files)}
                />
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={uploadingImage}
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#B45309] hover:bg-[#92400E] disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    {uploadingImage ? 'Uploading...' : editing.imageUrl ? 'Replace Image' : 'Upload Image'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setPickerOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-[var(--studio-border-strong)] text-xs font-medium text-[var(--studio-ink)] hover:bg-[var(--studio-surface-muted)] cursor-pointer"
                  >
                    <ImageIcon className="w-3.5 h-3.5" /> Library
                  </button>
                  {editing.imageUrl && (
                    <button
                      type="button"
                      onClick={() =>
                        setEditing({
                          ...editing,
                          mediaId: '',
                          imageUrl: '',
                          framing: undefined,
                        })
                      }
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-[var(--studio-danger-border)] text-xs font-medium text-[#DC2626] dark:text-[#F87171] hover:bg-[var(--studio-surface-muted)] cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> Remove Image
                    </button>
                  )}
                </div>
              </div>
              {editing.imageUrl && (
                <MediaFramingControls
                  imageUrl={editing.imageUrl}
                  alt={editing.title || 'Service framing'}
                  value={editing.framing}
                  onChange={(f) => setEditing({ ...editing, framing: f })}
                  allowOrientation
                  defaultAspectClass="aspect-[4/3]"
                  title="Service Image Fit & Orientation"
                />
              )}
            </div>

            <ServiceYouTubeLinksEditor
              videos={editing.youtubeVideos || []}
              isPodcast={
                editing.id === 'svc_podcast' ||
                editing.slug.includes('podcast') ||
                editing.title.toLowerCase().includes('podcast')
              }
              onChange={(nextVideos) => setEditing({ ...editing, youtubeVideos: nextVideos })}
              onNotify={onNotify}
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 border-t border-[var(--studio-border)] pt-3">
              <div>
                <label className="block text-xs text-[var(--studio-ink-muted)] mb-1">Page SEO Title</label>
                <input
                  type="text"
                  value={editing.seoTitle}
                  onChange={(e) => setEditing({ ...editing, seoTitle: e.target.value })}
                  className="w-full px-3 py-2 border border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)] text-[var(--studio-ink)] text-xs"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--studio-ink-muted)] mb-1">Page SEO Description</label>
                <input
                  type="text"
                  value={editing.seoDescription}
                  onChange={(e) => setEditing({ ...editing, seoDescription: e.target.value })}
                  className="w-full px-3 py-2 border border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)] text-[var(--studio-ink)] text-xs"
                />
              </div>
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <button type="button" onClick={() => setEditing(null)} className="px-4 py-2 border border-[var(--studio-border-strong)] text-xs text-[var(--studio-ink)] cursor-pointer">
                Cancel
              </button>
              <button type="button" onClick={() => void handleSave()} className="px-5 py-2 bg-[var(--studio-primary-bg)] hover:bg-[#B45309] text-[var(--studio-primary-text)] hover:text-white text-xs font-semibold cursor-pointer">
                Save Service
              </button>
            </div>
          </div>
        </div>
      )}

      <MediaPickerModal
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        defaultCategory="Services"
        allowOrientation
        defaultAspectClass="aspect-[4/3]"
        onSelect={(asset) =>
          editing &&
          setEditing({
            ...editing,
            mediaId: asset.id,
            imageUrl: asset.url,
            altText: asset.altText || editing.title,
            framing: normalizeMediaFraming(asset.framing),
          })
        }
      />
    </div>
  );
}

export function AdminOffersEditor({ onNotify }: PanelProps) {
  const { offers, settings, adminRole, saveOffer, deleteOffer, uploadMediaFiles } = useCms();
  const canDelete = adminRole === 'owner' || adminRole === 'admin';
  const [editing, setEditing] = useState<PromotionalOffer | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleUploadImage = async (files: FileList | null) => {
    if (!files || files.length === 0 || !editing) return;
    setUploadingImage(true);
    try {
      const created = await uploadMediaFiles([files[0]], 'Promotions');
      if (created[0]) {
        const asset = created[0];
        setEditing((prev) =>
          prev
            ? {
                ...prev,
                mediaId: asset.id,
                imageUrl: asset.url,
                altText: asset.altText || prev.title,
                framing: normalizeMediaFraming(asset.framing),
              }
            : prev
        );
        onNotify('success', 'Offer image uploaded. Click "Save Offer" to apply.');
      }
    } catch (err) {
      const detail = extractErrorMessage(err);
      onNotify('error', detail ? `Failed to upload image: ${detail}` : 'Failed to upload offer image.');
    } finally {
      setUploadingImage(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  useEffect(() => {
    if (!editing || pickerOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setEditing(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [editing, pickerOpen]);

  const handleSave = async () => {
    if (!editing || !editing.title.trim()) {
      onNotify('error', 'Offer title is required.');
      return;
    }
    try {
      await saveOffer(editing);
      setEditing(null);
      onNotify('success', 'Promotional offer saved.');
    } catch {
      onNotify('error', 'Failed to save promotional offer.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-[var(--studio-surface)] border border-[var(--studio-border)] p-6 flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold text-[var(--studio-ink)]">Special Offers &amp; Promotions</h2>
          <p className="text-xs text-[var(--studio-ink-subtle)]">
            Create unlimited discounted packages in {settings.currencyCode}, manage expiration dates, and publish/unpublish offers.
          </p>
        </div>
        <button
          type="button"
          onClick={() =>
            setEditing({
              id: '',
              title: '',
              description: '',
              originalPrice: 250000,
              discountedPrice: 200000,
              discountPercent: 20,
              expiresAt: '',
              ctaText: 'Request This Offer',
              mediaId: '',
              imageUrl: '',
              altText: '',
              published: true,
              order: offers.length + 1,
            })
          }
          className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#B45309] hover:bg-[#92400E] text-white text-xs font-semibold cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" /> Add Promotional Offer
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {offers.map((offer) => (
          <div key={offer.id} className="bg-[var(--studio-surface)] border border-[var(--studio-border)] flex flex-col justify-between">
            <div>
              <div
                className={`${getAspectClassForOrientation(
                  offer.framing?.orientation,
                  'aspect-[4/3]'
                )} bg-[#141413] overflow-hidden`}
              >
                <MediaFrame
                  src={offer.imageUrl}
                  alt={offer.title}
                  framing={offer.framing}
                  className="w-full h-full"
                />
              </div>
              <div className="p-4 space-y-2">
                <p className="text-xs font-mono text-[var(--studio-ink-subtle)]">
                  {offer.published ? 'Published' : 'Unpublished'} ·{' '}
                  {offer.expiresAt ? `Expires ${offer.expiresAt}` : 'No expiry'}
                </p>
                <h3 className="text-base font-semibold text-[var(--studio-ink)]">{offer.title}</h3>
                <p className="text-xs text-[var(--studio-ink-muted)] line-clamp-2">{offer.description}</p>
                <p className="font-mono text-sm font-semibold text-[var(--studio-bronze)] tabular-nums">
                  {formatCurrency(offer.discountedPrice, settings.currencyCode, settings.currencySymbol)}{' '}
                  <span className="text-[var(--studio-ink-subtle)] line-through font-normal text-xs">
                    {formatCurrency(offer.originalPrice, settings.currencyCode, settings.currencySymbol)}
                  </span>
                </p>
              </div>
            </div>

            <div className="px-4 py-3 border-t border-[var(--studio-border)] flex justify-between text-xs">
              <button type="button" onClick={() => setEditing({ ...offer })} className="font-medium text-[var(--studio-bronze)] cursor-pointer">
                Edit Offer
              </button>
              {canDelete && (
                <button
                  type="button"
                  onClick={async () => {
                    await deleteOffer(offer.id);
                    onNotify('success', 'Offer deleted.');
                  }}
                  className="text-[#DC2626] dark:text-[#F87171] cursor-pointer"
                >
                  Delete
                </button>
              )}
            </div>
          </div>
        ))}
      </div>

      {editing && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-[var(--studio-surface)] border border-[var(--studio-border)] max-w-xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-4">
            <h3 className="text-lg font-semibold text-[var(--studio-ink)]">
              {editing.id ? 'Edit Offer' : 'Create Promotional Offer'}
            </h3>
            <div>
              <label className="block text-xs text-[var(--studio-ink-muted)] mb-1">Offer Title *</label>
              <input
                type="text"
                value={editing.title}
                onChange={(e) => setEditing({ ...editing, title: e.target.value })}
                className="w-full px-3 py-2 border border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)] text-[var(--studio-ink)] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs text-[var(--studio-ink-muted)] mb-1">Description *</label>
              <textarea
                rows={3}
                value={editing.description}
                onChange={(e) => setEditing({ ...editing, description: e.target.value })}
                className="w-full px-3 py-2 border border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)] text-[var(--studio-ink)] text-sm"
              />
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs text-[var(--studio-ink-muted)] mb-1">Original ({settings.currencyCode})</label>
                <input
                  type="number"
                  min={0}
                  value={editing.originalPrice}
                  onChange={(e) => setEditing({ ...editing, originalPrice: Number(e.target.value) })}
                  className="w-full px-3 py-2 border border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)] text-[var(--studio-ink)] text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--studio-ink-muted)] mb-1">Discounted ({settings.currencyCode})</label>
                <input
                  type="number"
                  min={0}
                  value={editing.discountedPrice}
                  onChange={(e) => setEditing({ ...editing, discountedPrice: Number(e.target.value) })}
                  className="w-full px-3 py-2 border border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)] text-[var(--studio-ink)] text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--studio-ink-muted)] mb-1">Discount %</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={editing.discountPercent}
                  onChange={(e) => setEditing({ ...editing, discountPercent: Number(e.target.value) })}
                  className="w-full px-3 py-2 border border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)] text-[var(--studio-ink)] text-sm font-mono"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-[var(--studio-ink-muted)] mb-1">Expiration Date</label>
                <input
                  type="date"
                  value={editing.expiresAt}
                  onChange={(e) => setEditing({ ...editing, expiresAt: e.target.value })}
                  className="w-full px-3 py-2 border border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)] text-[var(--studio-ink)] text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--studio-ink-muted)] mb-1">CTA Button Text</label>
                <input
                  type="text"
                  value={editing.ctaText}
                  onChange={(e) => setEditing({ ...editing, ctaText: e.target.value })}
                  className="w-full px-3 py-2 border border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)] text-[var(--studio-ink)] text-sm"
                />
              </div>
            </div>

            <div className="space-y-3 pt-1">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-3">
                  {editing.imageUrl ? (
                    <div className="w-24 h-16 overflow-hidden border border-[var(--studio-border)] bg-[#141413] shrink-0">
                      <MediaFrame
                        src={editing.imageUrl}
                        alt={editing.title || 'Offer preview'}
                        framing={editing.framing}
                        className="w-full h-full"
                        imgClassName="w-full h-full object-cover"
                        lazy={false}
                      />
                    </div>
                  ) : (
                    <div className="w-24 h-16 border border-dashed border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)] flex items-center justify-center text-[10px] font-mono text-[var(--studio-ink-subtle)] shrink-0">
                      No Image
                    </div>
                  )}
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/avif,image/gif"
                    className="hidden"
                    onChange={(e) => void handleUploadImage(e.target.files)}
                  />
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={uploadingImage}
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#B45309] hover:bg-[#92400E] disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      {uploadingImage ? 'Uploading...' : editing.imageUrl ? 'Replace Image' : 'Upload Image'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setPickerOpen(true)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-[var(--studio-border-strong)] text-xs font-medium text-[var(--studio-ink)] hover:bg-[var(--studio-surface-muted)] cursor-pointer"
                    >
                      <ImageIcon className="w-3.5 h-3.5" /> Library
                    </button>
                    {editing.imageUrl && (
                      <button
                        type="button"
                        onClick={() =>
                          setEditing({
                            ...editing,
                            mediaId: '',
                            imageUrl: '',
                            framing: undefined,
                          })
                        }
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-[var(--studio-danger-border)] text-xs font-medium text-[#DC2626] dark:text-[#F87171] hover:bg-[var(--studio-surface-muted)] cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> Remove Image
                      </button>
                    )}
                  </div>
                </div>
                <label className="inline-flex items-center gap-2 text-xs text-[var(--studio-ink)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editing.published}
                    onChange={(e) => setEditing({ ...editing, published: e.target.checked })}
                  />
                  <span>Published on Site</span>
                </label>
              </div>
              {editing.imageUrl && (
                <MediaFramingControls
                  imageUrl={editing.imageUrl}
                  alt={editing.title || 'Offer preview'}
                  value={editing.framing}
                  onChange={(f) => setEditing({ ...editing, framing: f })}
                  allowOrientation
                  defaultAspectClass="aspect-[4/3]"
                  title="Offer Image Fit & Orientation"
                />
              )}
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <button type="button" onClick={() => setEditing(null)} className="px-4 py-2 border border-[var(--studio-border-strong)] text-xs text-[var(--studio-ink)] cursor-pointer">
                Cancel
              </button>
              <button type="button" onClick={() => void handleSave()} className="px-5 py-2 bg-[var(--studio-primary-bg)] hover:bg-[#B45309] text-[var(--studio-primary-text)] hover:text-white text-xs font-semibold cursor-pointer">
                Save Offer
              </button>
            </div>
          </div>
        </div>
      )}

      <MediaPickerModal
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        defaultCategory="Promotions"
        allowOrientation
        defaultAspectClass="aspect-[4/3]"
        onSelect={(asset) =>
          editing &&
          setEditing({
            ...editing,
            mediaId: asset.id,
            imageUrl: asset.url,
            altText: asset.altText || editing.title,
            framing: normalizeMediaFraming(asset.framing),
          })
        }
      />
    </div>
  );
}

export function AdminGalleryEditor({ onNotify }: PanelProps) {
  const {
    gallery,
    adminRole,
    saveGalleryItem,
    deleteGalleryItem,
    swapGalleryOrder,
    uploadMediaFiles,
  } = useCms();
  const canDelete = adminRole === 'owner' || adminRole === 'admin';
  const [editing, setEditing] = useState<GalleryItem | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [youtubeInput, setYoutubeInput] = useState('');
  const [quickUploading, setQuickUploading] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const quickUploadRef = useRef<HTMLInputElement | null>(null);
  const modalUploadRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!editing || pickerOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setEditing(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [editing, pickerOpen]);

  const handleQuickUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setQuickUploading(true);
    try {
      const created = await uploadMediaFiles(Array.from(files), 'Gallery');
      let order = gallery.length + 1;
      for (const asset of created) {
        const cleanTitle = (asset.filename || 'Studio Photo')
          .replace(/\.[^.]+$/, '')
          .replace(/[-_]+/g, ' ')
          .trim() || 'Studio Photo';
        await saveGalleryItem({
          id: '',
          title: cleanTitle,
          category: 'Photography',
          caption: '',
          mediaType: asset.mediaType || 'image',
          mediaId: asset.id,
          imageUrl: asset.url,
          thumbnailUrl: asset.thumbnailUrl || '',
          altText: asset.altText || cleanTitle,
          framing: normalizeMediaFraming(asset.framing),
          featured: false,
          published: true,
          order: order++,
        });
      }
      onNotify(
        'success',
        `Added ${created.length} ${created.length === 1 ? 'photo' : 'photos'} to the gallery.`
      );
    } catch (err) {
      const detail = extractErrorMessage(err);
      onNotify('error', detail ? `Quick upload failed: ${detail}` : 'Failed to upload gallery photos.');
    } finally {
      setQuickUploading(false);
      if (quickUploadRef.current) quickUploadRef.current.value = '';
    }
  };

  const handleModalUpload = async (files: FileList | null) => {
    if (!files || files.length === 0 || !editing) return;
    setUploadingImage(true);
    try {
      const created = await uploadMediaFiles([files[0]], 'Gallery');
      if (created[0]) {
        const asset = created[0];
        setYoutubeInput('');
        setEditing((prev) =>
          prev
            ? {
                ...prev,
                mediaType: asset.mediaType || 'image',
                mediaId: asset.id,
                imageUrl: asset.url,
                thumbnailUrl: asset.thumbnailUrl || '',
                altText: asset.altText || prev.title,
                framing: normalizeMediaFraming(asset.framing),
              }
            : prev
        );
        onNotify('success', 'Photo uploaded. Click "Save Item" to publish.');
      }
    } catch (err) {
      const detail = extractErrorMessage(err);
      onNotify('error', detail ? `Upload failed: ${detail}` : 'Failed to upload photo.');
    } finally {
      setUploadingImage(false);
      if (modalUploadRef.current) modalUploadRef.current.value = '';
    }
  };

  const applyYouTubeLink = (rawUrl: string, item: GalleryItem): GalleryItem | null => {
    const watchUrl = normalizeYouTubeWatchUrl(rawUrl);
    if (!watchUrl) return null;
    const thumbUrl = getYouTubeThumbnailUrl(watchUrl) || '';
    return {
      ...item,
      mediaType: 'video',
      mediaId: '',
      imageUrl: watchUrl,
      thumbnailUrl: thumbUrl,
      altText: item.altText || item.title || 'YouTube Studio Video',
      framing: normalizeMediaFraming(item.framing),
    };
  };

  return (
    <div className="space-y-6">
      <div className="bg-[var(--studio-surface)] border border-[var(--studio-border)] p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-[var(--studio-ink)]">Portfolio Gallery &amp; Lightbox</h2>
          <p className="text-xs text-[var(--studio-ink-subtle)]">
            Manage gallery photographs (Hostinger storage) and showcase YouTube video links displayed in the public lightbox portfolio.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={quickUploadRef}
            type="file"
            multiple
            accept="image/jpeg,image/png,image/webp,image/avif,image/gif"
            className="hidden"
            onChange={(e) => void handleQuickUpload(e.target.files)}
          />
          <button
            type="button"
            disabled={quickUploading}
            onClick={() => quickUploadRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-4 py-2 border border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)] hover:border-[var(--studio-bronze)] disabled:opacity-60 text-[var(--studio-ink)] text-xs font-semibold cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5 text-[var(--studio-bronze)]" />
            {quickUploading ? 'Uploading Photos...' : 'Quick Upload Photos'}
          </button>
          <button
            type="button"
            onClick={() => {
              setYoutubeInput('');
              setEditing({
                id: '',
                title: '',
                category: 'Photography',
                caption: '',
                mediaType: 'image',
                mediaId: '',
                imageUrl: '',
                altText: '',
                featured: false,
                published: true,
                order: gallery.length + 1,
              });
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#B45309] hover:bg-[#92400E] text-white text-xs font-semibold cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> Add Gallery Item
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
        {gallery.map((item, idx) => {
          const isYoutube = item.mediaType === 'video' && isYouTubeUrl(item.imageUrl);
          const videoPoster =
            item.thumbnailUrl || (isYoutube ? getYouTubeThumbnailUrl(item.imageUrl) || '' : '');
          const isPublished = item.published !== false;
          return (
          <div key={item.id} className="bg-[var(--studio-surface)] border border-[var(--studio-border)] flex flex-col justify-between">
            <div>
              <div
                className={`${getAspectClassForOrientation(
                  item.framing?.orientation,
                  'aspect-[4/3]'
                )} bg-[#141413] overflow-hidden relative`}
              >
                {item.mediaType === 'video' ? (
                  videoPoster ? (
                    <>
                      <MediaFrame
                        src={videoPoster}
                        alt={item.title}
                        mediaType="image"
                        framing={item.framing}
                        className="w-full h-full"
                      />
                      <span className="absolute bottom-2 left-2 px-2 py-0.5 bg-black/75 text-white text-[10px] font-mono uppercase flex items-center gap-1">
                        <Film className="w-3 h-3 text-[#F59E0B]" /> {isYoutube ? 'YouTube' : 'Video'}
                      </span>
                    </>
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center gap-1.5 bg-[#141413] text-[#D6D3D1]">
                      <Film className="w-7 h-7 text-[#F59E0B]" />
                      <span className="text-[10px] font-mono uppercase tracking-wider text-white/80">
                        {isYoutube ? 'YouTube Video' : 'Video Reel'}
                      </span>
                    </div>
                  )
                ) : (
                  <MediaFrame
                    src={item.imageUrl}
                    alt={item.title}
                    mediaType="image"
                    framing={item.framing}
                    className="w-full h-full"
                  />
                )}
              </div>
              <div className="p-4 space-y-1">
                <p className="text-xs font-mono text-[var(--studio-bronze)]">
                  #{item.order ?? idx + 1} · {!isPublished ? 'Hidden Draft · ' : ''}
                  {item.category} · {isYoutube ? 'YOUTUBE VIDEO' : item.mediaType.toUpperCase()}
                </p>
                <h3 className="text-sm font-semibold text-[var(--studio-ink)]">{item.title}</h3>
                <p className="text-xs text-[var(--studio-ink-muted)] line-clamp-2">{item.caption}</p>
              </div>
            </div>
            <div className="px-4 py-3 border-t border-[var(--studio-border)] flex items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={idx === 0}
                  title="Move Earlier"
                  aria-label={`Move ${item.title} earlier`}
                  onClick={async () => {
                    await swapGalleryOrder(item, gallery[idx - 1]);
                    onNotify('success', 'Gallery order updated.');
                  }}
                  className="p-1 text-[var(--studio-ink-muted)] hover:text-[var(--studio-ink)] disabled:opacity-30 cursor-pointer"
                >
                  <ArrowUp className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  disabled={idx === gallery.length - 1}
                  title="Move Later"
                  aria-label={`Move ${item.title} later`}
                  onClick={async () => {
                    await swapGalleryOrder(item, gallery[idx + 1]);
                    onNotify('success', 'Gallery order updated.');
                  }}
                  className="p-1 text-[var(--studio-ink-muted)] hover:text-[var(--studio-ink)] disabled:opacity-30 cursor-pointer"
                >
                  <ArrowDown className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  title={isPublished ? 'Unpublish from Gallery' : 'Publish to Gallery'}
                  aria-label={isPublished ? `Unpublish ${item.title}` : `Publish ${item.title}`}
                  onClick={async () => {
                    await saveGalleryItem({ ...item, published: !isPublished });
                    onNotify('success', isPublished ? `"${item.title}" hidden from public gallery.` : `"${item.title}" published.`);
                  }}
                  className="p-1 text-[var(--studio-ink-muted)] hover:text-[var(--studio-bronze)] cursor-pointer"
                >
                  {isPublished ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                </button>
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setYoutubeInput(isYouTubeUrl(item.imageUrl) ? item.imageUrl : '');
                    setEditing({ ...item });
                  }}
                  className="font-medium text-[var(--studio-bronze)] cursor-pointer"
                >
                  Edit
                </button>
                {canDelete && (
                  <button
                    type="button"
                    onClick={async () => {
                      await deleteGalleryItem(item.id);
                      onNotify('success', 'Gallery item removed.');
                    }}
                    className="text-[#DC2626] dark:text-[#F87171] cursor-pointer"
                  >
                    Delete
                  </button>
                )}
              </div>
            </div>
          </div>
          );
        })}
      </div>

      {editing && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-[var(--studio-surface)] border border-[var(--studio-border)] max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-4">
            <h3 className="text-lg font-semibold text-[var(--studio-ink)]">
              {editing.id ? 'Edit Gallery Item' : 'Add Gallery Item'}
            </h3>
            <div>
              <label className="block text-xs text-[var(--studio-ink-muted)] mb-1">Title *</label>
              <input
                type="text"
                value={editing.title}
                onChange={(e) => setEditing({ ...editing, title: e.target.value })}
                className="w-full px-3 py-2 border border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)] text-[var(--studio-ink)] text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-[var(--studio-ink-muted)] mb-1">Category *</label>
                <input
                  type="text"
                  value={editing.category}
                  onChange={(e) => setEditing({ ...editing, category: e.target.value })}
                  placeholder="Photography, Videography, Events..."
                  className="w-full px-3 py-2 border border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)] text-[var(--studio-ink)] placeholder:text-[var(--studio-ink-subtle)] text-sm"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--studio-ink-muted)] mb-1">Order</label>
                <input
                  type="number"
                  value={editing.order}
                  onChange={(e) => setEditing({ ...editing, order: Number(e.target.value) })}
                  className="w-full px-3 py-2 border border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)] text-[var(--studio-ink)] text-sm font-mono"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs text-[var(--studio-ink-muted)] mb-1">Caption</label>
              <textarea
                rows={2}
                value={editing.caption}
                onChange={(e) => setEditing({ ...editing, caption: e.target.value })}
                className="w-full px-3 py-2 border border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)] text-[var(--studio-ink)] text-sm"
              />
            </div>
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <input
                  ref={modalUploadRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/avif,image/gif"
                  className="hidden"
                  onChange={(e) => void handleModalUpload(e.target.files)}
                />
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={uploadingImage}
                    onClick={() => modalUploadRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#B45309] hover:bg-[#92400E] disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    {uploadingImage ? 'Uploading...' : editing.imageUrl ? 'Replace Photo' : 'Upload Photo'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setPickerOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-[var(--studio-border-strong)] text-xs font-medium text-[var(--studio-ink)] hover:bg-[var(--studio-surface-muted)] cursor-pointer"
                  >
                    <ImageIcon className="w-3.5 h-3.5" /> Select Image / Video
                  </button>
                  {(editing.imageUrl || youtubeInput) && (
                    <button
                      type="button"
                      onClick={() => {
                        setYoutubeInput('');
                        setEditing({
                          ...editing,
                          mediaId: '',
                          imageUrl: '',
                          thumbnailUrl: '',
                          framing: undefined,
                        });
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-[var(--studio-danger-border)] text-xs font-medium text-[#DC2626] dark:text-[#F87171] hover:bg-[var(--studio-surface-muted)] cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> Clear Media
                    </button>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-4">
                  <label className="inline-flex items-center gap-2 text-xs text-[var(--studio-ink)] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editing.published !== false}
                      onChange={(e) => setEditing({ ...editing, published: e.target.checked })}
                    />
                    <span>Published on Site</span>
                  </label>
                  <label className="inline-flex items-center gap-2 text-xs text-[var(--studio-ink)] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editing.featured}
                      onChange={(e) => setEditing({ ...editing, featured: e.target.checked })}
                    />
                    <span>Featured Wide Tile</span>
                  </label>
                </div>
              </div>

              <div className="p-3.5 bg-[var(--studio-surface-muted)] border border-[var(--studio-border)] space-y-2">
                <label className="flex items-center gap-1.5 text-xs font-semibold text-[var(--studio-ink)]">
                  <Link2 className="w-3.5 h-3.5 text-[var(--studio-bronze)]" />
                  <span>Insert YouTube Video Link</span>
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="url"
                    value={youtubeInput}
                    onChange={(e) => setYoutubeInput(e.target.value)}
                    placeholder="https://www.youtube.com/watch?v=... or https://youtu.be/..."
                    className="flex-1 px-3 py-2 border border-[var(--studio-border-strong)] bg-[var(--studio-surface)] text-[var(--studio-ink)] placeholder:text-[var(--studio-ink-subtle)] text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const next = applyYouTubeLink(youtubeInput, editing);
                      if (!next) {
                        onNotify(
                          'error',
                          'Please enter a valid YouTube URL (e.g. youtube.com/watch?v=... or youtu.be/...).'
                        );
                        return;
                      }
                      setEditing(next);
                      setYoutubeInput(next.imageUrl);
                      onNotify('success', 'YouTube video link attached to this gallery item.');
                    }}
                    className="px-3.5 py-2 border border-[var(--studio-border-strong)] bg-[var(--studio-surface)] hover:border-[var(--studio-bronze)] text-[var(--studio-ink)] text-xs font-semibold cursor-pointer shrink-0"
                  >
                    Apply YouTube Link
                  </button>
                </div>
              </div>

              {editing.imageUrl && (
                <MediaFramingControls
                  imageUrl={editing.imageUrl}
                  alt={editing.title || 'Gallery item preview'}
                  mediaType={editing.mediaType}
                  value={editing.framing}
                  onChange={(f) => setEditing({ ...editing, framing: f })}
                  allowOrientation
                  defaultAspectClass="aspect-[4/3]"
                  title="Gallery Fit & Orientation"
                />
              )}
            </div>
            <div className="flex justify-end gap-3 pt-2">
              <button type="button" onClick={() => setEditing(null)} className="px-4 py-2 border border-[var(--studio-border-strong)] text-xs text-[var(--studio-ink)] cursor-pointer">
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  let candidate = editing;
                  const trimmedYoutube = youtubeInput.trim();
                  if (trimmedYoutube && trimmedYoutube !== candidate.imageUrl) {
                    const applied = applyYouTubeLink(trimmedYoutube, candidate);
                    if (!applied) {
                      onNotify(
                        'error',
                        'Invalid YouTube URL. Please paste a valid youtube.com or youtu.be link.'
                      );
                      return;
                    }
                    candidate = applied;
                  }
                  if (!candidate.title.trim() || !candidate.imageUrl) {
                    onNotify('error', 'Title and media asset (or YouTube link) are required.');
                    return;
                  }
                  await saveGalleryItem(candidate);
                  setEditing(null);
                  setYoutubeInput('');
                  onNotify('success', 'Gallery item saved.');
                }}
                className="px-5 py-2 bg-[var(--studio-primary-bg)] hover:bg-[#B45309] text-[var(--studio-primary-text)] hover:text-white text-xs font-semibold cursor-pointer"
              >
                Save Item
              </button>
            </div>
          </div>
        </div>
      )}

      <MediaPickerModal
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        defaultCategory="Gallery"
        allowVideo
        allowOrientation
        defaultAspectClass="aspect-[4/3]"
        onSelect={(asset) => {
          if (!editing) return;
          setYoutubeInput(isYouTubeUrl(asset.url) ? asset.url : '');
          setEditing({
            ...editing,
            mediaId: asset.id,
            imageUrl: asset.url,
            thumbnailUrl: asset.thumbnailUrl || '',
            mediaType: asset.mediaType,
            altText: asset.altText || editing.title,
            framing: normalizeMediaFraming(asset.framing),
          });
        }}
      />
    </div>
  );
}

export function AdminTeamTestimonialsEditor({ onNotify }: PanelProps) {
  const {
    team,
    testimonials,
    adminRole,
    saveTeamMember,
    deleteTeamMember,
    swapTeamOrder,
    saveTestimonial,
    deleteTestimonial,
    uploadMediaFiles,
  } = useCms();

  const canDelete = adminRole === 'owner' || adminRole === 'admin';
  const [editingMember, setEditingMember] = useState<TeamMember | null>(null);
  const [editingTest, setEditingTest] = useState<TestimonialItem | null>(null);
  const [pickerTarget, setPickerTarget] = useState<'team' | 'testimonial' | null>(null);
  const [uploadingTeam, setUploadingTeam] = useState(false);
  const [uploadingTest, setUploadingTest] = useState(false);
  const teamUploadRef = useRef<HTMLInputElement | null>(null);
  const testUploadRef = useRef<HTMLInputElement | null>(null);

  const handleUploadTeamPhoto = async (files: FileList | null) => {
    if (!files || files.length === 0 || !editingMember) return;
    setUploadingTeam(true);
    try {
      const created = await uploadMediaFiles([files[0]], 'Team');
      if (created[0]) {
        const asset = created[0];
        setEditingMember((prev) =>
          prev
            ? {
                ...prev,
                mediaId: asset.id,
                imageUrl: asset.url,
                altText: asset.altText || prev.name,
                framing: normalizeMediaFraming(asset.framing),
              }
            : prev
        );
        onNotify('success', 'Portrait uploaded. Click "Save Profile" to apply.');
      }
    } catch (err) {
      const detail = extractErrorMessage(err);
      onNotify('error', detail ? `Upload failed: ${detail}` : 'Failed to upload portrait.');
    } finally {
      setUploadingTeam(false);
      if (teamUploadRef.current) teamUploadRef.current.value = '';
    }
  };

  const handleUploadTestPhoto = async (files: FileList | null) => {
    if (!files || files.length === 0 || !editingTest) return;
    setUploadingTest(true);
    try {
      const created = await uploadMediaFiles([files[0]], 'Testimonials');
      if (created[0]) {
        const asset = created[0];
        setEditingTest((prev) =>
          prev
            ? {
                ...prev,
                mediaId: asset.id,
                imageUrl: asset.url,
              }
            : prev
        );
        onNotify('success', 'Client photo uploaded. Click "Save Testimonial" to apply.');
      }
    } catch (err) {
      const detail = extractErrorMessage(err);
      onNotify('error', detail ? `Upload failed: ${detail}` : 'Failed to upload client photo.');
    } finally {
      setUploadingTest(false);
      if (testUploadRef.current) testUploadRef.current.value = '';
    }
  };

  useEffect(() => {
    if ((!editingMember && !editingTest) || pickerTarget !== null) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (editingMember) setEditingMember(null);
        else if (editingTest) setEditingTest(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [editingMember, editingTest, pickerTarget]);

  return (
    <div className="space-y-10">
      {/* Team Management */}
      <div className="space-y-4">
        <div className="bg-[var(--studio-surface)] border border-[var(--studio-border)] p-6 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold text-[var(--studio-ink)]">Team Profiles</h2>
            <p className="text-xs text-[var(--studio-ink-subtle)]">Add, edit, reorder, and remove team members.</p>
          </div>
          <button
            type="button"
            onClick={() =>
              setEditingMember({
                id: '',
                name: '',
                role: '',
                bio: '',
                mediaId: '',
                imageUrl: '',
                altText: '',
                instagramUrl: '',
                linkedinUrl: '',
                twitterUrl: '',
                order: team.length + 1,
              })
            }
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#B45309] hover:bg-[#92400E] text-white text-xs font-semibold cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> Add Team Member
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {team.map((member, idx) => (
            <div key={member.id} className="bg-[var(--studio-surface)] border border-[var(--studio-border)] flex flex-col justify-between">
              <div>
                <div
                  className={`${getAspectClassForOrientation(
                    member.framing?.orientation,
                    'aspect-square'
                  )} bg-[var(--studio-surface-warm)] overflow-hidden`}
                >
                  <MediaFrame
                    src={member.imageUrl}
                    alt={member.name}
                    framing={member.framing}
                    className="w-full h-full"
                  />
                </div>
                <div className="p-4 space-y-1">
                  <h3 className="text-base font-semibold text-[var(--studio-ink)]">{member.name}</h3>
                  <p className="text-xs font-mono text-[var(--studio-bronze)]">{member.role}</p>
                  <p className="text-xs text-[var(--studio-ink-muted)] line-clamp-2">{member.bio}</p>
                </div>
              </div>
              <div className="px-4 py-3 border-t border-[var(--studio-border)] flex items-center justify-between text-xs">
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => void swapTeamOrder(member, team[idx - 1])}
                    className="p-1 border border-[var(--studio-border-strong)] text-[var(--studio-ink)] disabled:opacity-40 cursor-pointer"
                    title="Move Up"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === team.length - 1}
                    onClick={() => void swapTeamOrder(member, team[idx + 1])}
                    className="p-1 border border-[var(--studio-border-strong)] text-[var(--studio-ink)] disabled:opacity-40 cursor-pointer"
                    title="Move Down"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="flex items-center gap-3">
                  <button type="button" onClick={() => setEditingMember({ ...member })} className="font-medium text-[var(--studio-bronze)] cursor-pointer">
                    Edit
                  </button>
                  {canDelete && (
                    <button
                      type="button"
                      onClick={async () => {
                        await deleteTeamMember(member.id);
                        onNotify('success', 'Team member removed.');
                      }}
                      className="text-[#DC2626] dark:text-[#F87171] cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Testimonials Management */}
      <div className="space-y-4">
        <div className="bg-[var(--studio-surface)] border border-[var(--studio-border)] p-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-[var(--studio-ink)]">Client Testimonials</h2>
            <p className="text-xs text-[var(--studio-ink-subtle)]">
              Manage verified client quotes and project outcomes. Starter sample entries stay hidden
              from the public website until replaced with verified, client-authorized endorsements.
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              setEditingTest({
                id: '',
                clientName: '',
                role: '',
                organization: '',
                quote: '',
                outcome: '',
                mediaId: '',
                imageUrl: '',
                published: true,
                order: testimonials.length + 1,
              })
            }
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-[var(--studio-primary-bg)] hover:bg-[#B45309] text-[var(--studio-primary-text)] hover:text-white text-xs font-semibold cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> Add Testimonial
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {testimonials.map((t) => {
            const isSample = isSampleTestimonial(t);
            return (
              <div key={t.id} className="bg-[var(--studio-surface)] border border-[var(--studio-border)] p-5 flex flex-col justify-between space-y-4">
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
                    <span className="text-[var(--studio-ink-subtle)]">{t.published ? 'Published' : 'Hidden'}</span>
                    {isSample && (
                      <span className="text-[var(--studio-bronze)] font-semibold">
                        Sample — Needs Verification
                      </span>
                    )}
                  </div>
                  {isSample && (
                    <p className="text-[11px] text-[var(--studio-warning-text)] bg-[var(--studio-warning-bg)] border border-[var(--studio-warning-border)] px-2.5 py-1.5 leading-snug">
                      Starter placeholder text: replace with a verified, client-authorized quote to
                      display publicly.
                    </p>
                  )}
                  <p className="text-sm text-[var(--studio-ink)]">“{t.quote}”</p>
                  <div className="flex items-center gap-3 pt-1">
                    {t.imageUrl && (
                      <img
                        src={t.imageUrl}
                        alt={t.clientName}
                        className="w-9 h-9 object-cover border border-[var(--studio-border)] bg-[var(--studio-surface-warm)] shrink-0"
                        loading="lazy"
                      />
                    )}
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[var(--studio-bronze)] truncate">{t.clientName}</p>
                      <p className="text-xs text-[var(--studio-ink-muted)] truncate">{[t.role, t.organization].filter(Boolean).join(' · ')}</p>
                    </div>
                  </div>
                </div>
                <div className="border-t border-[var(--studio-border)] pt-3 flex justify-between text-xs">
                  <button type="button" onClick={() => setEditingTest({ ...t })} className="font-medium text-[var(--studio-bronze)] cursor-pointer">
                    Edit
                  </button>
                  {canDelete && (
                    <button
                      type="button"
                      onClick={async () => {
                        await deleteTestimonial(t.id);
                        onNotify('success', 'Testimonial deleted.');
                      }}
                      className="text-[#DC2626] dark:text-[#F87171] cursor-pointer"
                    >
                      Delete
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Team Modal */}
      {editingMember && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-[var(--studio-surface)] border border-[var(--studio-border)] max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-4">
            <h3 className="text-lg font-semibold text-[var(--studio-ink)]">
              {editingMember.id ? 'Edit Team Member' : 'New Team Member'}
            </h3>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-[var(--studio-ink-muted)] mb-1">Full Name *</label>
                <input
                  type="text"
                  value={editingMember.name}
                  onChange={(e) => setEditingMember({ ...editingMember, name: e.target.value })}
                  className="w-full px-3 py-2 border border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)] text-[var(--studio-ink)] text-sm"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--studio-ink-muted)] mb-1">Position *</label>
                <input
                  type="text"
                  value={editingMember.role}
                  onChange={(e) => setEditingMember({ ...editingMember, role: e.target.value })}
                  className="w-full px-3 py-2 border border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)] text-[var(--studio-ink)] text-sm"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs text-[var(--studio-ink-muted)] mb-1">Biography *</label>
              <textarea
                rows={3}
                value={editingMember.bio}
                onChange={(e) => setEditingMember({ ...editingMember, bio: e.target.value })}
                className="w-full px-3 py-2 border border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)] text-[var(--studio-ink)] text-sm"
              />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <input
                type="url"
                placeholder="Instagram URL"
                value={editingMember.instagramUrl}
                onChange={(e) => setEditingMember({ ...editingMember, instagramUrl: e.target.value })}
                className="px-2.5 py-2 border border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)] text-[var(--studio-ink)] placeholder:text-[var(--studio-ink-subtle)] text-xs"
              />
              <input
                type="url"
                placeholder="LinkedIn URL"
                value={editingMember.linkedinUrl}
                onChange={(e) => setEditingMember({ ...editingMember, linkedinUrl: e.target.value })}
                className="px-2.5 py-2 border border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)] text-[var(--studio-ink)] placeholder:text-[var(--studio-ink-subtle)] text-xs"
              />
              <input
                type="url"
                placeholder="Twitter/X URL"
                value={editingMember.twitterUrl}
                onChange={(e) => setEditingMember({ ...editingMember, twitterUrl: e.target.value })}
                className="px-2.5 py-2 border border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)] text-[var(--studio-ink)] placeholder:text-[var(--studio-ink-subtle)] text-xs"
              />
            </div>
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-4">
                {editingMember.imageUrl ? (
                  <div className="w-16 h-16 overflow-hidden border border-[var(--studio-border)] bg-[var(--studio-surface-warm)] shrink-0">
                    <MediaFrame
                      src={editingMember.imageUrl}
                      alt={editingMember.name || 'Team member portrait'}
                      framing={editingMember.framing}
                      className="w-full h-full"
                      imgClassName="w-full h-full object-cover"
                      lazy={false}
                    />
                  </div>
                ) : (
                  <div className="w-16 h-16 border border-dashed border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)] flex items-center justify-center text-[10px] font-mono text-[var(--studio-ink-subtle)] text-center leading-tight shrink-0">
                    No Photo
                  </div>
                )}
                <input
                  ref={teamUploadRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/avif,image/gif"
                  className="hidden"
                  onChange={(e) => void handleUploadTeamPhoto(e.target.files)}
                />
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={uploadingTeam}
                    onClick={() => teamUploadRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#B45309] hover:bg-[#92400E] disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    {uploadingTeam ? 'Uploading...' : editingMember.imageUrl ? 'Replace Portrait' : 'Upload Portrait'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setPickerTarget('team')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-[var(--studio-border-strong)] text-xs font-medium text-[var(--studio-ink)] hover:bg-[var(--studio-surface-muted)] cursor-pointer"
                  >
                    <ImageIcon className="w-3.5 h-3.5" /> Library
                  </button>
                  {editingMember.imageUrl && (
                    <button
                      type="button"
                      onClick={() =>
                        setEditingMember({
                          ...editingMember,
                          mediaId: '',
                          imageUrl: '',
                          framing: undefined,
                        })
                      }
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-[var(--studio-danger-border)] text-xs font-medium text-[#DC2626] dark:text-[#F87171] hover:bg-[var(--studio-surface-muted)] cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> Remove Portrait
                    </button>
                  )}
                </div>
              </div>
              {editingMember.imageUrl && (
                <MediaFramingControls
                  imageUrl={editingMember.imageUrl}
                  alt={editingMember.name || 'Team member portrait'}
                  value={editingMember.framing}
                  onChange={(f) => setEditingMember({ ...editingMember, framing: f })}
                  allowOrientation
                  defaultAspectClass="aspect-square"
                  title="Portrait Fit & Orientation"
                />
              )}
            </div>
            <div className="flex justify-end gap-3 pt-2">
              <button type="button" onClick={() => setEditingMember(null)} className="px-4 py-2 border border-[var(--studio-border-strong)] text-xs text-[var(--studio-ink)] cursor-pointer">
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  if (!editingMember.name || !editingMember.role || !editingMember.bio) {
                    onNotify('error', 'Name, position, and bio are required.');
                    return;
                  }
                  await saveTeamMember(editingMember);
                  setEditingMember(null);
                  onNotify('success', 'Team profile saved.');
                }}
                className="inline-flex items-center gap-1.5 px-5 py-2 bg-[var(--studio-primary-bg)] hover:bg-[#B45309] text-[var(--studio-primary-text)] hover:text-white text-xs font-semibold cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" /> Save Profile
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Testimonial Modal */}
      {editingTest && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-[var(--studio-surface)] border border-[var(--studio-border)] max-w-xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-4">
            <h3 className="text-lg font-semibold text-[var(--studio-ink)]">
              {editingTest.id ? 'Edit Testimonial' : 'Add Testimonial'}
            </h3>
            <div className="grid grid-cols-2 gap-3">
              <input
                type="text"
                placeholder="Client Name *"
                value={editingTest.clientName}
                onChange={(e) => setEditingTest({ ...editingTest, clientName: e.target.value })}
                className="px-3 py-2 border border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)] text-[var(--studio-ink)] placeholder:text-[var(--studio-ink-subtle)] text-sm"
              />
              <input
                type="text"
                placeholder="Role / Title"
                value={editingTest.role}
                onChange={(e) => setEditingTest({ ...editingTest, role: e.target.value })}
                className="px-3 py-2 border border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)] text-[var(--studio-ink)] placeholder:text-[var(--studio-ink-subtle)] text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <input
                type="text"
                placeholder="Organization"
                value={editingTest.organization}
                onChange={(e) => setEditingTest({ ...editingTest, organization: e.target.value })}
                className="px-3 py-2 border border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)] text-[var(--studio-ink)] placeholder:text-[var(--studio-ink-subtle)] text-sm"
              />
              <input
                type="text"
                placeholder="Measurable Outcome"
                value={editingTest.outcome}
                onChange={(e) => setEditingTest({ ...editingTest, outcome: e.target.value })}
                className="px-3 py-2 border border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)] text-[var(--studio-ink)] placeholder:text-[var(--studio-ink-subtle)] text-sm"
              />
            </div>
            <textarea
              rows={3}
              placeholder="Client quote *"
              value={editingTest.quote}
              onChange={(e) => setEditingTest({ ...editingTest, quote: e.target.value })}
              className="w-full px-3 py-2 border border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)] text-[var(--studio-ink)] placeholder:text-[var(--studio-ink-subtle)] text-sm"
            />
            <div className="space-y-2 border border-[var(--studio-border)] bg-[var(--studio-surface-muted)] p-3.5">
              <p className="text-xs font-semibold text-[var(--studio-ink)]">Client Photo (optional)</p>
              <div className="flex flex-wrap items-center gap-3">
                {editingTest.imageUrl ? (
                  <img
                    src={editingTest.imageUrl}
                    alt={editingTest.clientName || 'Client preview'}
                    className="w-14 h-14 object-cover border border-[var(--studio-border)] bg-[var(--studio-surface-warm)] shrink-0"
                  />
                ) : (
                  <div className="w-14 h-14 border border-dashed border-[var(--studio-border-strong)] bg-[var(--studio-surface)] flex items-center justify-center text-[10px] font-mono text-[var(--studio-ink-subtle)] text-center leading-tight shrink-0">
                    No Photo
                  </div>
                )}
                <input
                  ref={testUploadRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/avif,image/gif"
                  className="hidden"
                  onChange={(e) => void handleUploadTestPhoto(e.target.files)}
                />
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={uploadingTest}
                    onClick={() => testUploadRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#B45309] hover:bg-[#92400E] disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    {uploadingTest ? 'Uploading...' : editingTest.imageUrl ? 'Replace Photo' : 'Upload Photo'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setPickerTarget('testimonial')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-[var(--studio-border-strong)] bg-[var(--studio-surface)] text-xs font-medium text-[var(--studio-ink)] hover:border-[var(--studio-bronze)] cursor-pointer"
                  >
                    <ImageIcon className="w-3.5 h-3.5" /> Choose from Library
                  </button>
                  {editingTest.imageUrl && (
                    <button
                      type="button"
                      onClick={() =>
                        setEditingTest({
                          ...editingTest,
                          mediaId: '',
                          imageUrl: '',
                        })
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-[var(--studio-danger-border)] text-xs font-medium text-[#DC2626] dark:text-[#F87171] hover:bg-[var(--studio-surface)] cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> Remove Photo
                    </button>
                  )}
                </div>
              </div>
            </div>
            <label className="inline-flex items-center gap-2 text-xs text-[var(--studio-ink)] cursor-pointer">
              <input
                type="checkbox"
                checked={editingTest.published}
                onChange={(e) => setEditingTest({ ...editingTest, published: e.target.checked })}
              />
              <span>Published on Homepage</span>
            </label>
            <div className="flex justify-end gap-3 pt-2">
              <button type="button" onClick={() => setEditingTest(null)} className="px-4 py-2 border border-[var(--studio-border-strong)] text-xs text-[var(--studio-ink)] cursor-pointer">
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  if (!editingTest.clientName || editingTest.quote.length < 5) {
                    onNotify('error', 'Client name and quote are required.');
                    return;
                  }
                  await saveTestimonial(editingTest);
                  setEditingTest(null);
                  onNotify('success', 'Testimonial saved.');
                }}
                className="px-5 py-2 bg-[var(--studio-primary-bg)] hover:bg-[#B45309] text-[var(--studio-primary-text)] hover:text-white text-xs font-semibold cursor-pointer"
              >
                Save Testimonial
              </button>
            </div>
          </div>
        </div>
      )}

      <MediaPickerModal
        open={pickerTarget !== null}
        onClose={() => setPickerTarget(null)}
        defaultCategory={pickerTarget === 'testimonial' ? 'Testimonials' : 'Team'}
        allowOrientation={pickerTarget === 'team'}
        defaultAspectClass="aspect-square"
        onSelect={(asset) => {
          if (pickerTarget === 'testimonial' && editingTest) {
            setEditingTest({
              ...editingTest,
              mediaId: asset.id,
              imageUrl: asset.url,
            });
          } else if (pickerTarget === 'team' && editingMember) {
            setEditingMember({
              ...editingMember,
              mediaId: asset.id,
              imageUrl: asset.url,
              altText: asset.altText || editingMember.name,
              framing: normalizeMediaFraming(asset.framing),
            });
          }
        }}
      />
    </div>
  );
}

function ServiceYouTubeLinksEditor({
  videos,
  isPodcast,
  onChange,
  onNotify,
}: {
  videos: ServiceVideoItem[];
  isPodcast: boolean;
  onChange: (next: ServiceVideoItem[]) => void;
  onNotify: PanelProps['onNotify'];
}) {
  const [urlInput, setUrlInput] = useState('');
  const [titleInput, setTitleInput] = useState('');
  const [labelInput, setLabelInput] = useState('');
  const [descInput, setDescInput] = useState('');

  const handleAdd = () => {
    const watchUrl = normalizeYouTubeWatchUrl(urlInput);
    const videoId = extractYouTubeVideoId(watchUrl);
    if (!watchUrl || !videoId) {
      onNotify(
        'error',
        'Please enter a valid YouTube link (e.g. youtube.com/watch?v=... or youtu.be/...).'
      );
      return;
    }
    if (videos.some((v) => extractYouTubeVideoId(v.url) === videoId)) {
      onNotify('error', 'This YouTube video is already attached.');
      return;
    }
    if (videos.length >= 24) {
      onNotify('error', 'Maximum 24 YouTube links per service.');
      return;
    }

    const nextItem: ServiceVideoItem = {
      id: `yt_${videoId}_${Date.now()}`,
      title: titleInput.trim() || (isPodcast ? `Podcast Episode (${videoId})` : `Studio Video (${videoId})`),
      url: watchUrl,
      published: true,
      ...(labelInput.trim() ? { episodeLabel: labelInput.trim().slice(0, 40) } : {}),
      ...(descInput.trim() ? { description: descInput.trim().slice(0, 600) } : {}),
    };

    onChange([...videos, nextItem]);
    setUrlInput('');
    setTitleInput('');
    setLabelInput('');
    setDescInput('');
  };

  const move = (idx: number, dir: -1 | 1) => {
    const targetIdx = idx + dir;
    if (targetIdx < 0 || targetIdx >= videos.length) return;
    const next = [...videos];
    [next[idx], next[targetIdx]] = [next[targetIdx], next[idx]];
    onChange(next);
  };

  const togglePublished = (id: string) => {
    onChange(
      videos.map((v) => (v.id === id ? { ...v, published: v.published === false } : v))
    );
  };

  return (
    <div className="p-4 bg-[var(--studio-surface-muted)] border border-[var(--studio-border)] space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Link2 className="w-4 h-4 text-[var(--studio-bronze)]" />
          <span className="text-xs font-semibold text-[var(--studio-ink)]">
            {isPodcast ? 'YouTube Podcast Episodes' : 'YouTube Showcase Video Links'}
          </span>
        </div>
        <span className="text-[11px] font-mono text-[var(--studio-ink-subtle)] tabular-nums">
          {videos.length} / 24
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
        <input
          type="url"
          value={urlInput}
          onChange={(e) => setUrlInput(e.target.value)}
          placeholder="YouTube URL (youtube.com/watch?v=... or youtu.be/...)"
          className="sm:col-span-5 px-3 py-2 border border-[var(--studio-border-strong)] bg-[var(--studio-surface)] text-[var(--studio-ink)] placeholder:text-[var(--studio-ink-subtle)] text-xs"
        />
        <input
          type="text"
          value={titleInput}
          onChange={(e) => setTitleInput(e.target.value)}
          placeholder={isPodcast ? 'Podcast Episode Title' : 'Video Title'}
          maxLength={160}
          className="sm:col-span-4 px-3 py-2 border border-[var(--studio-border-strong)] bg-[var(--studio-surface)] text-[var(--studio-ink)] placeholder:text-[var(--studio-ink-subtle)] text-xs"
        />
        <input
          type="text"
          value={labelInput}
          onChange={(e) => setLabelInput(e.target.value)}
          placeholder="Label (e.g. EP 05)"
          maxLength={40}
          className="sm:col-span-3 px-3 py-2 border border-[var(--studio-border-strong)] bg-[var(--studio-surface)] text-[var(--studio-ink)] placeholder:text-[var(--studio-ink-subtle)] text-xs"
        />
      </div>

      <input
        type="text"
        value={descInput}
        onChange={(e) => setDescInput(e.target.value)}
        placeholder="Short summary / description (optional)"
        maxLength={600}
        className="w-full px-3 py-2 border border-[var(--studio-border-strong)] bg-[var(--studio-surface)] text-[var(--studio-ink)] placeholder:text-[var(--studio-ink-subtle)] text-xs"
      />

      <button
        type="button"
        onClick={handleAdd}
        className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-[var(--studio-border-strong)] bg-[var(--studio-surface)] hover:border-[var(--studio-bronze)] text-[var(--studio-ink)] text-xs font-semibold cursor-pointer"
      >
        <Plus className="w-3.5 h-3.5 text-[var(--studio-bronze)]" />
        <span>Add YouTube Video</span>
      </button>

      {videos.length > 0 && (
        <div className="space-y-2 pt-1">
          {videos.map((v, idx) => {
            const thumb = getYouTubeThumbnailUrl(v.url);
            const isPublished = v.published !== false;
            return (
              <div
                key={v.id}
                className="flex items-center justify-between gap-3 p-2.5 bg-[var(--studio-surface)] border border-[var(--studio-border)]"
              >
                <div className="flex items-center gap-3 min-w-0">
                  {thumb && (
                    <img
                      src={thumb}
                      alt={v.title}
                      referrerPolicy="no-referrer"
                      className="w-16 h-10 object-cover bg-black shrink-0"
                    />
                  )}
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-[var(--studio-ink)] truncate">
                      {!isPublished ? '[Hidden] ' : ''}
                      {v.episodeLabel ? `${v.episodeLabel} · ` : ''}
                      {v.title}
                    </p>
                    {v.description && (
                      <p className="text-[11px] text-[var(--studio-ink-muted)] truncate">{v.description}</p>
                    )}
                    <p className="text-[11px] font-mono text-[var(--studio-ink-subtle)] truncate">
                      {v.url}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => togglePublished(v.id)}
                    aria-label={isPublished ? `Unpublish ${v.title}` : `Publish ${v.title}`}
                    title={isPublished ? 'Published (click to hide)' : 'Hidden (click to publish)'}
                    className={`p-1.5 cursor-pointer ${
                      isPublished
                        ? 'text-[var(--studio-success-text)]'
                        : 'text-[var(--studio-ink-subtle)]'
                    }`}
                  >
                    {isPublished ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => move(idx, -1)}
                    disabled={idx === 0}
                    aria-label="Move video up"
                    className="p-1.5 text-[var(--studio-ink-muted)] hover:text-[var(--studio-ink)] disabled:opacity-30 cursor-pointer"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => move(idx, 1)}
                    disabled={idx === videos.length - 1}
                    aria-label="Move video down"
                    className="p-1.5 text-[var(--studio-ink-muted)] hover:text-[var(--studio-ink)] disabled:opacity-30 cursor-pointer"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onChange(videos.filter((item) => item.id !== v.id))}
                    aria-label={`Remove ${v.title}`}
                    className="p-1.5 text-[#DC2626] dark:text-[#F87171] cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function AdminPodcastsEditor({ onNotify }: PanelProps) {
  const { services, gallery, saveService } = useCms();

  const podcastService =
    services.find((s) => s.id === 'svc_podcast') ||
    services.find((s) => s.slug.includes('podcast')) ||
    services.find((s) => s.title.toLowerCase().includes('podcast')) ||
    null;

  const [urlInput, setUrlInput] = useState('');
  const [titleInput, setTitleInput] = useState('');
  const [labelInput, setLabelInput] = useState('');
  const [descriptionInput, setDescriptionInput] = useState('');
  const [saving, setSaving] = useState(false);
  const [previewVideoId, setPreviewVideoId] = useState<string | null>(null);
  const [editingEpisode, setEditingEpisode] = useState<ServiceVideoItem | null>(null);

  const attachedEpisodes = podcastService?.youtubeVideos || [];
  const galleryPodcastVideos = gallery.filter(
    (g) => g.mediaType === 'video' && g.category?.toLowerCase().includes('podcast') && isYouTubeUrl(g.imageUrl)
  );

  const persistVideos = async (nextVideos: ServiceVideoItem[], successMessage: string) => {
    if (!podcastService) {
      onNotify('error', 'Podcast service record was not found. Create or publish a Podcast service first.');
      return false;
    }
    setSaving(true);
    try {
      await saveService({
        ...podcastService,
        youtubeVideos: nextVideos,
      });
      onNotify('success', successMessage);
      return true;
    } catch (err) {
      const detail = extractErrorMessage(err);
      onNotify('error', detail ? `Failed to update podcast videos: ${detail}` : 'Failed to update podcast videos.');
      return false;
    } finally {
      setSaving(false);
    }
  };

  const handleAddEpisode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    const watchUrl = normalizeYouTubeWatchUrl(urlInput);
    const videoId = extractYouTubeVideoId(watchUrl);
    if (!watchUrl || !videoId) {
      onNotify(
        'error',
        'Please enter a valid YouTube link (e.g. https://www.youtube.com/watch?v=... or https://youtu.be/...).'
      );
      return;
    }
    if (attachedEpisodes.some((v) => extractYouTubeVideoId(v.url) === videoId)) {
      onNotify('error', 'That YouTube podcast video is already added.');
      return;
    }
    if (attachedEpisodes.length >= 24) {
      onNotify('error', 'Maximum 24 YouTube podcast episodes allowed.');
      return;
    }

    const cleanTitle = titleInput.trim() || `Amani Studio Podcast (${videoId})`;
    const cleanLabel = labelInput.trim().slice(0, 40);
    const cleanDesc = descriptionInput.trim().slice(0, 600);
    const newEntry: ServiceVideoItem = {
      id: `pod_${videoId}_${Date.now()}`,
      title: cleanTitle,
      url: watchUrl,
      published: true,
      ...(cleanLabel ? { episodeLabel: cleanLabel } : {}),
      ...(cleanDesc ? { description: cleanDesc } : {}),
    };

    const ok = await persistVideos(
      [newEntry, ...attachedEpisodes],
      `Added "${cleanTitle}" to Podcast section.`
    );
    if (ok) {
      setUrlInput('');
      setTitleInput('');
      setLabelInput('');
      setDescriptionInput('');
    }
  };

  const handleMove = async (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= attachedEpisodes.length) return;
    const next = [...attachedEpisodes];
    [next[idx], next[target]] = [next[target], next[idx]];
    await persistVideos(next, 'Podcast episode order updated.');
  };

  const handleTogglePublish = async (episode: ServiceVideoItem) => {
    const nextPublished = episode.published === false;
    const next = attachedEpisodes.map((ep) =>
      ep.id === episode.id ? { ...ep, published: nextPublished } : ep
    );
    await persistVideos(
      next,
      nextPublished
        ? `"${episode.title}" published to website.`
        : `"${episode.title}" hidden from public website.`
    );
  };

  const handleDelete = async (episode: ServiceVideoItem) => {
    const next = attachedEpisodes.filter((ep) => ep.id !== episode.id);
    if (previewVideoId === episode.id) setPreviewVideoId(null);
    await persistVideos(next, `Removed "${episode.title}" from Podcasts.`);
  };

  const handleSaveEdit = async () => {
    if (!editingEpisode) return;
    const watchUrl = normalizeYouTubeWatchUrl(editingEpisode.url);
    const videoId = extractYouTubeVideoId(watchUrl);
    if (!watchUrl || !videoId || !editingEpisode.title.trim()) {
      onNotify('error', 'A valid YouTube URL and episode title are required.');
      return;
    }
    const next = attachedEpisodes.map((ep) =>
      ep.id === editingEpisode.id
        ? {
            ...editingEpisode,
            url: watchUrl,
            title: editingEpisode.title.trim(),
            published: editingEpisode.published !== false,
            ...(editingEpisode.episodeLabel?.trim()
              ? { episodeLabel: editingEpisode.episodeLabel.trim().slice(0, 40) }
              : { episodeLabel: undefined }),
            ...(editingEpisode.description?.trim()
              ? { description: editingEpisode.description.trim().slice(0, 600) }
              : { description: undefined }),
          }
        : ep
    );
    const ok = await persistVideos(next, 'Podcast episode updated.');
    if (ok) setEditingEpisode(null);
  };

  return (
    <div className="space-y-6">
      <div className="bg-[var(--studio-surface)] border border-[var(--studio-border)] p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-[var(--studio-ink)] flex items-center gap-2">
              <Mic className="w-5 h-5 text-[var(--studio-bronze)]" />
              <span>Podcasts on YouTube</span>
            </h2>
            <p className="text-xs text-[var(--studio-ink-subtle)] mt-1">
              Insert YouTube links for podcasts recorded at Amani Studio. Episodes appear in the
              Gallery section and on /services/{podcastService?.slug || 'podcast-production'}.
            </p>
          </div>
          <span className="text-xs font-mono text-[var(--studio-ink-subtle)] tabular-nums shrink-0">
            {attachedEpisodes.length} / 24 Episodes
          </span>
        </div>

        <form
          onSubmit={(e) => void handleAddEpisode(e)}
          className="p-4 bg-[var(--studio-surface-muted)] border border-[var(--studio-border)] space-y-3"
        >
          <p className="text-xs font-semibold text-[var(--studio-ink)] flex items-center gap-1.5">
            <Link2 className="w-3.5 h-3.5 text-[var(--studio-bronze)]" />
            <span>Insert YouTube Podcast Link</span>
          </p>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
            <input
              type="url"
              required
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="https://www.youtube.com/watch?v=... or https://youtu.be/..."
              aria-label="YouTube Podcast URL"
              className="md:col-span-5 px-3 py-2 border border-[var(--studio-border-strong)] bg-[var(--studio-surface)] text-[var(--studio-ink)] placeholder:text-[var(--studio-ink-subtle)] text-xs"
            />
            <input
              type="text"
              required
              value={titleInput}
              onChange={(e) => setTitleInput(e.target.value)}
              placeholder="Episode Title * (e.g. Founders Talk EP 04)"
              maxLength={160}
              aria-label="Podcast Episode Title"
              className="md:col-span-4 px-3 py-2 border border-[var(--studio-border-strong)] bg-[var(--studio-surface)] text-[var(--studio-ink)] placeholder:text-[var(--studio-ink-subtle)] text-xs"
            />
            <input
              type="text"
              value={labelInput}
              onChange={(e) => setLabelInput(e.target.value)}
              placeholder="Episode Label (optional, e.g. EP 04)"
              maxLength={40}
              aria-label="Episode Label"
              className="md:col-span-3 px-3 py-2 border border-[var(--studio-border-strong)] bg-[var(--studio-surface)] text-[var(--studio-ink)] placeholder:text-[var(--studio-ink-subtle)] text-xs"
            />
          </div>

          <input
            type="text"
            value={descriptionInput}
            onChange={(e) => setDescriptionInput(e.target.value)}
            placeholder="Episode description / guest summary (optional)"
            maxLength={600}
            aria-label="Podcast Episode Description"
            className="w-full px-3 py-2 border border-[var(--studio-border-strong)] bg-[var(--studio-surface)] text-[var(--studio-ink)] placeholder:text-[var(--studio-ink-subtle)] text-xs"
          />

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving || !podcastService}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#B45309] hover:bg-[#92400E] disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{saving ? 'Saving...' : 'Add Podcast Episode'}</span>
            </button>
          </div>
        </form>
      </div>

      {attachedEpisodes.length === 0 ? (
        <div className="bg-[var(--studio-surface)] border border-[var(--studio-border)] p-8 text-center space-y-2">
          <p className="text-sm font-medium text-[var(--studio-ink)]">
            No YouTube podcast episodes added here yet.
          </p>
          <p className="text-xs text-[var(--studio-ink-subtle)] max-w-md mx-auto">
            Paste any YouTube podcast link above to publish an interactive episode showcase on your
            website.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {attachedEpisodes.map((ep, idx) => {
            const thumb = getYouTubeThumbnailUrl(ep.url, 'hq');
            const embed = getYouTubeEmbedUrl(ep.url);
            const isPreviewing = previewVideoId === ep.id;
            return (
              <div
                key={ep.id}
                className="bg-[var(--studio-surface)] border border-[var(--studio-border)] flex flex-col justify-between"
              >
                <div>
                  <div className="aspect-video bg-black overflow-hidden relative">
                    {isPreviewing && embed ? (
                      <iframe
                        key={embed}
                        src={embed}
                        title={ep.title}
                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                        referrerPolicy="strict-origin-when-cross-origin"
                        allowFullScreen
                        className="w-full h-full border-0"
                      />
                    ) : (
                      <>
                        {thumb && (
                          <img
                            src={thumb}
                            alt={ep.title}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        )}
                        <button
                          type="button"
                          onClick={() => setPreviewVideoId(ep.id)}
                          aria-label={`Preview ${ep.title}`}
                          className="absolute inset-0 bg-black/35 hover:bg-black/25 flex items-center justify-center transition-colors cursor-pointer"
                        >
                          <span className="w-12 h-12 bg-[#D97706] text-white flex items-center justify-center">
                            <Play className="w-5 h-5 fill-current ml-0.5" />
                          </span>
                        </button>
                      </>
                    )}
                  </div>
                  <div className="p-4 space-y-1">
                    <p className="text-[11px] font-mono text-[var(--studio-bronze)] tabular-nums">
                      {ep.published === false ? 'Hidden Draft · ' : ''}
                      {ep.episodeLabel || `Episode ${String(idx + 1).padStart(2, '0')}`} · YouTube
                    </p>
                    <h3 className="text-sm font-semibold text-[var(--studio-ink)]">{ep.title}</h3>
                    {ep.description && (
                      <p className="text-xs text-[var(--studio-ink-muted)] line-clamp-2">
                        {ep.description}
                      </p>
                    )}
                    <a
                      href={ep.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] font-mono text-[var(--studio-ink-subtle)] hover:text-[var(--studio-bronze)] truncate max-w-full"
                    >
                      <span className="truncate">{ep.url}</span>
                      <ExternalLink className="w-3 h-3 shrink-0" />
                    </a>
                  </div>
                </div>

                <div className="px-4 py-3 border-t border-[var(--studio-border)] bg-[var(--studio-surface-muted)] flex items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setEditingEpisode({ ...ep })}
                      className="font-medium text-[var(--studio-bronze)] cursor-pointer"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviewVideoId(isPreviewing ? null : ep.id)}
                      className="text-[var(--studio-ink-secondary)] hover:text-[var(--studio-ink)] cursor-pointer"
                    >
                      {isPreviewing ? 'Stop' : 'Preview'}
                    </button>
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void handleTogglePublish(ep)}
                      aria-label={ep.published === false ? `Publish ${ep.title}` : `Hide ${ep.title}`}
                      title={ep.published === false ? 'Hidden (click to publish)' : 'Live (click to hide)'}
                      className={`p-1 cursor-pointer ${
                        ep.published === false
                          ? 'text-[var(--studio-ink-subtle)]'
                          : 'text-[var(--studio-success-text)]'
                      }`}
                    >
                      {ep.published === false ? (
                        <EyeOff className="w-3.5 h-3.5" />
                      ) : (
                        <Eye className="w-3.5 h-3.5" />
                      )}
                    </button>
                    <button
                      type="button"
                      disabled={idx === 0 || saving}
                      onClick={() => void handleMove(idx, -1)}
                      aria-label="Move episode up"
                      className="p-1 text-[var(--studio-ink-muted)] hover:text-[var(--studio-ink)] disabled:opacity-30 cursor-pointer"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === attachedEpisodes.length - 1 || saving}
                      onClick={() => void handleMove(idx, 1)}
                      aria-label="Move episode down"
                      className="p-1 text-[var(--studio-ink-muted)] hover:text-[var(--studio-ink)] disabled:opacity-30 cursor-pointer"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void handleDelete(ep)}
                      aria-label={`Remove ${ep.title}`}
                      className="p-1 text-[#DC2626] dark:text-[#F87171] cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {galleryPodcastVideos.length > 0 && (
        <div className="bg-[var(--studio-surface)] border border-[var(--studio-border)] p-5 space-y-2">
          <p className="text-xs font-semibold text-[var(--studio-ink)]">
            Also included from Gallery (&ldquo;Podcast&rdquo; category)
          </p>
          <p className="text-xs text-[var(--studio-ink-subtle)]">
            {galleryPodcastVideos.map((g) => g.title).join(' · ')}
          </p>
        </div>
      )}

      {editingEpisode && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-[var(--studio-surface)] border border-[var(--studio-border)] max-w-lg w-full p-6 space-y-4">
            <h3 className="text-base font-semibold text-[var(--studio-ink)]">Edit Podcast Episode</h3>
            <div>
              <label className="block text-xs text-[var(--studio-ink-muted)] mb-1">YouTube URL *</label>
              <input
                type="url"
                value={editingEpisode.url}
                onChange={(e) => setEditingEpisode({ ...editingEpisode, url: e.target.value })}
                className="w-full px-3 py-2 border border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)] text-[var(--studio-ink)] text-sm"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs text-[var(--studio-ink-muted)] mb-1">Episode Title *</label>
                <input
                  type="text"
                  value={editingEpisode.title}
                  onChange={(e) => setEditingEpisode({ ...editingEpisode, title: e.target.value })}
                  maxLength={160}
                  className="w-full px-3 py-2 border border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)] text-[var(--studio-ink)] text-sm"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--studio-ink-muted)] mb-1">Episode Label</label>
                <input
                  type="text"
                  value={editingEpisode.episodeLabel || ''}
                  onChange={(e) =>
                    setEditingEpisode({ ...editingEpisode, episodeLabel: e.target.value })
                  }
                  placeholder="EP 04"
                  maxLength={40}
                  className="w-full px-3 py-2 border border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)] text-[var(--studio-ink)] text-sm"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs text-[var(--studio-ink-muted)] mb-1">Episode Description</label>
              <textarea
                rows={2}
                value={editingEpisode.description || ''}
                onChange={(e) =>
                  setEditingEpisode({ ...editingEpisode, description: e.target.value })
                }
                maxLength={600}
                className="w-full px-3 py-2 border border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)] text-[var(--studio-ink)] text-sm"
              />
            </div>
            <label className="inline-flex items-center gap-2 text-xs text-[var(--studio-ink)] cursor-pointer">
              <input
                type="checkbox"
                checked={editingEpisode.published !== false}
                onChange={(e) =>
                  setEditingEpisode({ ...editingEpisode, published: e.target.checked })
                }
              />
              <span>Published on Website</span>
            </label>
            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setEditingEpisode(null)}
                className="px-4 py-2 border border-[var(--studio-border-strong)] text-xs text-[var(--studio-ink)] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSaveEdit()}
                className="inline-flex items-center gap-1.5 px-5 py-2 bg-[var(--studio-primary-bg)] hover:bg-[#B45309] text-[var(--studio-primary-text)] hover:text-white text-xs font-semibold cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" /> Save Episode
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

