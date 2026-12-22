import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Check, Film, Link2, Play, SlidersHorizontal, Trash2, Upload, X } from 'lucide-react';
import { useCms } from '../../context/CmsContext';
import { DEFAULT_MEDIA_FRAMING, normalizeMediaFraming } from '../../lib/mediaFraming';
import { getYouTubeThumbnailUrl, isYouTubeUrl } from '../../lib/youtube';
import type { MediaAsset, MediaFraming } from '../../types/cms';
import { MediaFrame } from '../MediaFrame';
import { MediaFramingControls } from './MediaFramingControls';

interface MediaPickerModalProps {
  open: boolean;
  onClose: () => void;
  onSelect: (asset: MediaAsset) => void;
  defaultCategory?: string;
  allowVideo?: boolean;
  framingVariant?: 'circle' | 'frame';
  allowOrientation?: boolean;
  defaultAspectClass?: string;
}

export function MediaPickerModal({
  open,
  onClose,
  onSelect,
  defaultCategory = 'General',
  allowVideo = false,
  framingVariant = 'frame',
  allowOrientation = true,
  defaultAspectClass = 'aspect-[4/3]',
}: MediaPickerModalProps) {
  const {
    mediaAssets,
    mediaUsageMap,
    adminRole,
    uploadMediaFiles,
    addYouTubeVideoAsset,
    updateMediaMetadata,
    deleteMediaAsset,
  } = useCms();
  const canDeleteMedia = adminRole === 'owner' || adminRole === 'admin';
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [savingFraming, setSavingFraming] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const [selectedAsset, setSelectedAsset] = useState<MediaAsset | null>(null);
  const [draftFraming, setDraftFraming] = useState<MediaFraming>(DEFAULT_MEDIA_FRAMING);
  const [youtubeMode, setYoutubeMode] = useState(false);
  const [youtubeUrl, setYoutubeUrl] = useState('');
  const [youtubeTitle, setYoutubeTitle] = useState('');
  const [savingYoutube, setSavingYoutube] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const uploadInFlightRef = useRef(false);

  const availableCategories = useMemo(() => {
    const base = new Set<string>([
      'All',
      'Hero Slides',
      'Services',
      'Promotions',
      'Products',
      'Gallery',
      'Team',
      'Testimonials',
      'About & Studio',
      'Branding',
      'General',
    ]);
    if (defaultCategory) base.add(defaultCategory);
    mediaAssets.forEach((a) => {
      if (a.category) base.add(a.category);
    });
    return Array.from(base);
  }, [mediaAssets, defaultCategory]);

  const filtered = useMemo(() => {
    return mediaAssets.filter((a) => {
      if (!allowVideo && a.mediaType === 'video') return false;
      if (categoryFilter !== 'All' && a.category !== categoryFilter) return false;
      if (!search.trim()) return true;
      const q = search.toLowerCase();
      return (
        a.filename.toLowerCase().includes(q) ||
        a.category.toLowerCase().includes(q) ||
        a.altText.toLowerCase().includes(q)
      );
    });
  }, [mediaAssets, allowVideo, categoryFilter, search]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (selectedAsset) {
          setSelectedAsset(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, selectedAsset, onClose]);

  if (!open) return null;

  const openFramingStep = (asset: MediaAsset) => {
    setSelectedAsset(asset);
    setDraftFraming(normalizeMediaFraming(asset.framing));
  };

  const handleConfirmAsset = async (asset: MediaAsset, framing: MediaFraming) => {
    setSavingFraming(true);
    setUploadError('');
    try {
      const normalized = normalizeMediaFraming(framing);
      await updateMediaMetadata(asset.id, {
        category: asset.category || defaultCategory,
        altText: asset.altText || '',
        framing: normalized,
      });
      onSelect({ ...asset, framing: normalized });
      setSelectedAsset(null);
      onClose();
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : 'Could not save framing settings. Try again.'
      );
    } finally {
      setSavingFraming(false);
    }
  };

  const handleUpload = async (files: FileList | null) => {
    if (!files || files.length === 0 || uploadInFlightRef.current) return;
    uploadInFlightRef.current = true;
    setUploadError('');
    setUploadProgress(5);
    setUploading(true);
    try {
      const created = await uploadMediaFiles(
        Array.from(files),
        defaultCategory,
        undefined,
        (pct) => setUploadProgress(pct)
      );
      if (created[0]) {
        openFramingStep(created[0]);
      }
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : 'Upload failed. Please check the file type and size and try again.'
      );
    } finally {
      uploadInFlightRef.current = false;
      setUploading(false);
      setUploadProgress(0);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleAddYouTube = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingYoutube) return;
    setUploadError('');
    setSavingYoutube(true);
    try {
      const created = await addYouTubeVideoAsset({
        url: youtubeUrl,
        title: youtubeTitle,
        category: defaultCategory,
      });
      setYoutubeUrl('');
      setYoutubeTitle('');
      setYoutubeMode(false);
      openFramingStep(created);
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : 'Please enter a valid YouTube link and try again.'
      );
    } finally {
      setSavingYoutube(false);
    }
  };

  const handleDeleteAsset = async (asset: MediaAsset) => {
    setDeletingId(asset.id);
    setUploadError('');
    try {
      const usedIn = mediaUsageMap[asset.id] || [];
      await deleteMediaAsset(asset, { detachReferences: usedIn.length > 0 });
      setConfirmDeleteId(null);
      if (selectedAsset?.id === asset.id) setSelectedAsset(null);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Failed to delete media asset.');
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Select Media Asset"
      className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
    >
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDraggingOver(true);
        }}
        onDragLeave={() => setIsDraggingOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDraggingOver(false);
          if (!selectedAsset && e.dataTransfer.files?.length) {
            void handleUpload(e.dataTransfer.files);
          }
        }}
        className={`bg-[var(--studio-surface)] border max-w-4xl w-full max-h-[88vh] flex flex-col transition-colors ${
          isDraggingOver ? 'border-[#B45309]' : 'border-[var(--studio-border)]'
        }`}
      >
        <div className="px-6 py-4 border-b border-[var(--studio-border)] flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            {selectedAsset && (
              <button
                type="button"
                onClick={() => setSelectedAsset(null)}
                aria-label="Back to media library"
                className="p-1.5 border border-[var(--studio-border-strong)] text-[var(--studio-ink-secondary)] hover:text-[var(--studio-ink)] cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
            )}
            <div>
              <h3 className="text-base font-semibold text-[var(--studio-ink)]">
                {selectedAsset
                  ? `Fit & Orientation — ${selectedAsset.filename}`
                  : 'Select from Media Library'}
              </h3>
              <p className="text-xs text-[var(--studio-ink-subtle)]">
                {selectedAsset
                  ? 'Choose Portrait or Landscape, fit mode, zoom, and focal position before applying.'
                  : allowVideo
                    ? 'Choose an existing asset, upload a photograph, or insert a YouTube link.'
                    : 'Choose an existing photograph or upload a new photograph.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setSelectedAsset(null);
              setYoutubeMode(false);
              setUploadError('');
              onClose();
            }}
            aria-label="Close media picker"
            className="p-2 text-[var(--studio-ink-muted)] hover:text-[var(--studio-ink)] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {!selectedAsset && (
          <div className="px-6 py-3 border-b border-[var(--studio-border)] bg-[var(--studio-surface-muted)] space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search filename, category, or alt text..."
                className="flex-1 min-w-[200px] px-3 py-2 bg-[var(--studio-surface)] text-[var(--studio-ink)] placeholder:text-[var(--studio-ink-subtle)] border border-[var(--studio-border-strong)] text-sm focus:outline-none focus:border-[var(--studio-bronze)]"
              />

              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept="image/jpeg,image/png,image/webp,image/avif,image/gif,image/x-icon,image/vnd.microsoft.icon"
                className="hidden"
                onChange={(e) => void handleUpload(e.target.files)}
              />
              <button
                type="button"
                disabled={uploading}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-2 px-4 py-2 bg-[#B45309] hover:bg-[#92400E] disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>{uploading ? `Uploading ${uploadProgress}%...` : 'Upload Photograph'}</span>
              </button>

              {allowVideo && (
                <button
                  type="button"
                  onClick={() => {
                    setUploadError('');
                    setYoutubeMode((prev) => !prev);
                  }}
                  className="inline-flex items-center gap-2 px-3.5 py-2 border border-[var(--studio-border-strong)] bg-[var(--studio-surface)] hover:border-[var(--studio-bronze)] text-[var(--studio-ink)] text-xs font-semibold cursor-pointer"
                >
                  <Link2 className="w-3.5 h-3.5 text-[var(--studio-bronze)]" />
                  <span>Insert YouTube Link</span>
                </button>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-1">
              {availableCategories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryFilter(cat)}
                  className={`px-2.5 py-1 text-[11px] font-medium cursor-pointer transition-colors ${
                    categoryFilter === cat
                      ? 'bg-[var(--studio-primary-bg)] text-[var(--studio-primary-text)]'
                      : 'bg-[var(--studio-surface)] text-[var(--studio-ink-muted)] hover:text-[var(--studio-ink)] border border-[var(--studio-border)]'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>
        )}

        {!selectedAsset && allowVideo && youtubeMode && (
          <form
            onSubmit={(e) => void handleAddYouTube(e)}
            className="px-6 py-3 border-b border-[var(--studio-border)] bg-[var(--studio-surface)] grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center"
          >
            <input
              type="url"
              required
              value={youtubeUrl}
              onChange={(e) => setYoutubeUrl(e.target.value)}
              placeholder="Paste YouTube URL (youtube.com/watch?v=... or youtu.be/...)"
              aria-label="YouTube Video URL"
              className="sm:col-span-6 px-3 py-2 border border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)] text-[var(--studio-ink)] placeholder:text-[var(--studio-ink-subtle)] text-xs"
            />
            <input
              type="text"
              value={youtubeTitle}
              onChange={(e) => setYoutubeTitle(e.target.value)}
              placeholder="Video title (optional)"
              maxLength={140}
              aria-label="YouTube Video Title"
              className="sm:col-span-3 px-3 py-2 border border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)] text-[var(--studio-ink)] placeholder:text-[var(--studio-ink-subtle)] text-xs"
            />
            <button
              type="submit"
              disabled={savingYoutube}
              className="sm:col-span-3 px-3.5 py-2 bg-[var(--studio-primary-bg)] hover:bg-[#B45309] disabled:opacity-60 text-[var(--studio-primary-text)] hover:text-white text-xs font-semibold cursor-pointer"
            >
              {savingYoutube ? 'Saving...' : 'Add & Select'}
            </button>
          </form>
        )}

        {uploading && (
          <div className="px-6 pt-3">
            <div className="w-full h-1.5 bg-[var(--studio-border)] overflow-hidden">
              <div
                className="h-full bg-[#B45309] transition-all duration-200"
                style={{ width: `${Math.max(8, uploadProgress)}%` }}
              />
            </div>
          </div>
        )}

        {uploadError && (
          <div className="mx-6 mt-4 p-3 bg-[var(--studio-error-bg)] border border-[var(--studio-error-border)] text-[var(--studio-error-text)] text-xs">
            {uploadError}
          </div>
        )}

        {selectedAsset ? (
          <div className="p-6 overflow-y-auto space-y-5">
            <MediaFramingControls
              imageUrl={selectedAsset.url}
              alt={selectedAsset.altText || selectedAsset.filename}
              mediaType={selectedAsset.mediaType}
              value={draftFraming}
              onChange={setDraftFraming}
              variant={framingVariant}
              allowOrientation={allowOrientation}
              defaultAspectClass={defaultAspectClass}
            />

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[var(--studio-border)]">
              <button
                type="button"
                onClick={() => setSelectedAsset(null)}
                className="px-4 py-2 border border-[var(--studio-border-strong)] text-xs font-medium text-[var(--studio-ink-secondary)] hover:text-[var(--studio-ink)] cursor-pointer"
              >
                Choose Another File
              </button>
              <button
                type="button"
                disabled={savingFraming}
                onClick={() => void handleConfirmAsset(selectedAsset, draftFraming)}
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-[var(--studio-primary-bg)] hover:bg-[#B45309] disabled:opacity-60 text-[var(--studio-primary-text)] hover:text-white text-xs font-semibold cursor-pointer"
              >
                <Check className="w-4 h-4" />
                <span>{savingFraming ? 'Applying...' : 'Apply Fit & Use Photo'}</span>
              </button>
            </div>
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-10 text-center space-y-2 overflow-y-auto">
            <p className="text-sm font-medium text-[var(--studio-ink)]">
              No images found for this filter.
            </p>
            <p className="text-xs text-[var(--studio-ink-subtle)]">
              Upload a new photograph above or switch to &ldquo;All&rdquo; categories.
            </p>
            {categoryFilter !== 'All' && (
              <button
                type="button"
                onClick={() => setCategoryFilter('All')}
                className="mt-2 px-3.5 py-1.5 border border-[var(--studio-border-strong)] text-xs font-medium text-[var(--studio-ink)] cursor-pointer"
              >
                Show All Categories
              </button>
            )}
          </div>
        ) : (
          <div className="p-6 overflow-y-auto grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
            {filtered.map((asset) => {
              const isYoutube = asset.mediaType === 'video' && isYouTubeUrl(asset.url);
              const isConfirmingDelete = confirmDeleteId === asset.id;
              const videoPoster =
                asset.thumbnailUrl || (isYoutube ? getYouTubeThumbnailUrl(asset.url) || '' : '');
              return (
                <div
                  key={asset.id}
                  className="group border border-[var(--studio-border)] hover:border-[var(--studio-bronze)] bg-[var(--studio-surface-muted)] overflow-hidden flex flex-col justify-between"
                >
                  <button
                    type="button"
                    onClick={() => openFramingStep(asset)}
                    className="block w-full text-left cursor-pointer"
                  >
                    <div className="aspect-[4/3] w-full shrink-0 overflow-hidden bg-[#141413] relative">
                      {asset.mediaType === 'video' ? (
                        videoPoster ? (
                          <>
                            <MediaFrame
                              src={videoPoster}
                              alt={asset.altText || asset.filename}
                              mediaType="image"
                              framing={asset.framing}
                              className="w-full h-full"
                              imgClassName="w-full h-full object-cover"
                            />
                            <span className="absolute bottom-2 left-2 px-1.5 py-0.5 bg-black/75 text-white text-[9px] font-mono uppercase flex items-center gap-1">
                              {isYoutube ? (
                                <Play className="w-2.5 h-2.5 text-[#F59E0B]" />
                              ) : (
                                <Film className="w-2.5 h-2.5 text-[#F59E0B]" />
                              )}{' '}
                              {isYoutube ? 'YouTube' : 'Video'}
                            </span>
                          </>
                        ) : (
                          <div className="w-full h-full flex flex-col items-center justify-center gap-1.5 bg-[#141413] text-[#D6D3D1] p-3 text-center">
                            <Film className="w-7 h-7 text-[#F59E0B]" />
                            <span className="text-[10px] font-mono uppercase tracking-wider text-white/80">
                              {isYoutube ? 'YouTube Video' : 'Video Reel'}
                            </span>
                          </div>
                        )
                      ) : (
                      <MediaFrame
                        src={asset.url}
                        alt={asset.altText || asset.filename}
                        mediaType="image"
                        framing={asset.framing}
                        className="w-full h-full"
                        imgClassName="w-full h-full object-cover"
                      />
                    )}
                    <span className="absolute top-2 right-2 px-2 py-1 bg-black/75 text-white text-[10px] font-medium flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                      <SlidersHorizontal className="w-3 h-3" /> Fit &amp; Select
                    </span>
                  </div>
                  <div className="p-2.5 space-y-0.5">
                    <p className="text-xs font-medium text-[var(--studio-ink)] truncate">{asset.filename}</p>
                    <p className="text-[11px] text-[var(--studio-ink-subtle)] truncate">
                      {asset.category}
                      {asset.framing?.orientation && asset.framing.orientation !== 'auto'
                        ? ` · ${asset.framing.orientation}`
                        : ''}
                    </p>
                  </div>
                </button>
                <div className="px-2.5 pb-2.5 flex items-center justify-between gap-2">
                  {isConfirmingDelete ? (
                    <div className="flex items-center justify-between w-full gap-1">
                      <button
                        type="button"
                        disabled={deletingId === asset.id}
                        onClick={() => void handleDeleteAsset(asset)}
                        className="text-[11px] font-semibold text-[#DC2626] dark:text-[#F87171] hover:underline cursor-pointer"
                      >
                        {deletingId === asset.id ? 'Deleting...' : 'Confirm Delete'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="text-[11px] text-[var(--studio-ink-subtle)] cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => openFramingStep(asset)}
                        className="text-[11px] font-medium text-[var(--studio-bronze)] hover:text-[var(--studio-bronze-hover)] cursor-pointer"
                      >
                        Adjust Fit
                      </button>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            onSelect(asset);
                            onClose();
                          }}
                          className="text-[11px] font-semibold text-[var(--studio-ink)] hover:text-[var(--studio-bronze)] cursor-pointer"
                        >
                          Select
                        </button>
                        {canDeleteMedia && (
                          <button
                            type="button"
                            title="Delete from library"
                            aria-label={`Delete ${asset.filename}`}
                            onClick={() => setConfirmDeleteId(asset.id)}
                            className="p-0.5 text-[var(--studio-ink-muted)] hover:text-[#DC2626] dark:hover:text-[#F87171] cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </>
                  )}
                </div>
              </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
