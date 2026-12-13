import React, { useRef, useState } from 'react';
import { Maximize2, Minimize2, RotateCcw, Sparkles } from 'lucide-react';
import { useVerifiedMediaUrl } from '../../hooks/useVerifiedMediaUrl';
import {
  DEFAULT_MEDIA_FRAMING,
  detectOrientationFromDimensions,
  getAspectClassForOrientation,
  getMediaObjectStyle,
  normalizeMediaFraming,
} from '../../lib/mediaFraming';
import { getYouTubeThumbnailUrl, isYouTubeUrl } from '../../lib/youtube';
import type { MediaFraming, MediaOrientation } from '../../types/cms';

interface MediaFramingControlsProps {
  imageUrl?: string;
  alt?: string;
  mediaType?: 'image' | 'video';
  value?: Partial<MediaFraming> | null;
  onChange: (next: MediaFraming) => void;
  variant?: 'circle' | 'frame';
  allowOrientation?: boolean;
  defaultAspectClass?: string;
  title?: string;
}

const POSITION_PRESETS: Array<{ label: string; x: number; y: number }> = [
  { label: 'Center', x: 50, y: 50 },
  { label: 'Top', x: 50, y: 15 },
  { label: 'Bottom', x: 50, y: 85 },
  { label: 'Left', x: 15, y: 50 },
  { label: 'Right', x: 85, y: 50 },
];

const ORIENTATION_OPTIONS: Array<{ value: MediaOrientation; label: string }> = [
  { value: 'auto', label: 'Auto' },
  { value: 'landscape', label: 'Landscape' },
  { value: 'portrait', label: 'Portrait' },
  { value: 'square', label: 'Square' },
];

export function MediaFramingControls({
  imageUrl,
  alt = 'Media framing preview',
  mediaType = 'image',
  value,
  onChange,
  variant = 'frame',
  allowOrientation = true,
  defaultAspectClass = 'aspect-[4/3]',
  title = 'Photo Fit & Orientation',
}: MediaFramingControlsProps) {
  const framing = normalizeMediaFraming(value);
  const youtubeThumb =
    mediaType === 'video' && isYouTubeUrl(imageUrl) ? getYouTubeThumbnailUrl(imageUrl) : null;
  const effectivePreviewUrl = youtubeThumb || imageUrl;
  const effectivePreviewType: 'image' | 'video' = youtubeThumb ? 'image' : mediaType;
  const { resolvedUrl, hasError, markLoaded, markFailed, retry } = useVerifiedMediaUrl(
    effectivePreviewUrl,
    effectivePreviewType
  );
  const [naturalDims, setNaturalDims] = useState<{ w: number; h: number } | null>(null);
  const [dragging, setDragging] = useState(false);
  const previewBoxRef = useRef<HTMLDivElement>(null);

  const updateFraming = (patch: Partial<MediaFraming>) => {
    onChange(normalizeMediaFraming({ ...framing, ...patch }));
  };

  const applyPointerPosition = (clientX: number, clientY: number) => {
    const el = previewBoxRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const x = Math.min(100, Math.max(0, Math.round(((clientX - rect.left) / rect.width) * 100)));
    const y = Math.min(100, Math.max(0, Math.round(((clientY - rect.top) / rect.height) * 100)));
    updateFraming({ focusX: x, focusY: y });
  };

  const detectedOrientation = naturalDims
    ? detectOrientationFromDimensions(naturalDims.w, naturalDims.h)
    : null;

  const previewAspectClass =
    variant === 'circle'
      ? 'w-24 h-24 rounded-full'
      : getAspectClassForOrientation(framing.orientation, defaultAspectClass);

  return (
    <div className="border border-[var(--studio-border)] bg-[var(--studio-surface-muted)] p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-xs font-semibold text-[var(--studio-ink)]">{title}</p>
          <p className="text-[11px] text-[var(--studio-ink-subtle)]">
            {variant === 'circle'
              ? 'Adjust how your logo fills or fits inside the circular badge.'
              : 'Choose Portrait or Landscape orientation, fit mode, zoom, and focal point.'}
          </p>
        </div>

        <button
          type="button"
          onClick={() => onChange({ ...DEFAULT_MEDIA_FRAMING })}
          className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--studio-ink-muted)] hover:text-[var(--studio-ink)] cursor-pointer"
        >
          <RotateCcw className="w-3 h-3" /> Reset
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-start">
        {/* Interactive Live Preview */}
        <div className="sm:col-span-5 space-y-2">
          <div className="flex items-center justify-center bg-[var(--studio-surface-warm)] border border-[var(--studio-border)] p-3">
            <div
              ref={previewBoxRef}
              onPointerDown={(e) => {
                setDragging(true);
                e.currentTarget.setPointerCapture(e.pointerId);
                applyPointerPosition(e.clientX, e.clientY);
              }}
              onPointerMove={(e) => {
                if (dragging) applyPointerPosition(e.clientX, e.clientY);
              }}
              onPointerUp={(e) => {
                if (dragging) {
                  setDragging(false);
                  e.currentTarget.releasePointerCapture(e.pointerId);
                }
              }}
              title="Click or drag to set focal point"
              className={`relative overflow-hidden select-none cursor-crosshair border ${
                variant === 'circle'
                  ? `${previewAspectClass} bg-[var(--studio-surface)] border-[var(--studio-border-strong)] shadow-sm`
                  : `${previewAspectClass} w-full max-w-[220px] bg-[#141413] border-[var(--studio-border-strong)]`
              }`}
            >
              {resolvedUrl && !hasError ? (
                effectivePreviewType === 'video' ? (
                  <video
                    src={resolvedUrl}
                    muted
                    playsInline
                    preload="metadata"
                    onLoadedMetadata={(e) => {
                      markLoaded();
                      setNaturalDims({
                        w: e.currentTarget.videoWidth,
                        h: e.currentTarget.videoHeight,
                      });
                    }}
                    onError={markFailed}
                    style={getMediaObjectStyle(framing)}
                    className={`w-full h-full pointer-events-none ${
                      framing.fitMode === 'contain' ? 'object-contain' : 'object-cover'
                    }`}
                  />
                ) : (
                  <img
                    src={resolvedUrl}
                    alt={alt}
                    referrerPolicy="no-referrer"
                    draggable={false}
                    onLoad={(e) => {
                      markLoaded();
                      setNaturalDims({
                        w: e.currentTarget.naturalWidth,
                        h: e.currentTarget.naturalHeight,
                      });
                    }}
                    onError={markFailed}
                    style={getMediaObjectStyle(framing)}
                    className={`w-full h-full pointer-events-none ${
                      framing.fitMode === 'contain' ? 'object-contain' : 'object-cover'
                    }`}
                  />
                )
              ) : imageUrl && hasError ? (
                <div className="w-full h-full flex flex-col items-center justify-center gap-1 text-[11px] text-[var(--studio-error-text)] bg-[var(--studio-error-bg)] px-2 text-center">
                  <span>File missing — re-upload</span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      retry();
                    }}
                    className="font-semibold underline cursor-pointer"
                  >
                    Retry
                  </button>
                </div>
              ) : imageUrl ? (
                <div className="w-full h-full flex items-center justify-center text-[11px] text-[var(--studio-ink-subtle)] px-2 text-center">
                  Checking media...
                </div>
              ) : (
                <div className="w-full h-full flex items-center justify-center text-[11px] text-[var(--studio-ink-subtle)] px-2 text-center">
                  No media selected
                </div>
              )}

              {/* Subtle Focal Point Indicator */}
              {resolvedUrl && !hasError && (
                <span
                  aria-hidden="true"
                  style={{ left: `${framing.focusX}%`, top: `${framing.focusY}%` }}
                  className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 w-3 h-3 rounded-full border border-white bg-[#B45309]/85 shadow"
                />
              )}
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--studio-ink-subtle)] font-mono tabular-nums">
            <span>Click/drag image to center</span>
            {naturalDims && naturalDims.w > 0 && (
              <span>
                {naturalDims.w}×{naturalDims.h}
              </span>
            )}
          </div>
        </div>

        {/* Framing Controls */}
        <div className="sm:col-span-7 space-y-3">
          {/* Fit Mode */}
          <div className="space-y-1.5">
            <label className="block text-[11px] font-medium text-[var(--studio-ink-secondary)]">Image Fit</label>
            <div className="grid grid-cols-2 gap-1.5 bg-[var(--studio-surface)] p-1 border border-[var(--studio-border-strong)]">
              <button
                type="button"
                onClick={() => updateFraming({ fitMode: 'cover' })}
                className={`inline-flex items-center justify-center gap-1.5 py-1.5 px-2 text-xs font-medium cursor-pointer transition-colors ${
                  framing.fitMode === 'cover'
                    ? 'bg-[var(--studio-primary-bg)] text-[var(--studio-primary-text)]'
                    : 'text-[var(--studio-ink-muted)] hover:text-[var(--studio-ink)]'
                }`}
              >
                <Maximize2 className="w-3.5 h-3.5" />
                <span>Fill {variant === 'circle' ? 'Circle' : 'Frame'}</span>
              </button>
              <button
                type="button"
                onClick={() => updateFraming({ fitMode: 'contain' })}
                className={`inline-flex items-center justify-center gap-1.5 py-1.5 px-2 text-xs font-medium cursor-pointer transition-colors ${
                  framing.fitMode === 'contain'
                    ? 'bg-[var(--studio-primary-bg)] text-[var(--studio-primary-text)]'
                    : 'text-[var(--studio-ink-muted)] hover:text-[var(--studio-ink)]'
                }`}
              >
                <Minimize2 className="w-3.5 h-3.5" />
                <span>Fit Whole Photo</span>
              </button>
            </div>
          </div>

          {/* Orientation */}
          {allowOrientation && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label className="block text-[11px] font-medium text-[var(--studio-ink-secondary)]">Orientation</label>
                {detectedOrientation && detectedOrientation !== 'auto' && (
                  <button
                    type="button"
                    onClick={() => updateFraming({ orientation: detectedOrientation })}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--studio-bronze)] hover:text-[var(--studio-bronze-hover)] cursor-pointer"
                  >
                    <Sparkles className="w-3 h-3" />
                    <span>Match ({detectedOrientation})</span>
                  </button>
                )}
              </div>
              <div className="grid grid-cols-4 gap-1 bg-[var(--studio-surface)] p-1 border border-[var(--studio-border-strong)]">
                {ORIENTATION_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => updateFraming({ orientation: opt.value })}
                    className={`py-1.5 px-1.5 text-[11px] font-medium cursor-pointer transition-colors ${
                      framing.orientation === opt.value
                        ? 'bg-[#B45309] text-white'
                        : 'text-[var(--studio-ink-muted)] hover:text-[var(--studio-ink)]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Quick Alignment */}
          <div className="space-y-1.5">
            <label className="block text-[11px] font-medium text-[var(--studio-ink-secondary)]">Focal Alignment</label>
            <div className="flex flex-wrap gap-1">
              {POSITION_PRESETS.map((preset) => {
                const active =
                  Math.abs(framing.focusX - preset.x) <= 4 &&
                  Math.abs(framing.focusY - preset.y) <= 4;
                return (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => updateFraming({ focusX: preset.x, focusY: preset.y })}
                    className={`px-2.5 py-1 text-[11px] border cursor-pointer transition-colors ${
                      active
                        ? 'bg-[var(--studio-primary-bg)] text-[var(--studio-primary-text)] border-[var(--studio-primary-bg)]'
                        : 'bg-[var(--studio-surface)] text-[var(--studio-ink-muted)] border-[var(--studio-border-strong)] hover:border-[var(--studio-ink)]'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Zoom & Fine X/Y Sliders */}
          <div className="space-y-2 pt-1">
            <div>
              <div className="flex justify-between text-[11px] font-mono text-[var(--studio-ink-muted)] tabular-nums">
                <span>Zoom</span>
                <span>{Math.round(framing.zoom * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.65}
                max={2.2}
                step={0.05}
                value={framing.zoom}
                onChange={(e) => updateFraming({ zoom: Number(e.target.value) })}
                className="w-full accent-[#B45309] cursor-pointer"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <div className="flex justify-between text-[11px] font-mono text-[var(--studio-ink-muted)] tabular-nums">
                  <span>Left / Right</span>
                  <span>{framing.focusX}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={1}
                  value={framing.focusX}
                  onChange={(e) => updateFraming({ focusX: Number(e.target.value) })}
                  className="w-full accent-[#B45309] cursor-pointer"
                />
              </div>
              <div>
                <div className="flex justify-between text-[11px] font-mono text-[var(--studio-ink-muted)] tabular-nums">
                  <span>Top / Bottom</span>
                  <span>{framing.focusY}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={1}
                  value={framing.focusY}
                  onChange={(e) => updateFraming({ focusY: Number(e.target.value) })}
                  className="w-full accent-[#B45309] cursor-pointer"
                />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
