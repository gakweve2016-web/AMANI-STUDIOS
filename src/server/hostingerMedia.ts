import fs from 'fs';
import path from 'path';
import { ALLOWED_IMAGE_MIME_TYPES, MAX_IMAGE_BYTES } from '../lib/validation';
import type { HostingerStorageStatus } from '../types/cms';

export const MAX_HOSTINGER_THUMBNAIL_BYTES = 2 * 1024 * 1024;

const ALLOWED_HOSTINGER_IMAGE_MIMES = new Set(
  ALLOWED_IMAGE_MIME_TYPES.map((m) => m.toLowerCase()).filter((m) => m !== 'image/svg+xml')
);

const DEPLOYMENT_MANAGED_SEGMENTS = ['/public_html', '/hbuilds', '/.builds', '/dist'];

export function sanitizeCategorySlug(category: string): string {
  return (
    (category || 'General')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'general'
  );
}

export function sanitizeFilename(filename: string): string {
  const base = (filename.split(/[/\\]/).pop() || 'photo').trim();
  const cleaned = base.replace(/[^a-zA-Z0-9._-]+/g, '_').replace(/^_+/, '');
  return (cleaned || 'photo').slice(0, 120);
}

export function getHostingerMediaConfig(): {
  storageDir: string;
  explicitlyConfigured: boolean;
  insideDeploymentDir: boolean;
} {
  const rawConfigured = (process.env.MEDIA_STORAGE_DIR || process.env.UPLOADS_DIR || '').trim();
  const explicitlyConfigured = Boolean(rawConfigured);
  const storageDir = explicitlyConfigured
    ? path.resolve(rawConfigured)
    : path.resolve(process.cwd(), 'uploads');

  const appRoot = path.resolve(process.cwd());
  const normalizedDir = storageDir.replace(/\\/g, '/').toLowerCase();
  const insideAppRoot =
    storageDir === appRoot || storageDir.startsWith(appRoot + path.sep);
  const matchesManagedSegment = DEPLOYMENT_MANAGED_SEGMENTS.some((seg) =>
    normalizedDir.includes(seg)
  );

  return {
    storageDir,
    explicitlyConfigured,
    insideDeploymentDir: insideAppRoot || matchesManagedSegment,
  };
}

export function checkHostingerDirectoryWritable(storageDir: string): {
  writable: boolean;
  error?: string;
} {
  const probeName = `.amani_write_probe_${process.pid}_${Date.now()}.tmp`;
  const probePath = path.join(storageDir, probeName);
  try {
    fs.mkdirSync(storageDir, { recursive: true });
    fs.writeFileSync(probePath, 'ok', 'utf8');
    const content = fs.readFileSync(probePath, 'utf8');
    fs.unlinkSync(probePath);
    if (content !== 'ok') {
      return { writable: false, error: 'Storage directory read/write verification mismatch.' };
    }
    return { writable: true };
  } catch (err) {
    try {
      if (fs.existsSync(probePath)) fs.unlinkSync(probePath);
    } catch {
      // Ignore probe cleanup errors
    }
    return {
      writable: false,
      error:
        err instanceof Error
          ? `Persistent storage directory is not writable: ${err.message}`
          : 'Persistent storage directory is not writable.',
    };
  }
}

export function getHostingerStorageStatus(performWriteProbe = false): HostingerStorageStatus {
  const cfg = getHostingerMediaConfig();
  let writable = false;
  let probeError: string | undefined;

  if (performWriteProbe) {
    const probe = checkHostingerDirectoryWritable(cfg.storageDir);
    writable = probe.writable;
    probeError = probe.error;
  } else {
    try {
      fs.mkdirSync(cfg.storageDir, { recursive: true });
      fs.accessSync(cfg.storageDir, fs.constants.R_OK | fs.constants.W_OK);
      writable = true;
    } catch (err) {
      writable = false;
      probeError =
        err instanceof Error
          ? `Storage directory unavailable: ${err.message}`
          : 'Storage directory unavailable.';
    }
  }

  let persistenceWarning: string | undefined;
  if (!cfg.explicitlyConfigured) {
    persistenceWarning =
      'MEDIA_STORAGE_DIR is not set; using local ./uploads fallback inside the app directory. On Hostinger production, set MEDIA_STORAGE_DIR to an external persistent folder outside deployment-managed directories (e.g. outside public_html or hbuilds) so uploaded photos survive redeployments.';
  } else if (cfg.insideDeploymentDir) {
    persistenceWarning =
      'Configured MEDIA_STORAGE_DIR appears to be inside the app or a deployment-managed directory (such as public_html or hbuilds). Move it to a separate persistent directory outside deployment-managed folders.';
  }

  return {
    configured: writable,
    writable,
    provider: writable ? 'hostinger-storage' : 'none',
    explicitlyConfigured: cfg.explicitlyConfigured,
    insideDeploymentDir: cfg.insideDeploymentDir,
    storageLocationHint: cfg.explicitlyConfigured
      ? path.basename(cfg.storageDir) || 'MEDIA_STORAGE_DIR'
      : 'uploads (dev fallback)',
    ...(persistenceWarning ? { persistenceWarning } : {}),
    ...(probeError ? { reason: probeError } : {}),
  };
}

export function isAllowedHostingerImageMime(mimeType: string): boolean {
  const clean = mimeType.trim().toLowerCase().split(';')[0];
  return ALLOWED_HOSTINGER_IMAGE_MIMES.has(clean);
}

export function validateHostingerImageMagicBytes(buffer: Buffer, mimeType: string): boolean {
  if (!Buffer.isBuffer(buffer) || buffer.length < 4) {
    return false;
  }
  const mime = mimeType.trim().toLowerCase().split(';')[0];
  if (!ALLOWED_HOSTINGER_IMAGE_MIMES.has(mime)) {
    return false;
  }

  const headText = buffer
    .subarray(0, Math.min(buffer.length, 64))
    .toString('ascii')
    .trimStart()
    .toLowerCase();
  if (
    headText.startsWith('<svg') ||
    headText.startsWith('<?xml') ||
    headText.startsWith('<!doctype') ||
    headText.startsWith('<html') ||
    headText.startsWith('<script')
  ) {
    return false;
  }

  // JPEG: FF D8 FF
  if (mime === 'image/jpeg' || mime === 'image/jpg') {
    return buffer.length >= 4 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (mime === 'image/png') {
    return (
      buffer.length >= 8 &&
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47 &&
      buffer[4] === 0x0d &&
      buffer[5] === 0x0a &&
      buffer[6] === 0x1a &&
      buffer[7] === 0x0a
    );
  }

  // GIF: GIF87a or GIF89a
  if (mime === 'image/gif') {
    if (buffer.length < 6) return false;
    const header = buffer.subarray(0, 6).toString('ascii');
    return header === 'GIF87a' || header === 'GIF89a';
  }

  // WebP: RIFF....WEBP
  if (mime === 'image/webp') {
    return (
      buffer.length >= 12 &&
      buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buffer.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }

  // AVIF: ....ftyp(avif|avis|mif1)
  if (mime === 'image/avif') {
    if (buffer.length < 12 || buffer.subarray(4, 8).toString('ascii') !== 'ftyp') {
      return false;
    }
    const brand = buffer.subarray(8, 12).toString('ascii').toLowerCase();
    return brand === 'avif' || brand === 'avis' || brand === 'mif1';
  }

  // ICO: 00 00 01 00 or CUR 00 00 02 00
  if (mime === 'image/x-icon' || mime === 'image/vnd.microsoft.icon') {
    return (
      buffer[0] === 0x00 &&
      buffer[1] === 0x00 &&
      (buffer[2] === 0x01 || buffer[2] === 0x02) &&
      buffer[3] === 0x00
    );
  }

  return false;
}

export function buildHostingerMediaRelativePath(
  category: string,
  filename: string,
  options?: { isThumbnail?: boolean; uniquePrefix?: string }
): string {
  const catSlug = sanitizeCategorySlug(category);
  const safeName = sanitizeFilename(filename);
  const prefix =
    options?.uniquePrefix && /^[a-zA-Z0-9_-]{4,40}$/.test(options.uniquePrefix)
      ? options.uniquePrefix
      : `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

  if (options?.isThumbnail) {
    return `media/${catSlug}/thumbnails/${prefix}_${safeName}`;
  }
  return `media/${catSlug}/${prefix}_${safeName}`;
}

export function resolveConfinedUploadPath(
  storageDir: string,
  relativePath: string
): string | null {
  const cleanRelative = relativePath.trim().replace(/\\/g, '/').replace(/^\/+/, '');
  if (!cleanRelative || cleanRelative.includes('..') || cleanRelative.startsWith('.')) {
    return null;
  }
  const baseResolved = path.resolve(storageDir);
  const targetResolved = path.resolve(baseResolved, cleanRelative);
  if (!targetResolved.startsWith(baseResolved + path.sep)) {
    return null;
  }
  return targetResolved;
}

export async function saveHostingerUploadedImage(params: {
  buffer: Buffer;
  contentType: string;
  category: string;
  filename: string;
  isThumbnail?: boolean;
  uniquePrefix?: string;
  storageDir?: string;
}): Promise<{
  url: string;
  storagePath: string;
  sizeBytes: number;
  storageProvider: 'hostinger-storage';
}> {
  const mime = params.contentType.trim().toLowerCase().split(';')[0];
  if (!isAllowedHostingerImageMime(mime)) {
    throw new Error(
      `Unsupported image format "${mime || 'unknown'}". Hostinger storage accepts JPEG, PNG, WebP, AVIF, GIF, and ICO photographs. Use YouTube links for showcase videos.`
    );
  }

  const maxBytes = params.isThumbnail ? MAX_HOSTINGER_THUMBNAIL_BYTES : MAX_IMAGE_BYTES;
  if (!Buffer.isBuffer(params.buffer) || params.buffer.length === 0) {
    throw new Error('Uploaded image body is empty.');
  }
  if (params.buffer.length > maxBytes) {
    throw new Error(
      params.isThumbnail
        ? 'Generated thumbnail exceeds the 2 MB limit.'
        : 'Photograph exceeds the 15 MB limit.'
    );
  }

  if (!validateHostingerImageMagicBytes(params.buffer, mime)) {
    throw new Error('Image contents do not match the declared file type.');
  }

  const storageDir = path.resolve(params.storageDir || getHostingerMediaConfig().storageDir);
  const relPosix = buildHostingerMediaRelativePath(params.category, params.filename, {
    isThumbnail: params.isThumbnail,
    uniquePrefix: params.uniquePrefix,
  });
  const targetFile = resolveConfinedUploadPath(storageDir, relPosix);
  if (!targetFile) {
    throw new Error('Invalid Hostinger upload destination path.');
  }

  await fs.promises.mkdir(path.dirname(targetFile), { recursive: true });
  const tempFile = `${targetFile}.${process.pid}.${Date.now()}.tmp`;
  await fs.promises.writeFile(tempFile, params.buffer);
  await fs.promises.rename(tempFile, targetFile);

  const encodedPath = relPosix
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');

  return {
    url: `/uploads/${encodedPath}`,
    storagePath: `uploads/${relPosix}`,
    sizeBytes: params.buffer.length,
    storageProvider: 'hostinger-storage',
  };
}

export async function deleteHostingerUploadedImage(
  storagePath: string,
  storageDir?: string
): Promise<boolean> {
  if (!storagePath.startsWith('uploads/')) {
    return false;
  }
  const relPath = storagePath.slice('uploads/'.length);
  const baseDir = path.resolve(storageDir || getHostingerMediaConfig().storageDir);
  const targetFile = resolveConfinedUploadPath(baseDir, relPath);
  if (!targetFile) {
    throw new Error('Invalid Hostinger media storage path.');
  }
  try {
    await fs.promises.unlink(targetFile);
    return true;
  } catch (err) {
    if ((err as NodeJS.ErrnoException)?.code === 'ENOENT') {
      return false;
    }
    throw err;
  }
}
