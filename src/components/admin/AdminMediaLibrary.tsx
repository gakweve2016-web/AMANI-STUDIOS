import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Copy, Database, Eye, Film, HardDrive, Link2, Play, RefreshCw, Trash2, Upload, X } from 'lucide-react';
import { useCms } from '../../context/CmsContext';
import { useVerifiedMediaUrl } from '../../hooks/useVerifiedMediaUrl';
import { DEFAULT_MEDIA_FRAMING, normalizeMediaFraming } from '../../lib/mediaFraming';
import { formatBytes } from '../../lib/validation';
import { getYouTubeEmbedUrl, getYouTubeThumbnailUrl, isYouTubeUrl } from '../../lib/youtube';
import type { MediaAsset, MediaFraming } from '../../types/cms';
import { MediaFrame } from '../MediaFrame';
import { MediaFramingControls } from './MediaFramingControls';

interface AdminMediaLibraryProps {
  onNotify: (type: 'success' | 'error', text: string) => void;
}

const MEDIA_CATEGORIES = [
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
];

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

export function AdminMediaLibrary({ onNotify }: AdminMediaLibraryProps) {
  const {
    mediaAssets,
    mediaUsageMap,
    storageStatus,
    hostingerStorageStatus,
    adminRole,
    checkCloudStorageStatus,
    verifyHostingerStorage,
    uploadMediaFiles,
    addYouTubeVideoAsset,
    replaceMediaFile,
    updateMediaMetadata,
    deleteMediaAsset,
  } = useCms();

  const canDeleteMedia = adminRole === 'owner' || adminRole === 'admin';

  const [categoryFilter, setCategoryFilter] = useState('All');
  const [uploadCategory, setUploadCategory] = useState('Gallery');
  const [search, setSearch] = useState('');
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [storageWarning, setStorageWarning] = useState('');
  const [checkingStorage, setCheckingStorage] = useState(false);
  const [previewAsset, setPreviewAsset] = useState<MediaAsset | null>(null);
  const [editingAsset, setEditingAsset] = useState<MediaAsset | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editAlt, setEditAlt] = useState('');
  const [editCat, setEditCat] = useState('');
  const [editFraming, setEditFraming] = useState<MediaFraming>(DEFAULT_MEDIA_FRAMING);
  const [confirmDelete, setConfirmDelete] = useState<MediaAsset | null>(null);
  const [detachOnDelete, setDetachOnDelete] = useState(true);
  const [deleting, setDeleting] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [youtubeFormOpen, setYoutubeFormOpen] = useState(false);
  const [youtubeUrl, setYoutubeUrl] = useState('');
  const [youtubeTitle, setYoutubeTitle] = useState('');
  const [savingYoutube, setSavingYoutube] = useState(false);

  const uploadInputRef = useRef<HTMLInputElement>(null);
  const replaceInputRef = useRef<HTMLInputElement>(null);
  const uploadInFlightRef = useRef(false);
  const [replaceTarget, setReplaceTarget] = useState<MediaAsset | null>(null);
  const {
    resolvedUrl: verifiedPreviewUrl,
    hasError: previewError,
    markLoaded: markPreviewLoaded,
    markFailed: markPreviewFailed,
    retry: retryPreview,
  } = useVerifiedMediaUrl(previewAsset?.url, previewAsset?.mediaType || 'image');

  useEffect(() => {
    if (!previewAsset && !editingAsset && !confirmDelete && !confirmBulkDelete) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (confirmBulkDelete) setConfirmBulkDelete(false);
        else if (confirmDelete) setConfirmDelete(null);
        else if (editingAsset) setEditingAsset(null);
        else if (previewAsset) setPreviewAsset(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [previewAsset, editingAsset, confirmDelete, confirmBulkDelete]);

  useEffect(() => {
    const validIds = new Set(mediaAssets.map((a) => a.id));
    setSelectedIds((prev) => prev.filter((id) => validIds.has(id)));
  }, [mediaAssets]);

  const legacyBlobCount = useMemo(
    () =>
      mediaAssets.filter(
        (a) =>
          a.storageProvider === 'firestore-blob' ||
          a.storagePath?.startsWith('firestore-blob/') ||
          a.url.startsWith('/api/media/blob/')
      ).length,
    [mediaAssets]
  );

  const filtered = useMemo(() => {
    return mediaAssets.filter((a) => {
      if (categoryFilter !== 'All' && a.category !== categoryFilter) return false;
      if (!search.trim()) return true;
      const q = search.toLowerCase();
      return (
        a.filename.toLowerCase().includes(q) ||
        a.altText.toLowerCase().includes(q) ||
        a.category.toLowerCase().includes(q)
      );
    });
  }, [mediaAssets, categoryFilter, search]);

  const handleUploadFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0 || uploadInFlightRef.current) return;
    uploadInFlightRef.current = true;
    setStorageWarning('');
    setUploadProgress(5);
    setUploading(true);
    try {
      const created = await uploadMediaFiles(
        Array.from(fileList),
        uploadCategory,
        undefined,
        (pct) => setUploadProgress(pct)
      );
      onNotify('success', `Uploaded ${created.length} file(s) to persistent storage.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Upload failed.';
      setStorageWarning(msg);
      onNotify('error', msg);
    } finally {
      uploadInFlightRef.current = false;
      setUploading(false);
      setUploadProgress(0);
      if (uploadInputRef.current) uploadInputRef.current.value = '';
    }
  };

  const handleReplaceFile = async (fileList: FileList | null) => {
    if (!fileList || !fileList[0] || !replaceTarget || uploadInFlightRef.current) return;
    uploadInFlightRef.current = true;
    setUploadProgress(5);
    setUploading(true);
    try {
      await replaceMediaFile(replaceTarget, fileList[0], (pct) => setUploadProgress(pct));
      onNotify('success', `Replaced "${replaceTarget.filename}" and updated all referencing sections.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to replace media file.');
    } finally {
      uploadInFlightRef.current = false;
      setUploading(false);
      setUploadProgress(0);
      setReplaceTarget(null);
      if (replaceInputRef.current) replaceInputRef.current.value = '';
    }
  };

  const handleSaveMeta = async () => {
    if (!editingAsset) return;
    try {
      await updateMediaMetadata(editingAsset.id, {
        filename: editTitle.trim() || editingAsset.filename,
        category: editCat,
        altText: editAlt,
        framing: editFraming,
      });
      setEditingAsset(null);
      onNotify('success', 'Media metadata and framing saved.');
    } catch {
      onNotify('error', 'Failed to update media metadata.');
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmDelete || deleting) return;
    setDeleting(true);
    try {
      const usedIn = mediaUsageMap[confirmDelete.id] || [];
      const result = await deleteMediaAsset(confirmDelete, {
        detachReferences: usedIn.length > 0 && detachOnDelete,
      });
      const notes: string[] = [];
      if (result.detachedCount > 0) notes.push(`cleared from ${result.detachedCount} slot(s)`);
      if (result.hiddenCount > 0) notes.push(`hidden ${result.hiddenCount} Hero/Gallery item(s)`);
      onNotify(
        'success',
        `Deleted "${confirmDelete.filename}" from Media Library${
          notes.length > 0 ? ` (${notes.join(', ')})` : ''
        }.`
      );
      setSelectedIds((prev) => prev.filter((id) => id !== confirmDelete.id));
      setConfirmDelete(null);
    } catch (err) {
      const detail = extractErrorMessage(err);
      onNotify('error', detail ? `Failed to delete media asset: ${detail}` : 'Failed to delete media asset.');
    } finally {
      setDeleting(false);
    }
  };

  const handleConfirmBulkDelete = async () => {
    if (selectedIds.length === 0 || deleting) return;
    setDeleting(true);
    const targets = mediaAssets.filter((a) => selectedIds.includes(a.id));
    let deletedCount = 0;
    let failedCount = 0;
    try {
      for (const asset of targets) {
        try {
          const usedIn = mediaUsageMap[asset.id] || [];
          await deleteMediaAsset(asset, { detachReferences: usedIn.length > 0 });
          deletedCount += 1;
        } catch {
          failedCount += 1;
        }
      }
      setSelectedIds([]);
      setConfirmBulkDelete(false);
      if (failedCount > 0) {
        onNotify(
          'error',
          `Deleted ${deletedCount} image(s); ${failedCount} failed. Check permissions or storage status.`
        );
      } else {
        onNotify('success', `Deleted ${deletedCount} image(s) from Media Library.`);
      }
    } finally {
      setDeleting(false);
    }
  };

  const handleAddYouTubeLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingYoutube) return;
    setSavingYoutube(true);
    try {
      const created = await addYouTubeVideoAsset({
        url: youtubeUrl,
        title: youtubeTitle,
        category: uploadCategory,
      });
      onNotify('success', `Saved YouTube video "${created.filename}" to ${uploadCategory}.`);
      setYoutubeUrl('');
      setYoutubeTitle('');
      setYoutubeFormOpen(false);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Could not add YouTube link.');
    } finally {
      setSavingYoutube(false);
    }
  };

  return (
    <div className="space-y-6">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDraggingOver(true);
        }}
        onDragLeave={() => setIsDraggingOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDraggingOver(false);
          if (e.dataTransfer.files?.length) {
            void handleUploadFiles(e.dataTransfer.files);
          }
        }}
        className={`bg-[var(--studio-surface)] border p-6 space-y-4 transition-colors ${
          isDraggingOver
            ? 'border-[#B45309] bg-[var(--studio-warning-bg)]'
            : 'border-[var(--studio-border)]'
        }`}
      >
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-[var(--studio-ink)]">
              Centralized Media Library
            </h2>
            <p className="text-xs text-[var(--studio-ink-subtle)] mt-0.5">
              Drag &amp; drop or upload photographs to Hostinger persistent storage (JPEG, PNG, WebP, AVIF, GIF, ICO, max 15 MB), replace existing files, or delete images cleanly.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <select
              value={uploadCategory}
              onChange={(e) => setUploadCategory(e.target.value)}
              aria-label="Target upload category"
              className="px-3 py-2 border border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)] text-[var(--studio-ink)] text-xs font-medium"
            >
              {MEDIA_CATEGORIES.filter((c) => c !== 'All').map((c) => (
                <option key={c} value={c}>
                  Category: {c}
                </option>
              ))}
            </select>

            <input
              ref={uploadInputRef}
              type="file"
              multiple
              accept="image/jpeg,image/png,image/webp,image/avif,image/gif,image/x-icon,image/vnd.microsoft.icon"
              className="hidden"
              onChange={(e) => void handleUploadFiles(e.target.files)}
            />
            <input
              ref={replaceInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/avif,image/gif,image/x-icon,image/vnd.microsoft.icon"
              className="hidden"
              onChange={(e) => void handleReplaceFile(e.target.files)}
            />

            <button
              type="button"
              disabled={uploading}
              onClick={() => uploadInputRef.current?.click()}
              className="inline-flex items-center gap-2 px-4 py-2 bg-[#B45309] hover:bg-[#92400E] disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
            >
              <Upload className="w-4 h-4" />
              <span>{uploading ? `Uploading ${uploadProgress}%...` : 'Upload Photographs'}</span>
            </button>

            <button
              type="button"
              onClick={() => setYoutubeFormOpen((prev) => !prev)}
              className="inline-flex items-center gap-2 px-3.5 py-2 border border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)] hover:border-[var(--studio-bronze)] text-[var(--studio-ink)] text-xs font-semibold cursor-pointer"
            >
              <Link2 className="w-4 h-4 text-[var(--studio-bronze)]" />
              <span>Add YouTube Link</span>
            </button>
          </div>
        </div>

        {youtubeFormOpen && (
          <form
            onSubmit={(e) => void handleAddYouTubeLink(e)}
            className="p-4 bg-[var(--studio-surface-muted)] border border-[var(--studio-border)] space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-[var(--studio-ink)]">
                Add YouTube Video Link (saved to category: {uploadCategory})
              </p>
              <button
                type="button"
                onClick={() => setYoutubeFormOpen(false)}
                aria-label="Close YouTube form"
                className="text-[var(--studio-ink-subtle)] hover:text-[var(--studio-ink)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
              <input
                type="url"
                required
                value={youtubeUrl}
                onChange={(e) => setYoutubeUrl(e.target.value)}
                placeholder="https://www.youtube.com/watch?v=... or https://youtu.be/..."
                aria-label="YouTube Video URL"
                className="md:col-span-6 px-3 py-2 border border-[var(--studio-border-strong)] bg-[var(--studio-surface)] text-[var(--studio-ink)] placeholder:text-[var(--studio-ink-subtle)] text-xs"
              />
              <input
                type="text"
                value={youtubeTitle}
                onChange={(e) => setYoutubeTitle(e.target.value)}
                placeholder="Video title (optional)"
                maxLength={140}
                aria-label="YouTube Video Title"
                className="md:col-span-4 px-3 py-2 border border-[var(--studio-border-strong)] bg-[var(--studio-surface)] text-[var(--studio-ink)] placeholder:text-[var(--studio-ink-subtle)] text-xs"
              />
              <button
                type="submit"
                disabled={savingYoutube}
                className="md:col-span-2 px-4 py-2 bg-[var(--studio-primary-bg)] hover:bg-[#B45309] disabled:opacity-60 text-[var(--studio-primary-text)] hover:text-white text-xs font-semibold cursor-pointer"
              >
                {savingYoutube ? 'Saving...' : 'Save YouTube Video'}
              </button>
            </div>
          </form>
        )}

        {/* Hostinger Persistent Photograph Storage Status */}
        <div className="space-y-2.5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 bg-[var(--studio-surface-muted)] border border-[var(--studio-border)] text-xs">
            <div className="flex items-start sm:items-center gap-2.5">
              {storageStatus === 'hostinger-storage' ? (
                <HardDrive className="w-4 h-4 text-[var(--studio-success-text)] shrink-0 mt-0.5 sm:mt-0" />
              ) : (
                <Database className="w-4 h-4 text-[var(--studio-warning-text)] shrink-0 mt-0.5 sm:mt-0" />
              )}
              <div className="space-y-0.5">
                <p className="font-semibold text-[var(--studio-ink)]">
                  {storageStatus === 'hostinger-storage'
                    ? 'Hostinger Persistent Photograph Storage Active'
                    : storageStatus === 'checking'
                      ? 'Checking Hostinger Photograph Storage...'
                      : 'Hostinger Photograph Storage Unavailable'}
                </p>
                <p className="text-[11px] text-[var(--studio-ink-muted)]">
                  {storageStatus === 'hostinger-storage'
                    ? `Photographs and thumbnails are saved directly to Hostinger filesystem (${hostingerStorageStatus?.storageLocationHint || '/uploads'}), while Firestore stores metadata only.`
                    : hostingerStorageStatus?.reason ||
                      'Verify MEDIA_STORAGE_DIR on the server points to a writable directory outside public_html and hbuilds.'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {canDeleteMedia && (
                <button
                  type="button"
                  disabled={checkingStorage}
                  onClick={async () => {
                    setCheckingStorage(true);
                    try {
                      const check = await verifyHostingerStorage();
                      if (check.ok && check.writable) {
                        onNotify(
                          'success',
                          check.persistenceWarning
                            ? `Storage folder is writable (${check.storageLocationHint}), with a persistence warning.`
                            : `Hostinger storage folder verified writable (${check.storageLocationHint}).`
                        );
                      } else {
                        await checkCloudStorageStatus();
                        onNotify('error', check.reason || 'Hostinger photograph directory is not writable.');
                      }
                    } catch (err) {
                      onNotify(
                        'error',
                        err instanceof Error ? err.message : 'Unable to verify Hostinger storage folder.'
                      );
                    } finally {
                      setCheckingStorage(false);
                    }
                  }}
                  className="px-3 py-1.5 border border-[var(--studio-border-strong)] bg-[var(--studio-surface)] text-[var(--studio-ink)] hover:border-[var(--studio-ink)] text-[11px] font-medium cursor-pointer disabled:opacity-50"
                >
                  {checkingStorage ? 'Verifying...' : 'Verify Storage Folder'}
                </button>
              )}
            </div>
          </div>

          {hostingerStorageStatus?.persistenceWarning && (
            <div className="p-3 bg-[var(--studio-warning-bg)] border border-[var(--studio-warning-border)] text-[var(--studio-warning-text)] text-xs leading-relaxed">
              <strong>Persistence Notice:</strong> {hostingerStorageStatus.persistenceWarning}
            </div>
          )}

          {legacyBlobCount > 0 && (
            <div className="p-3 bg-[var(--studio-surface-muted)] border border-[var(--studio-border)] text-[var(--studio-ink-secondary)] text-xs leading-relaxed">
              <strong>{legacyBlobCount} legacy Firestore Blob asset(s) detected:</strong> Existing records remain intact and viewable via{' '}
              <code className="font-mono">/api/media/blob/</code>. To move an individual item onto Hostinger disk manually without altering other data, click <strong>Replace File</strong> on that card.
            </div>
          )}
        </div>

        {uploading && (
          <div className="space-y-1">
            <div className="flex justify-between text-[11px] font-mono text-[var(--studio-ink-subtle)]">
              <span>Persisting media asset to storage...</span>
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

        {storageWarning && (
          <div className="p-3.5 bg-[var(--studio-warning-bg)] border border-[var(--studio-warning-border)] text-[var(--studio-warning-text)] text-xs leading-relaxed">
            {storageWarning}
          </div>
        )}

        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pt-2 border-t border-[var(--studio-border)]">
          <div className="flex flex-wrap items-center gap-1">
            {MEDIA_CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                  categoryFilter === cat
                    ? 'bg-[var(--studio-primary-bg)] text-[var(--studio-primary-text)]'
                    : 'bg-[var(--studio-surface-muted)] text-[var(--studio-ink-muted)] hover:text-[var(--studio-ink)]'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter assets..."
            className="px-3 py-1.5 border border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)] text-[var(--studio-ink)] placeholder:text-[var(--studio-ink-subtle)] text-xs min-w-[210px]"
          />
        </div>
        {canDeleteMedia && filtered.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--studio-border)] text-xs">
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  const unusedIds = filtered
                    .filter((a) => (mediaUsageMap[a.id] || []).length === 0)
                    .map((a) => a.id);
                  if (unusedIds.length === 0) {
                    onNotify('success', 'No unused images in the current view.');
                    return;
                  }
                  setSelectedIds(unusedIds);
                }}
                className="text-[var(--studio-bronze)] hover:underline font-medium cursor-pointer"
              >
                Select Unused
              </button>
              <button
                type="button"
                onClick={() =>
                  setSelectedIds(
                    selectedIds.length === filtered.length ? [] : filtered.map((a) => a.id)
                  )
                }
                className="text-[var(--studio-ink-secondary)] hover:text-[var(--studio-ink)] cursor-pointer"
              >
                {selectedIds.length === filtered.length ? 'Clear Selection' : 'Select All Visible'}
              </button>
              {selectedIds.length > 0 && (
                <span className="font-mono text-[var(--studio-ink-subtle)]">
                  {selectedIds.length} selected
                </span>
              )}
            </div>
            {selectedIds.length > 0 && (
              <button
                type="button"
                onClick={() => setConfirmBulkDelete(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#DC2626] hover:bg-[#B91C1C] text-white text-xs font-semibold cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" /> Delete Selected ({selectedIds.length})
              </button>
            )}
          </div>
        )}
      </div>

      {filtered.length === 0 ? (
        <div className="bg-[var(--studio-surface)] border border-[var(--studio-border)] p-10 text-center space-y-3">
          <p className="text-sm font-medium text-[var(--studio-ink)]">
            {mediaAssets.length === 0
              ? 'No media assets in the library yet.'
              : 'No images match the current category or search filter.'}
          </p>
          <p className="text-xs text-[var(--studio-ink-subtle)]">
            Upload new photographs above or clear your filter to view all assets.
          </p>
          {(categoryFilter !== 'All' || search.trim()) && (
            <button
              type="button"
              onClick={() => {
                setCategoryFilter('All');
                setSearch('');
              }}
              className="px-4 py-2 border border-[var(--studio-border-strong)] text-xs font-medium text-[var(--studio-ink)] hover:border-[var(--studio-bronze)] cursor-pointer"
            >
              Show All Media
            </button>
          )}
        </div>
      ) : (
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
        {filtered.map((asset) => {
          const usedIn = mediaUsageMap[asset.id] || [];
          const isYoutube = asset.mediaType === 'video' && isYouTubeUrl(asset.url);
          const isSelected = selectedIds.includes(asset.id);
          const videoPoster =
            asset.thumbnailUrl || (isYoutube ? getYouTubeThumbnailUrl(asset.url) || '' : '');
          return (
            <div
              key={asset.id}
              className={`bg-[var(--studio-surface)] border flex flex-col justify-between ${
                isSelected ? 'border-[#B45309]' : 'border-[var(--studio-border)]'
              }`}
            >
              <div>
                <div className="aspect-[4/3] bg-[#141413] overflow-hidden relative group">
                  {canDeleteMedia && (
                    <label
                      className="absolute top-2 left-2 z-10 flex items-center justify-center w-6 h-6 bg-black/65 border border-white/40 cursor-pointer"
                      aria-label={`Select ${asset.filename}`}
                    >
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={(e) => {
                          setSelectedIds((prev) =>
                            e.target.checked
                              ? [...prev, asset.id]
                              : prev.filter((id) => id !== asset.id)
                          );
                        }}
                        className="accent-[#B45309] cursor-pointer"
                      />
                    </label>
                  )}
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
                        <span className="absolute bottom-2 left-2 px-2 py-0.5 bg-black/75 text-white text-[10px] font-mono uppercase tracking-wider flex items-center gap-1">
                          {isYoutube ? (
                            <Play className="w-3 h-3 text-[#F59E0B]" />
                          ) : (
                            <Film className="w-3 h-3 text-[#F59E0B]" />
                          )}{' '}
                          {isYoutube ? 'YouTube' : 'Video'}
                        </span>
                      </>
                    ) : (
                      <div className="w-full h-full flex flex-col items-center justify-center gap-2 bg-[#141413] text-[#D6D3D1] p-4 text-center">
                        <Film className="w-8 h-8 text-[#F59E0B]" />
                        <span className="text-[11px] font-mono uppercase tracking-wider text-white/80">
                          {isYoutube ? 'YouTube Video' : 'Video Asset'}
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
                  <button
                    type="button"
                    onClick={() => setPreviewAsset(asset)}
                    aria-label={`Preview ${asset.filename}`}
                    className="absolute top-2 right-2 w-8 h-8 bg-black/65 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
                  >
                    <Eye className="w-4 h-4" />
                  </button>
                </div>

                <div className="p-4 space-y-2">
                  <p className="text-sm font-medium text-[var(--studio-ink)] truncate" title={asset.filename}>
                    {asset.filename}
                  </p>
                  <p className="text-[11px] font-mono text-[var(--studio-ink-subtle)] tabular-nums">
                    {asset.category} · {isYoutube ? 'YOUTUBE' : asset.mediaType.toUpperCase()} ·{' '}
                    {isYoutube
                      ? 'YouTube Link'
                      : `${formatBytes(asset.sizeBytes)}${
                          asset.storageProvider === 'hostinger-storage'
                            ? ' · Hostinger'
                            : asset.storageProvider === 'cloudflare-r2'
                              ? ' · R2'
                              : asset.storageProvider === 'firestore-blob'
                                ? ' · Blob'
                                : ''
                        }`}
                    {asset.framing &&
                    (asset.framing.orientation !== 'auto' || asset.framing.fitMode !== 'cover')
                      ? ` · ${asset.framing.orientation} · ${asset.framing.fitMode}`
                      : ''}
                  </p>
                  <p className="text-xs text-[var(--studio-ink-muted)] line-clamp-2">
                    Alt: {asset.altText || 'No alt text set'}
                  </p>

                  <div className="pt-1 border-t border-[var(--studio-border)]">
                    <p className="text-[11px] font-medium text-[var(--studio-ink-secondary)]">
                      Used in:{' '}
                      <span className={usedIn.length > 0 ? 'text-[var(--studio-bronze)]' : 'text-[var(--studio-ink-subtle)]'}>
                        {usedIn.length > 0 ? usedIn.join(', ') : 'Unused'}
                      </span>
                    </p>
                  </div>
                </div>
              </div>

              <div className="px-4 py-3 border-t border-[var(--studio-border)] bg-[var(--studio-surface-muted)] flex items-center justify-between gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setEditingAsset(asset);
                    setEditTitle(asset.filename || '');
                    setEditAlt(asset.altText || '');
                    setEditCat(asset.category || 'General');
                    setEditFraming(normalizeMediaFraming(asset.framing));
                  }}
                  className="font-medium text-[var(--studio-ink)] hover:text-[var(--studio-bronze)] cursor-pointer"
                >
                  Edit Info &amp; Fit
                </button>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    title="Copy Asset URL"
                    onClick={() => {
                      void navigator.clipboard.writeText(asset.url);
                      onNotify('success', 'Asset URL copied to clipboard.');
                    }}
                    className="p-1.5 text-[var(--studio-ink-muted)] hover:text-[var(--studio-ink)] cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    title="Replace File (updates all references)"
                    onClick={() => {
                      setReplaceTarget(asset);
                      replaceInputRef.current?.click();
                    }}
                    className="p-1.5 text-[var(--studio-ink-muted)] hover:text-[var(--studio-bronze)] cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                  </button>
                  {canDeleteMedia && (
                    <button
                      type="button"
                      title="Delete Asset"
                      onClick={() => {
                        setDetachOnDelete(true);
                        setConfirmDelete(asset);
                      }}
                      className="p-1.5 text-[var(--studio-ink-muted)] hover:text-[#DC2626] dark:hover:text-[#F87171] cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
      )}

      {/* Preview Modal */}
      {previewAsset && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-4"
        >
          <div className="bg-[var(--studio-surface)] border border-[var(--studio-border)] max-w-3xl w-full p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold text-[var(--studio-ink)]">{previewAsset.filename}</span>
              <button
                type="button"
                onClick={() => setPreviewAsset(null)}
                className="p-1 text-[var(--studio-ink-muted)] hover:text-[var(--studio-ink)] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="max-h-[70vh] overflow-hidden bg-[#141413] flex items-center justify-center min-h-[220px]">
              {!verifiedPreviewUrl || previewError ? (
                <div className="p-8 text-center space-y-3 text-[#D6D3D1]">
                  <p className="text-sm">
                    {previewError
                      ? 'Media file is missing or unavailable. Use Replace File to upload a fresh copy.'
                      : 'Checking media file...'}
                  </p>
                  {previewError && (
                    <button
                      type="button"
                      onClick={retryPreview}
                      className="px-3.5 py-1.5 bg-[#B45309] text-white text-xs font-semibold cursor-pointer"
                    >
                      Retry Loading
                    </button>
                  )}
                </div>
              ) : previewAsset.mediaType === 'video' ? (
                isYouTubeUrl(previewAsset.url) ? (
                  <div className="w-full max-w-2xl aspect-video">
                    <iframe
                      key={previewAsset.id}
                      src={getYouTubeEmbedUrl(previewAsset.url) || undefined}
                      title={previewAsset.filename}
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                      referrerPolicy="strict-origin-when-cross-origin"
                      allowFullScreen
                      className="w-full h-full border-0"
                    />
                  </div>
                ) : (
                  <video
                    key={verifiedPreviewUrl}
                    src={verifiedPreviewUrl}
                    poster={previewAsset.thumbnailUrl || undefined}
                    controls
                    onLoadedMetadata={markPreviewLoaded}
                    onError={markPreviewFailed}
                    className="max-h-[68vh] max-w-full"
                  />
                )
              ) : (
                <img
                  src={verifiedPreviewUrl}
                  alt={previewAsset.altText}
                  referrerPolicy="no-referrer"
                  onLoad={markPreviewLoaded}
                  onError={markPreviewFailed}
                  className="max-h-[68vh] max-w-full object-contain"
                />
              )}
            </div>
          </div>
        </div>
      )}

      {/* Metadata & Framing Editor Modal */}
      {editingAsset && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
        >
          <div className="bg-[var(--studio-surface)] border border-[var(--studio-border)] max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-4">
            <h3 className="text-base font-semibold text-[var(--studio-ink)]">Edit Media Info &amp; Framing</h3>
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-[var(--studio-ink-secondary)] mb-1">
                  Display Title / Filename
                </label>
                <input
                  type="text"
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  maxLength={140}
                  className="w-full px-3 py-2 border border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)] text-[var(--studio-ink)] text-sm"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[var(--studio-ink-secondary)] mb-1">Category</label>
                  <select
                    value={editCat}
                    onChange={(e) => setEditCat(e.target.value)}
                    className="w-full px-3 py-2 border border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)] text-[var(--studio-ink)] text-sm"
                  >
                    {MEDIA_CATEGORIES.filter((c) => c !== 'All').map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--studio-ink-secondary)] mb-1">
                    Descriptive Alt Text (SEO &amp; Accessibility)
                  </label>
                  <input
                    type="text"
                    value={editAlt}
                    onChange={(e) => setEditAlt(e.target.value)}
                    maxLength={240}
                    className="w-full px-3 py-2 border border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)] text-[var(--studio-ink)] text-sm"
                  />
                </div>
              </div>
            </div>

            <MediaFramingControls
              imageUrl={editingAsset.url}
              alt={editAlt || editingAsset.filename}
              mediaType={editingAsset.mediaType}
              value={editFraming}
              onChange={setEditFraming}
              allowOrientation
              title="Default Orientation & Fit"
            />

            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setEditingAsset(null)}
                className="px-4 py-2 border border-[var(--studio-border-strong)] text-xs font-medium text-[var(--studio-ink)] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleSaveMeta()}
                className="px-4 py-2 bg-[var(--studio-primary-bg)] hover:bg-[#B45309] text-[var(--studio-primary-text)] hover:text-white text-xs font-semibold cursor-pointer"
              >
                Save Changes
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Dialog */}
      {confirmDelete && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
        >
          <div className="bg-[var(--studio-surface)] border border-[var(--studio-border)] max-w-md w-full p-6 space-y-4">
            <h3 className="text-base font-semibold text-[var(--studio-ink)]">Confirm Media Deletion</h3>
            <p className="text-sm text-[var(--studio-ink-muted)]">
              Delete <strong className="text-[var(--studio-ink)]">{confirmDelete.filename}</strong> permanently?
            </p>
            {(mediaUsageMap[confirmDelete.id] || []).length > 0 && (
              <div className="space-y-3">
                <div className="p-3 bg-[var(--studio-warning-bg)] border border-[var(--studio-warning-border)] text-xs text-[var(--studio-warning-text)]">
                  This asset is currently used in:{' '}
                  <strong>{(mediaUsageMap[confirmDelete.id] || []).join(', ')}</strong>.
                </div>
                <label className="flex items-start gap-2 text-xs text-[var(--studio-ink-secondary)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={detachOnDelete}
                    onChange={(e) => setDetachOnDelete(e.target.checked)}
                    className="mt-0.5 accent-[#B45309]"
                  />
                  <span>
                    Automatically clear this image from optional sections (Logo, Favicon, About, OG Image, Services, Offers, Products, Team, Testimonials) and hide any referencing Hero Slide or Gallery tile until replaced.
                  </span>
                </label>
              </div>
            )}
            <div className="flex justify-end gap-3">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setConfirmDelete(null)}
                className="px-4 py-2 border border-[var(--studio-border-strong)] text-xs font-medium text-[var(--studio-ink)] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void handleConfirmDelete()}
                className="px-4 py-2 bg-[#DC2626] hover:bg-[#B91C1C] disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
              >
                {deleting ? 'Deleting...' : 'Delete Permanently'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bulk Delete Confirmation Dialog */}
      {confirmBulkDelete && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
        >
          <div className="bg-[var(--studio-surface)] border border-[var(--studio-border)] max-w-md w-full p-6 space-y-4">
            <h3 className="text-base font-semibold text-[var(--studio-ink)]">Delete Selected Media</h3>
            <p className="text-sm text-[var(--studio-ink-muted)]">
              Permanently delete <strong className="text-[var(--studio-ink)]">{selectedIds.length}</strong> selected asset(s)?
            </p>
            {selectedIds.some((id) => (mediaUsageMap[id] || []).length > 0) && (
              <div className="p-3 bg-[var(--studio-warning-bg)] border border-[var(--studio-warning-border)] text-xs text-[var(--studio-warning-text)]">
                Some selected assets are currently used on the website. Their references will be cleared from optional slots, and referencing Hero Slides or Gallery items will be hidden until replaced.
              </div>
            )}
            <div className="flex justify-end gap-3">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setConfirmBulkDelete(false)}
                className="px-4 py-2 border border-[var(--studio-border-strong)] text-xs font-medium text-[var(--studio-ink)] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void handleConfirmBulkDelete()}
                className="px-4 py-2 bg-[#DC2626] hover:bg-[#B91C1C] disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
              >
                {deleting ? 'Deleting...' : `Delete ${selectedIds.length} Asset(s)`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
