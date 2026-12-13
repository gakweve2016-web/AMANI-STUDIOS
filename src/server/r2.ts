import {
  DeleteObjectCommand,
  HeadBucketCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { ALLOWED_IMAGE_MIME_TYPES, ALLOWED_VIDEO_MIME_TYPES } from '../lib/validation';
import type { R2ProviderStatus } from '../types/cms';

const ALLOWED_MEDIA_MIMES = new Set(
  [...ALLOWED_IMAGE_MIME_TYPES, ...ALLOWED_VIDEO_MIME_TYPES].map((m) => m.toLowerCase())
);

const R2_KEY_PATTERN = /^amani-studio\/[a-zA-Z0-9/_.-]{4,400}$/;

export interface R2Config {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucketName: string;
  publicBaseUrl: string;
  endpoint: string;
}

function readR2Config(): R2Config {
  const accountId = (process.env.R2_ACCOUNT_ID || '').trim();
  const accessKeyId = (process.env.R2_ACCESS_KEY_ID || '').trim();
  const secretAccessKey = (process.env.R2_SECRET_ACCESS_KEY || '').trim();
  const bucketName = (process.env.R2_BUCKET_NAME || '').trim();
  const rawPublicUrl = (process.env.R2_PUBLIC_BASE_URL || '').trim().replace(/\/+$/, '');
  const endpoint = accountId ? `https://${accountId}.r2.cloudflarestorage.com` : '';

  return {
    accountId,
    accessKeyId,
    secretAccessKey,
    bucketName,
    publicBaseUrl: rawPublicUrl,
    endpoint,
  };
}

export function isValidPublicBaseUrl(url: string): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || (parsed.protocol === 'http:' && parsed.hostname === 'localhost');
  } catch {
    return false;
  }
}

export function getR2Status(): R2ProviderStatus {
  const cfg = readR2Config();
  const hasAccountId = Boolean(cfg.accountId);
  const hasAccessKey = Boolean(cfg.accessKeyId);
  const hasSecretKey = Boolean(cfg.secretAccessKey);
  const hasBucket = Boolean(cfg.bucketName);
  const hasPublicUrl = isValidPublicBaseUrl(cfg.publicBaseUrl);

  const configured = hasAccountId && hasAccessKey && hasSecretKey && hasBucket && hasPublicUrl;

  let reason: string | undefined;
  if (!configured) {
    const missing: string[] = [];
    if (!hasAccountId) missing.push('R2_ACCOUNT_ID');
    if (!hasAccessKey) missing.push('R2_ACCESS_KEY_ID');
    if (!hasSecretKey) missing.push('R2_SECRET_ACCESS_KEY');
    if (!hasBucket) missing.push('R2_BUCKET_NAME');
    if (!hasPublicUrl) missing.push('R2_PUBLIC_BASE_URL (https://...)');
    reason = `Cloudflare R2 requires: ${missing.join(', ')}.`;
  }

  return {
    configured,
    provider: configured ? 'cloudflare-r2' : 'none',
    bucketName: cfg.bucketName,
    publicBaseUrl: cfg.publicBaseUrl,
    endpoint: cfg.endpoint,
    hasAccountId,
    hasAccessKey,
    hasSecretKey,
    ...(reason ? { reason } : {}),
  };
}

let cachedClientKey = '';
let cachedClient: S3Client | null = null;

function getR2Client(): { client: S3Client; config: R2Config } {
  const config = readR2Config();
  const status = getR2Status();
  if (!status.configured) {
    throw new Error(status.reason || 'Cloudflare R2 is not configured.');
  }

  const cacheKey = `${config.endpoint}|${config.accessKeyId}|${config.secretAccessKey}`;
  if (!cachedClient || cachedClientKey !== cacheKey) {
    cachedClient = new S3Client({
      region: 'auto',
      endpoint: config.endpoint,
      credentials: {
        accessKeyId: config.accessKeyId,
        secretAccessKey: config.secretAccessKey,
      },
      requestChecksumCalculation: 'WHEN_REQUIRED',
      responseChecksumValidation: 'WHEN_REQUIRED',
    });
    cachedClientKey = cacheKey;
  }

  return { client: cachedClient, config };
}

export async function verifyR2Connection(): Promise<R2ProviderStatus & { ok: boolean }> {
  const status = getR2Status();
  if (!status.configured) {
    return { ...status, ok: false };
  }

  try {
    const { client, config } = getR2Client();
    await client.send(new HeadBucketCommand({ Bucket: config.bucketName }));
    return { ...status, ok: true };
  } catch (err) {
    return {
      ...status,
      ok: false,
      reason:
        err instanceof Error
          ? `Cloudflare R2 connection check failed: ${err.message}`
          : 'Cloudflare R2 connection check failed.',
    };
  }
}

export function isSafeR2Key(key: string): boolean {
  const trimmed = key.trim();
  if (!trimmed || trimmed.includes('..') || trimmed.includes('\\') || trimmed.startsWith('/')) {
    return false;
  }
  return R2_KEY_PATTERN.test(trimmed);
}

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
  const base = (filename.split(/[/\\]/).pop() || 'media').trim();
  const cleaned = base.replace(/[^a-zA-Z0-9._-]+/g, '_').replace(/^_+/, '');
  return (cleaned || 'media').slice(0, 120);
}

export function buildR2ObjectKey(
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
    return `amani-studio/media/${catSlug}/thumbnails/${prefix}_${safeName}`;
  }
  return `amani-studio/media/${catSlug}/${prefix}_${safeName}`;
}

export function buildR2PublicUrl(key: string, publicBaseUrl?: string): string {
  const base = (publicBaseUrl ?? readR2Config().publicBaseUrl).replace(/\/+$/, '');
  const cleanKey = key.replace(/^\/+/, '');
  const encodedPath = cleanKey
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
  return `${base}/${encodedPath}`;
}

export function isAllowedR2MimeType(mimeType: string): boolean {
  const clean = mimeType.trim().toLowerCase().split(';')[0];
  return ALLOWED_MEDIA_MIMES.has(clean);
}

export function validateMediaBufferMagicBytes(buffer: Buffer, mimeType: string): boolean {
  if (!Buffer.isBuffer(buffer) || buffer.length < 8) {
    return false;
  }
  const mime = mimeType.trim().toLowerCase().split(';')[0];
  if (!ALLOWED_MEDIA_MIMES.has(mime)) {
    return false;
  }

  // JPEG: FF D8 FF
  if (mime === 'image/jpeg' || mime === 'image/jpg') {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (mime === 'image/png') {
    return (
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
    const brand = buffer.subarray(8, 12).toString('ascii');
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

  // MP4 / QuickTime MOV: ....ftyp
  if (mime === 'video/mp4' || mime === 'video/quicktime') {
    return buffer.length >= 12 && buffer.subarray(4, 8).toString('ascii') === 'ftyp';
  }

  // WebM (EBML): 1A 45 DF A3
  if (mime === 'video/webm') {
    return (
      buffer[0] === 0x1a &&
      buffer[1] === 0x45 &&
      buffer[2] === 0xdf &&
      buffer[3] === 0xa3
    );
  }

  return false;
}

export async function createR2PresignedUpload(params: {
  key: string;
  contentType: string;
  expiresInSec?: number;
}): Promise<{ uploadUrl: string; publicUrl: string; key: string; expiresInSec: number }> {
  if (!isSafeR2Key(params.key)) {
    throw new Error('Invalid R2 object key.');
  }
  if (!isAllowedR2MimeType(params.contentType)) {
    throw new Error(`Unsupported media content type: ${params.contentType}`);
  }

  const { client, config } = getR2Client();
  const expiresInSec = params.expiresInSec ?? 300;
  const command = new PutObjectCommand({
    Bucket: config.bucketName,
    Key: params.key,
    ContentType: params.contentType,
    CacheControl: 'public, max-age=31536000, immutable',
  });

  const uploadUrl = await getSignedUrl(client, command, { expiresIn: expiresInSec });
  return {
    uploadUrl,
    publicUrl: buildR2PublicUrl(params.key, config.publicBaseUrl),
    key: params.key,
    expiresInSec,
  };
}

export async function uploadBufferToR2(params: {
  key: string;
  buffer: Buffer;
  contentType: string;
  cacheControl?: string;
}): Promise<{ key: string; publicUrl: string; sizeBytes: number }> {
  if (!isSafeR2Key(params.key)) {
    throw new Error('Invalid R2 object key.');
  }
  if (!isAllowedR2MimeType(params.contentType)) {
    throw new Error(`Unsupported media content type: ${params.contentType}`);
  }
  if (!validateMediaBufferMagicBytes(params.buffer, params.contentType)) {
    throw new Error('File contents do not match the declared media type.');
  }

  const { client, config } = getR2Client();
  await client.send(
    new PutObjectCommand({
      Bucket: config.bucketName,
      Key: params.key,
      Body: params.buffer,
      ContentType: params.contentType,
      CacheControl: params.cacheControl || 'public, max-age=31536000, immutable',
    })
  );

  return {
    key: params.key,
    publicUrl: buildR2PublicUrl(params.key, config.publicBaseUrl),
    sizeBytes: params.buffer.length,
  };
}

export async function deleteR2Object(key: string): Promise<boolean> {
  if (!isSafeR2Key(key)) {
    return false;
  }
  const status = getR2Status();
  if (!status.configured) {
    return false;
  }
  const { client, config } = getR2Client();
  await client.send(
    new DeleteObjectCommand({
      Bucket: config.bucketName,
      Key: key,
    })
  );
  return true;
}
