import {
  ALLOWED_IMAGE_MIME_TYPES,
  ALLOWED_VIDEO_MIME_TYPES,
  MAX_IMAGE_BYTES,
  MAX_VIDEO_BYTES,
} from './validation';

export interface ProcessedMediaResult {
  file: File;
  mimeType: string;
  mediaType: 'image' | 'video';
  width?: number;
  height?: number;
  durationSec?: number;
  thumbnailFile?: File;
}

export interface ProcessMediaOptions {
  optimizeBrandingLogo?: boolean;
}

const MAX_THUMBNAIL_EDGE = 640;
const MAX_BRANDING_LOGO_EDGE = 512;

function readHeaderBytes(file: File, length = 32): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const slice = file.slice(0, length);
    const reader = new FileReader();
    reader.onload = () => {
      resolve(new Uint8Array(reader.result as ArrayBuffer));
    };
    reader.onerror = () => reject(new Error('Could not read file header bytes.'));
    reader.readAsArrayBuffer(slice);
  });
}

function bytesStartWith(bytes: Uint8Array, prefix: number[], offset = 0): boolean {
  if (bytes.length < offset + prefix.length) return false;
  for (let i = 0; i < prefix.length; i += 1) {
    if (bytes[offset + i] !== prefix[i]) return false;
  }
  return true;
}

function asciiSlice(bytes: Uint8Array, start: number, end: number): string {
  let out = '';
  for (let i = start; i < Math.min(end, bytes.length); i += 1) {
    out += String.fromCharCode(bytes[i]);
  }
  return out;
}

export async function validateMediaMagicBytes(
  file: File
): Promise<{ valid: boolean; detectedType: 'image' | 'video' | null; reason?: string }> {
  const mime = (file.type || '').toLowerCase();
  if (mime === 'image/svg+xml' || /\.svgz?$/i.test(file.name)) {
    return {
      valid: false,
      detectedType: null,
      reason: 'SVG uploads are blocked for security. Please upload PNG, WebP, JPG, AVIF, ICO, MP4, or WebM.',
    };
  }

  const bytes = await readHeaderBytes(file, 64);
  if (bytes.length < 4) {
    return { valid: false, detectedType: null, reason: 'File is empty or truncated.' };
  }

  const headText = asciiSlice(bytes, 0, Math.min(bytes.length, 64)).trimStart().toLowerCase();
  if (
    headText.startsWith('<svg') ||
    headText.startsWith('<?xml') ||
    headText.startsWith('<!doctype') ||
    headText.startsWith('<html') ||
    headText.startsWith('<script')
  ) {
    return {
      valid: false,
      detectedType: null,
      reason: 'XML, HTML, and SVG documents cannot be uploaded as media assets.',
    };
  }

  const isJpeg = bytesStartWith(bytes, [0xff, 0xd8, 0xff]);
  const isPng = bytesStartWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const isGif =
    bytesStartWith(bytes, [0x47, 0x49, 0x46, 0x38, 0x37, 0x61]) ||
    bytesStartWith(bytes, [0x47, 0x49, 0x46, 0x38, 0x39, 0x61]);
  const isWebp =
    asciiSlice(bytes, 0, 4) === 'RIFF' && asciiSlice(bytes, 8, 12) === 'WEBP';
  const isIco =
    bytesStartWith(bytes, [0x00, 0x00, 0x01, 0x00]) ||
    bytesStartWith(bytes, [0x00, 0x00, 0x02, 0x00]);
  const isWebm = bytesStartWith(bytes, [0x1a, 0x45, 0xdf, 0xa3]);
  const isIsoBmff = asciiSlice(bytes, 4, 8) === 'ftyp';
  const isAvifBrand =
    isIsoBmff &&
    ['avif', 'avis', 'mif1'].includes(asciiSlice(bytes, 8, 12).toLowerCase());

  if (ALLOWED_IMAGE_MIME_TYPES.includes(mime)) {
    const matchesImage =
      isJpeg || isPng || isGif || isWebp || isIco || isAvifBrand || isIsoBmff;
    if (!matchesImage) {
      return {
        valid: false,
        detectedType: null,
        reason: 'The file content does not match a supported image format.',
      };
    }
    return { valid: true, detectedType: 'image' };
  }

  if (ALLOWED_VIDEO_MIME_TYPES.includes(mime)) {
    const matchesVideo = isWebm || isIsoBmff;
    if (!matchesVideo) {
      return {
        valid: false,
        detectedType: null,
        reason: 'The file content does not match a supported MP4, QuickTime, or WebM video.',
      };
    }
    return { valid: true, detectedType: 'video' };
  }

  return {
    valid: false,
    detectedType: null,
    reason: 'Unsupported file format. Upload JPG, PNG, WebP, AVIF, GIF, ICO, MP4, or WebM.',
  };
}

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    try {
      canvas.toBlob((blob) => resolve(blob), type, quality);
    } catch {
      resolve(null);
    }
  });
}

async function createThumbnailFromSource(
  source: CanvasImageSource,
  srcWidth: number,
  srcHeight: number,
  baseFilename: string
): Promise<File | undefined> {
  if (!srcWidth || !srcHeight || typeof document === 'undefined') return undefined;
  const scale = Math.min(1, MAX_THUMBNAIL_EDGE / Math.max(srcWidth, srcHeight));
  const targetWidth = Math.max(1, Math.round(srcWidth * scale));
  const targetHeight = Math.max(1, Math.round(srcHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) return undefined;

  ctx.drawImage(source, 0, 0, targetWidth, targetHeight);

  let blob = await canvasToBlob(canvas, 'image/webp', 0.82);
  let ext = 'webp';
  let mime = 'image/webp';
  if (!blob || blob.size === 0) {
    blob = await canvasToBlob(canvas, 'image/jpeg', 0.82);
    ext = 'jpg';
    mime = 'image/jpeg';
  }
  if (!blob || blob.size === 0) return undefined;

  const cleanBase = baseFilename.replace(/\.[^.]+$/, '') || 'media';
  return new File([blob], `${cleanBase}-thumb.${ext}`, { type: mime });
}

async function maybeOptimizeBrandingLogo(
  img: HTMLImageElement,
  originalFile: File
): Promise<{ file: File; width: number; height: number } | null> {
  const srcWidth = img.naturalWidth;
  const srcHeight = img.naturalHeight;
  if (!srcWidth || !srcHeight || typeof document === 'undefined') return null;

  const optimizableTypes = new Set(['image/png', 'image/jpeg', 'image/webp']);
  if (!optimizableTypes.has(originalFile.type.toLowerCase())) return null;

  const maxDim = Math.max(srcWidth, srcHeight);
  // Only re-encode logos that are large in pixel dimensions or file size
  if (maxDim <= MAX_BRANDING_LOGO_EDGE && originalFile.size <= 140 * 1024) {
    return null;
  }

  const scale = Math.min(1, MAX_BRANDING_LOGO_EDGE / maxDim);
  const targetWidth = Math.max(1, Math.round(srcWidth * scale));
  const targetHeight = Math.max(1, Math.round(srcHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

  const webpBlob = await canvasToBlob(canvas, 'image/webp', 0.9);
  if (!webpBlob || webpBlob.size === 0) return null;
  if (webpBlob.size >= originalFile.size && maxDim <= MAX_BRANDING_LOGO_EDGE) {
    return null;
  }

  const cleanBase = originalFile.name.replace(/\.[^.]+$/, '') || 'logo';
  return {
    file: new File([webpBlob], `${cleanBase}.webp`, { type: 'image/webp' }),
    width: targetWidth,
    height: targetHeight,
  };
}

async function extractImageMetadataAndThumb(
  file: File,
  options?: ProcessMediaOptions
): Promise<{ file?: File; width?: number; height?: number; thumbnailFile?: File }> {
  if (typeof window === 'undefined' || typeof Image === 'undefined') return {};
  // Do not rasterize tiny icons or animated GIFs into thumbnails needlessly if ICO
  if (file.type === 'image/x-icon' || file.type === 'image/vnd.microsoft.icon') {
    return {};
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      const timer = window.setTimeout(() => reject(new Error('Image decode timed out')), 5000);
      el.onload = () => {
        window.clearTimeout(timer);
        resolve(el);
      };
      el.onerror = () => {
        window.clearTimeout(timer);
        reject(new Error('Failed to decode image'));
      };
      el.src = objectUrl;
    });

    let finalFile = file;
    let width = img.naturalWidth || undefined;
    let height = img.naturalHeight || undefined;

    if (options?.optimizeBrandingLogo && width && height) {
      const optimized = await maybeOptimizeBrandingLogo(img, file);
      if (optimized) {
        finalFile = optimized.file;
        width = optimized.width;
        height = optimized.height;
      }
    }

    const thumbnailFile =
      width && height
        ? await createThumbnailFromSource(img, width, height, finalFile.name)
        : undefined;

    return { file: finalFile, width, height, thumbnailFile };
  } catch {
    return {};
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

async function extractVideoMetadataAndPoster(
  file: File
): Promise<{ width?: number; height?: number; durationSec?: number; thumbnailFile?: File }> {
  if (typeof window === 'undefined' || typeof document === 'undefined') return {};

  const objectUrl = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.preload = 'metadata';
  video.muted = true;
  video.playsInline = true;

  try {
    await new Promise<void>((resolve, reject) => {
      const timer = window.setTimeout(() => reject(new Error('Video metadata timeout')), 6000);
      video.onloadedmetadata = () => {
        window.clearTimeout(timer);
        resolve();
      };
      video.onerror = () => {
        window.clearTimeout(timer);
        reject(new Error('Video metadata unavailable'));
      };
      video.src = objectUrl;
    });

    const width = video.videoWidth || undefined;
    const height = video.videoHeight || undefined;
    const durationSec =
      Number.isFinite(video.duration) && video.duration > 0
        ? Math.round(video.duration * 10) / 10
        : undefined;

    let thumbnailFile: File | undefined;
    if (width && height) {
      try {
        await new Promise<void>((resolve, reject) => {
          const timer = window.setTimeout(() => reject(new Error('Video seek timeout')), 5000);
          video.onseeked = () => {
            window.clearTimeout(timer);
            resolve();
          };
          video.onerror = () => {
            window.clearTimeout(timer);
            reject(new Error('Video seek failed'));
          };
          const targetSec =
            Number.isFinite(video.duration) && video.duration > 1.5
              ? Math.min(1, video.duration * 0.15)
              : 0.1;
          video.currentTime = targetSec;
        });
        thumbnailFile = await createThumbnailFromSource(video, width, height, file.name);
      } catch {
        // Headless browsers or unsupported video codecs should still allow video upload
        thumbnailFile = undefined;
      }
    }

    return { width, height, durationSec, thumbnailFile };
  } catch {
    return {};
  } finally {
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(objectUrl);
  }
}

export async function processMediaFile(
  file: File,
  options?: ProcessMediaOptions
): Promise<ProcessedMediaResult> {
  const magicCheck = await validateMediaMagicBytes(file);
  if (!magicCheck.valid || !magicCheck.detectedType) {
    throw new Error(magicCheck.reason || 'Unsupported or unsafe media file.');
  }

  const mediaType = magicCheck.detectedType;
  if (mediaType === 'image' && file.size > MAX_IMAGE_BYTES) {
    throw new Error('Image exceeds the 15 MB limit.');
  }
  if (mediaType === 'video' && file.size > MAX_VIDEO_BYTES) {
    throw new Error('Video exceeds the 100 MB limit.');
  }

  if (mediaType === 'image') {
    const meta = await extractImageMetadataAndThumb(file, options);
    const outFile = meta.file || file;
    return {
      file: outFile,
      mimeType: outFile.type || file.type,
      mediaType,
      width: meta.width,
      height: meta.height,
      thumbnailFile: meta.thumbnailFile,
    };
  }

  const videoMeta = await extractVideoMetadataAndPoster(file);
  return {
    file,
    mimeType: file.type,
    mediaType,
    width: videoMeta.width,
    height: videoMeta.height,
    durationSec: videoMeta.durationSec,
    thumbnailFile: videoMeta.thumbnailFile,
  };
}
