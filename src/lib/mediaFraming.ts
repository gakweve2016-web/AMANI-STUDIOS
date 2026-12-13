import type React from 'react';
import type { MediaFraming, MediaOrientation } from '../types/cms';

export const DEFAULT_MEDIA_FRAMING: MediaFraming = {
  fitMode: 'cover',
  orientation: 'auto',
  focusX: 50,
  focusY: 50,
  zoom: 1,
};

function clamp(value: number, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || Number.isNaN(value) || !Number.isFinite(value)) {
    return fallback;
  }
  return Math.min(max, Math.max(min, Math.round(value * 100) / 100));
}

export function normalizeMediaFraming(
  framing?: Partial<MediaFraming> | null,
  fallbackOrientation: MediaOrientation = 'auto'
): MediaFraming {
  const fitMode = framing?.fitMode === 'contain' ? 'contain' : 'cover';
  const orientation: MediaOrientation =
    framing?.orientation === 'landscape' ||
    framing?.orientation === 'portrait' ||
    framing?.orientation === 'square' ||
    framing?.orientation === 'auto'
      ? framing.orientation
      : fallbackOrientation;

  return {
    fitMode,
    orientation,
    focusX: clamp(framing?.focusX ?? 50, 0, 100, 50),
    focusY: clamp(framing?.focusY ?? 50, 0, 100, 50),
    zoom: clamp(framing?.zoom ?? 1, 0.5, 2.5, 1),
  };
}

export function getAspectClassForOrientation(
  orientation: MediaOrientation | undefined,
  defaultAspectClass: string
): string {
  switch (orientation) {
    case 'landscape':
      return 'aspect-[16/10]';
    case 'portrait':
      return 'aspect-[3/4]';
    case 'square':
      return 'aspect-square';
    default:
      return defaultAspectClass;
  }
}

export function getMediaObjectStyle(
  framing?: Partial<MediaFraming> | null
): React.CSSProperties {
  const f = normalizeMediaFraming(framing);
  const style: React.CSSProperties = {
    objectPosition: `${f.focusX}% ${f.focusY}%`,
  };
  if (f.zoom !== 1) {
    style.transform = `scale(${f.zoom})`;
    style.transformOrigin = `${f.focusX}% ${f.focusY}%`;
  }
  return style;
}

export function detectOrientationFromDimensions(
  width: number,
  height: number
): MediaOrientation {
  if (!width || !height) return 'auto';
  const ratio = width / height;
  if (ratio > 1.12) return 'landscape';
  if (ratio < 0.88) return 'portrait';
  return 'square';
}
