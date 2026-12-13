import 'dotenv/config';
import crypto from 'crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import { getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import fs from 'fs';
import path from 'path';
import {
  ALLOWED_IMAGE_MIME_TYPES,
  ALLOWED_VIDEO_MIME_TYPES,
  FIELD_LIMITS,
  MAX_IMAGE_BYTES,
  MAX_PRICE_VALUE,
  MAX_VIDEO_BYTES,
  isValidEmail,
} from './src/lib/validation';
import {
  escapeHtml,
  getEmailProviderStatus,
  sendTransactionalEmail,
  verifySmtpConnection,
  wrapEmailTemplate,
} from './src/server/email';
import {
  buildR2ObjectKey,
  createR2PresignedUpload,
  deleteR2Object,
  getR2Status,
  isAllowedR2MimeType,
  isSafeR2Key,
  uploadBufferToR2,
  verifyR2Connection,
} from './src/server/r2';
import {
  deleteHostingerUploadedImage,
  getHostingerMediaConfig,
  getHostingerStorageStatus,
  saveHostingerUploadedImage,
} from './src/server/hostingerMedia';
import { createEmailCooldownLimiter, createRateLimiter } from './src/server/rateLimit';
import { buildSeoHtmlInjection, getPublicCmsForSeo, invalidateSeoCache } from './src/server/seo';
import { buildRobotsTxt, generateSitemapXml } from './src/server/sitemap';
import type { AdminRole } from './src/types/cms';

const { storageDir: UPLOADS_DIR } = getHostingerMediaConfig();
const BLOB_CACHE_DIR = path.resolve(UPLOADS_DIR, '.blob-cache');
try {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  fs.mkdirSync(BLOB_CACHE_DIR, { recursive: true });
} catch (err) {
  console.error(
    'Warning: unable to initialize media storage directory at startup:',
    err instanceof Error ? err.message : String(err)
  );
}

const OWNER_EMAIL = (process.env.ADMIN_OWNER_EMAIL || 'gakweve2016@gmail.com').trim().toLowerCase();
const BOOTSTRAP_OWNER_EMAILS = new Set(
  [OWNER_EMAIL, 'gakweve2016@gmail.com', 'ublaise775@gmail.com'].filter(Boolean)
);
const BUSINESS_EMAIL_FALLBACK = 'bookings@amanistudios.live';

interface FirebaseConfigJson {
  projectId: string;
  apiKey: string;
  firestoreDatabaseId: string;
}

function readFirebaseConfig(): FirebaseConfigJson {
  const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  return JSON.parse(fs.readFileSync(cfgPath, 'utf-8')) as FirebaseConfigJson;
}

const fbConfig = readFirebaseConfig();
const adminApp = getApps().length ? getApps()[0] : initializeApp({ projectId: fbConfig.projectId });
const adminAuth = getAuth(adminApp);

interface AuthenticatedRequest extends Request {
  adminEmail?: string;
  adminRole?: AdminRole;
}

const VALID_ADMIN_ROLES = new Set<AdminRole>(['owner', 'admin', 'editor']);

async function verifyAdminServerSide(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const authHeader = req.headers.authorization || '';
    if (!authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ error: 'Missing Authorization Bearer token.' });
    }
    const idToken = authHeader.slice(7).trim();
    if (!idToken) {
      return res.status(401).json({ error: 'Empty Firebase ID token.' });
    }

    const decoded = await adminAuth.verifyIdToken(idToken);
    if (!decoded.email || decoded.email_verified !== true) {
      return res.status(403).json({ error: 'Verified email address is required for admin access.' });
    }

    const email = decoded.email.toLowerCase();
    if (BOOTSTRAP_OWNER_EMAILS.has(email)) {
      req.adminEmail = email;
      req.adminRole = 'owner';
      return next();
    }

    // Verify admin membership and role against Firestore admin_emails using the caller's own verified token
    const docUrl = `https://firestore.googleapis.com/v1/projects/${fbConfig.projectId}/databases/${fbConfig.firestoreDatabaseId || '(default)'}/documents/admin_emails/${encodeURIComponent(email)}`;
    const checkRes = await fetch(docUrl, {
      headers: {
        Authorization: `Bearer ${idToken}`,
      },
    });

    if (!checkRes.ok) {
      return res.status(403).json({ error: 'Account is not authorized as an Amani Studio administrator.' });
    }

    const docJson = (await checkRes.json().catch(() => null)) as {
      fields?: { role?: { stringValue?: string } };
    } | null;
    const rawRole = docJson?.fields?.role?.stringValue as AdminRole | undefined;
    if (!rawRole || !VALID_ADMIN_ROLES.has(rawRole)) {
      return res.status(403).json({ error: 'Administrator role could not be verified.' });
    }

    req.adminEmail = email;
    req.adminRole = rawRole;
    return next();
  } catch (error) {
    return res.status(401).json({
      error: error instanceof Error ? `Token verification failed: ${error.message}` : 'Invalid authentication token.',
    });
  }
}

function requireFullAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  if (req.adminRole !== 'owner' && req.adminRole !== 'admin') {
    return res.status(403).json({ error: 'Requires owner or full administrator privileges.' });
  }
  return next();
}

const EXTRA_ALLOWED_HOSTS = (process.env.ALLOWED_HOSTS || '')
  .split(',')
  .map((h) => h.trim().toLowerCase())
  .filter(Boolean);

function isAllowedHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (lower === 'localhost' || lower === '127.0.0.1') return true;
  if (
    lower.endsWith('.run.app') ||
    lower.endsWith('.web.app') ||
    lower.endsWith('.firebaseapp.com') ||
    lower === 'amanistudios.live' ||
    lower.endsWith('.amanistudios.live') ||
    lower === 'amanistudio.rw' ||
    lower.endsWith('.amanistudio.rw') ||
    lower === 'amanistudio.com' ||
    lower.endsWith('.amanistudio.com')
  ) {
    return true;
  }
  return EXTRA_ALLOWED_HOSTS.includes(lower);
}

function getOriginUrl(req: Request): string {
  if (process.env.APP_URL && process.env.APP_URL !== 'MY_APP_URL') {
    return process.env.APP_URL.replace(/\/+$/, '');
  }
  const forwardedProto = (req.headers['x-forwarded-proto'] as string)?.split(',')[0]?.trim().toLowerCase();
  const proto = forwardedProto === 'https' || req.protocol === 'https' ? 'https' : 'http';
  const rawHost =
    (req.headers['x-forwarded-host'] as string)?.split(',')[0]?.trim() ||
    req.get('host') ||
    'localhost:3000';

  if (/^[a-z0-9.-]+(?::\d{1,5})?$/i.test(rawHost)) {
    const hostname = rawHost.split(':')[0].toLowerCase();
    if (isAllowedHostname(hostname)) {
      return `${proto}://${rawHost}`;
    }
  }

  const fallbackPort = Number(process.env.PORT || 3000);
  return `http://localhost:${fallbackPort}`;
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');

    const originHeader = typeof req.headers.origin === 'string' ? req.headers.origin.trim() : '';
    if (originHeader) {
      try {
        const parsed = new URL(originHeader);
        const r2Base = getR2Status().publicBaseUrl;
        const r2Host = r2Base ? new URL(r2Base).hostname.toLowerCase() : '';
        const appUrlHost =
          process.env.APP_URL && process.env.APP_URL !== 'MY_APP_URL'
            ? new URL(process.env.APP_URL).hostname.toLowerCase()
            : '';
        const reqHostname = parsed.hostname.toLowerCase();
        if (
          isAllowedHostname(reqHostname) ||
          (r2Host && reqHostname === r2Host) ||
          (appUrlHost && reqHostname === appUrlHost)
        ) {
          res.setHeader('Access-Control-Allow-Origin', originHeader);
          res.setHeader('Vary', 'Origin');
          res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, OPTIONS');
          res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type, X-Form-Token');
        }
      } catch {
        // Ignore malformed origin header
      }
    }
    if (req.method === 'OPTIONS') {
      return res.status(204).end();
    }
    next();
  });

  app.get('/api/health', (_req, res) => {
    const storage = getHostingerStorageStatus(false);
    const email = getEmailProviderStatus();
    res.setHeader('Cache-Control', 'no-store');
    return res.json({
      ok: true,
      env: process.env.NODE_ENV || 'development',
      storageConfigured: storage.configured,
      storageWritable: storage.writable,
      storageMode: storage.provider,
      emailConfigured: email.configured,
      timestamp: new Date().toISOString(),
    });
  });

  app.use('/api/admin', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store, private');
    next();
  });

  interface ResolvedMediaBlob {
    filePath: string;
    mimeType: string;
    sizeBytes: number;
  }

  const inFlightBlobLoads = new Map<string, Promise<ResolvedMediaBlob | null>>();
  const ALLOWED_SERVE_MIME_TYPES = new Set(
    [...ALLOWED_IMAGE_MIME_TYPES, ...ALLOWED_VIDEO_MIME_TYPES].filter((m) => m !== 'image/svg+xml')
  );

  const loadBlobFromFirestore = async (blobId: string): Promise<ResolvedMediaBlob | null> => {
    const dataPath = path.join(BLOB_CACHE_DIR, `${blobId}.bin`);
    const metaPath = path.join(BLOB_CACHE_DIR, `${blobId}.json`);

    try {
      const [metaRaw, stat] = await Promise.all([
        fs.promises.readFile(metaPath, 'utf-8'),
        fs.promises.stat(dataPath),
      ]);
      const meta = JSON.parse(metaRaw) as { mimeType?: string };
      if (meta.mimeType && ALLOWED_SERVE_MIME_TYPES.has(meta.mimeType) && stat.isFile() && stat.size > 0) {
        return { filePath: dataPath, mimeType: meta.mimeType, sizeBytes: stat.size };
      }
    } catch {
      // Cache miss — reconstruct from Cloud Firestore
    }

    const base = `https://firestore.googleapis.com/v1/projects/${fbConfig.projectId}/databases/${fbConfig.firestoreDatabaseId || '(default)'}/documents`;
    const keyParam = fbConfig.apiKey ? `?key=${encodeURIComponent(fbConfig.apiKey)}` : '';

    const manifestRes = await fetch(`${base}/media_blobs/${encodeURIComponent(blobId)}${keyParam}`);
    if (!manifestRes.ok) {
      return null;
    }

    const manifestJson = (await manifestRes.json()) as {
      fields?: {
        mimeType?: { stringValue?: string };
        chunkCount?: { integerValue?: string; doubleValue?: number };
      };
    };

    const mimeType = manifestJson.fields?.mimeType?.stringValue?.trim().toLowerCase() || '';
    const rawCount =
      manifestJson.fields?.chunkCount?.integerValue ??
      manifestJson.fields?.chunkCount?.doubleValue;
    const chunkCount = Number(rawCount);

    if (
      !ALLOWED_SERVE_MIME_TYPES.has(mimeType) ||
      !Number.isInteger(chunkCount) ||
      chunkCount < 1 ||
      chunkCount > 250
    ) {
      return null;
    }

    const chunkBuffers: Buffer[] = new Array(chunkCount);
    const BATCH_SIZE = 8;
    for (let start = 0; start < chunkCount; start += BATCH_SIZE) {
      const indices: number[] = [];
      for (let i = start; i < Math.min(start + BATCH_SIZE, chunkCount); i++) {
        indices.push(i);
      }

      const fetched = await Promise.all(
        indices.map(async (idx) => {
          const chunkRes = await fetch(
            `${base}/media_blobs/${encodeURIComponent(blobId)}/chunks/chunk_${idx}${keyParam}`
          );
          if (!chunkRes.ok) {
            throw new Error(`Missing media chunk ${idx} for ${blobId}`);
          }
          const chunkJson = (await chunkRes.json()) as {
            fields?: { b64?: { stringValue?: string } };
          };
          const b64 = chunkJson.fields?.b64?.stringValue;
          if (!b64) {
            throw new Error(`Empty media chunk ${idx} for ${blobId}`);
          }
          return { idx, buf: Buffer.from(b64, 'base64') };
        })
      );

      for (const item of fetched) {
        chunkBuffers[item.idx] = item.buf;
      }
    }

    const fullBuffer = Buffer.concat(chunkBuffers);
    if (fullBuffer.length === 0) {
      return null;
    }

    await fs.promises.mkdir(BLOB_CACHE_DIR, { recursive: true });
    const tmpData = `${dataPath}.${Date.now()}.tmp`;
    const tmpMeta = `${metaPath}.${Date.now()}.tmp`;
    await fs.promises.writeFile(tmpData, fullBuffer);
    await fs.promises.writeFile(tmpMeta, JSON.stringify({ mimeType, sizeBytes: fullBuffer.length }));
    await fs.promises.rename(tmpData, dataPath);
    await fs.promises.rename(tmpMeta, metaPath);

    return { filePath: dataPath, mimeType, sizeBytes: fullBuffer.length };
  };

  const resolvePersistentMediaBlob = (blobId: string): Promise<ResolvedMediaBlob | null> => {
    const existing = inFlightBlobLoads.get(blobId);
    if (existing) return existing;
    const promise = loadBlobFromFirestore(blobId)
      .catch(() => null)
      .finally(() => {
        inFlightBlobLoads.delete(blobId);
      });
    inFlightBlobLoads.set(blobId, promise);
    return promise;
  };

  app.get(['/api/media/:blobId', '/api/media/:blobId/:filename'], async (req, res) => {
    try {
      const blobId = typeof req.params.blobId === 'string' ? req.params.blobId.trim() : '';
      if (!/^[a-zA-Z0-9_-]{4,128}$/.test(blobId)) {
        return res.status(400).type('text/plain').send('Invalid media identifier');
      }

      const resolved = await resolvePersistentMediaBlob(blobId);
      if (!resolved) {
        return res.status(404).type('text/plain').send('Media file not found');
      }

      res.setHeader('Content-Type', resolved.mimeType);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      res.setHeader('Accept-Ranges', 'bytes');

      const rangeHeader = req.headers.range;
      if (rangeHeader && typeof rangeHeader === 'string') {
        const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
        if (match) {
          const total = resolved.sizeBytes;
          const start = match[1] ? parseInt(match[1], 10) : 0;
          const end = match[2] ? Math.min(parseInt(match[2], 10), total - 1) : total - 1;
          if (!Number.isNaN(start) && !Number.isNaN(end) && start <= end && start < total) {
            res.status(206);
            res.setHeader('Content-Range', `bytes ${start}-${end}/${total}`);
            res.setHeader('Content-Length', String(end - start + 1));
            return fs.createReadStream(resolved.filePath, { start, end }).pipe(res);
          }
          res.status(416).setHeader('Content-Range', `bytes */${total}`);
          return res.end();
        }
      }

      res.setHeader('Content-Length', String(resolved.sizeBytes));
      return fs.createReadStream(resolved.filePath).pipe(res);
    } catch {
      return res.status(500).type('text/plain').send('Unable to load media file');
    }
  });

  app.use('/uploads', express.static(UPLOADS_DIR, { maxAge: '365d', dotfiles: 'deny' }));
  app.use('/uploads', (_req, res) => {
    return res.status(404).type('text/plain').send('Media file not found');
  });

  app.get('/api/media-exists', async (req, res) => {
    try {
      const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
      if (!rawUrl) {
        return res.json({ exists: false });
      }
      const cleanPath = rawUrl.split('#')[0].split('?')[0];
      res.setHeader('Cache-Control', 'no-store');

      if (cleanPath.startsWith('/api/media/')) {
        const parts = cleanPath.slice('/api/media/'.length).split('/');
        const blobId = parts[0] || '';
        if (!/^[a-zA-Z0-9_-]{4,128}$/.test(blobId)) {
          return res.json({ exists: false });
        }
        const resolved = await resolvePersistentMediaBlob(blobId);
        return res.json({ exists: Boolean(resolved) });
      }

      if (!cleanPath.startsWith('/uploads/')) {
        return res.json({ exists: false });
      }
      const relativePath = decodeURIComponent(cleanPath.slice('/uploads/'.length));
      const resolved = path.resolve(UPLOADS_DIR, relativePath);
      if (!resolved.startsWith(UPLOADS_DIR + path.sep)) {
        return res.json({ exists: false });
      }
      const stat = await fs.promises.stat(resolved).catch(() => null);
      return res.json({ exists: Boolean(stat && stat.isFile()) });
    } catch {
      return res.json({ exists: false });
    }
  });

  // Direct photograph upload to Hostinger persistent filesystem storage (before express.json)
  app.post(
    '/api/admin/media/hostinger-upload',
    verifyAdminServerSide,
    express.raw({
      type: ALLOWED_IMAGE_MIME_TYPES.filter((m) => m !== 'image/svg+xml'),
      limit: '15mb',
    }),
    async (req: AuthenticatedRequest, res) => {
      try {
        const contentType = String(req.headers['content-type'] || '')
          .split(';')[0]
          .trim()
          .toLowerCase();
        const category = typeof req.query.category === 'string' ? req.query.category : 'General';
        const filename = typeof req.query.filename === 'string' ? req.query.filename : 'photo.jpg';
        const isThumbnail = req.query.isThumbnail === 'true' || req.query.isThumbnail === '1';
        const uniquePrefix =
          typeof req.query.uniquePrefix === 'string' ? req.query.uniquePrefix.trim() : undefined;

        const saved = await saveHostingerUploadedImage({
          buffer: Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0),
          contentType,
          category,
          filename,
          isThumbnail,
          uniquePrefix,
          storageDir: UPLOADS_DIR,
        });
        return res.json(saved);
      } catch (err) {
        return res.status(400).json({
          error:
            err instanceof Error
              ? err.message
              : 'Failed to save photograph to Hostinger persistent storage.',
        });
      }
    }
  );

  // Direct server-proxied binary upload fallback to Cloudflare R2 (legacy compatibility)
  app.post(
    '/api/admin/media/upload',
    verifyAdminServerSide,
    express.raw({
      type: [...ALLOWED_IMAGE_MIME_TYPES, ...ALLOWED_VIDEO_MIME_TYPES],
      limit: '100mb',
    }),
    async (req: AuthenticatedRequest, res) => {
      try {
        const r2Status = getR2Status();
        if (!r2Status.configured) {
          return res.status(400).json({ error: r2Status.reason || 'Cloudflare R2 is not configured.' });
        }

        const rawKey = typeof req.query.key === 'string' ? req.query.key.trim() : '';
        const contentType = String(req.headers['content-type'] || '')
          .split(';')[0]
          .trim()
          .toLowerCase();

        if (!isSafeR2Key(rawKey)) {
          return res.status(400).json({ error: 'Invalid or missing R2 object key.' });
        }
        if (!isAllowedR2MimeType(contentType)) {
          return res.status(400).json({ error: 'Unsupported media MIME type.' });
        }
        if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
          return res.status(400).json({ error: 'Uploaded media body is empty.' });
        }

        const isImage = ALLOWED_IMAGE_MIME_TYPES.includes(contentType);
        const maxBytes = isImage ? MAX_IMAGE_BYTES : MAX_VIDEO_BYTES;
        if (req.body.length > maxBytes) {
          return res.status(413).json({ error: 'Uploaded media exceeds maximum allowed size.' });
        }

        const uploaded = await uploadBufferToR2({
          key: rawKey,
          buffer: req.body,
          contentType,
        });
        return res.json(uploaded);
      } catch (err) {
        return res.status(400).json({
          error: err instanceof Error ? err.message : 'Failed to upload media to Cloudflare R2.',
        });
      }
    }
  );

  app.use(express.json({ limit: '1mb' }));

  const publicFormLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    max: 12,
    keyPrefix: 'public-form',
  });

  const recipientEmailCooldown = createEmailCooldownLimiter({
    windowMs: 30 * 60 * 1000,
    max: 3,
    keyPrefix: 'recipient-email',
    extractEmail: (req) => (typeof req.body?.email === 'string' ? req.body.email : ''),
  });

  const FORM_TOKEN_SECRET =
    (process.env.FORM_TOKEN_SECRET || '').trim() || crypto.randomBytes(32).toString('hex');
  const FORM_TOKEN_TTL_MS = 2 * 60 * 60 * 1000;
  const MIN_FORM_DWELL_MS = 600;
  const consumedFormNonces = new Map<string, number>();

  function signFormPayload(encodedPayload: string): string {
    return crypto
      .createHmac('sha256', FORM_TOKEN_SECRET)
      .update(encodedPayload)
      .digest('base64url');
  }

  app.get('/api/form-token', (_req, res) => {
    const now = Date.now();
    const payload = {
      nonce: crypto.randomBytes(16).toString('hex'),
      iat: now,
      exp: now + FORM_TOKEN_TTL_MS,
    };
    const encoded = Buffer.from(JSON.stringify(payload), 'utf-8').toString('base64url');
    const token = `${encoded}.${signFormPayload(encoded)}`;
    res.setHeader('Cache-Control', 'no-store, private');
    return res.json({ token, expiresInMs: FORM_TOKEN_TTL_MS });
  });

  function requireValidFormToken(req: Request, res: Response, next: NextFunction) {
    if (req.body?._hp) {
      return res.status(400).json({ error: 'Spam check triggered.' });
    }

    const originHeader = req.headers.origin;
    const refererHeader = req.headers.referer;
    const sourceUrl = typeof originHeader === 'string' ? originHeader : typeof refererHeader === 'string' ? refererHeader : '';
    if (sourceUrl) {
      try {
        const parsed = new URL(sourceUrl);
        if (!isAllowedHostname(parsed.hostname)) {
          return res.status(403).json({ error: 'Cross-origin form submission is not permitted.' });
        }
      } catch {
        return res.status(403).json({ error: 'Invalid request origin.' });
      }
    }

    const rawToken =
      typeof req.headers['x-form-token'] === 'string'
        ? req.headers['x-form-token'].trim()
        : typeof req.body?._formToken === 'string'
          ? req.body._formToken.trim()
          : '';

    const parts = rawToken.split('.');
    if (parts.length !== 2 || !parts[0] || !parts[1]) {
      return res.status(403).json({ error: 'Missing or invalid form session token.' });
    }

    const [encoded, sig] = parts;
    const expectedSig = signFormPayload(encoded);
    const sigBuf = Buffer.from(sig);
    const expectedBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
      return res.status(403).json({ error: 'Invalid form session signature.' });
    }

    try {
      const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf-8')) as {
        nonce?: string;
        iat?: number;
        exp?: number;
      };
      const now = Date.now();
      if (
        !parsed.nonce ||
        typeof parsed.iat !== 'number' ||
        typeof parsed.exp !== 'number' ||
        now > parsed.exp
      ) {
        return res.status(403).json({ error: 'Form session token has expired. Please refresh.' });
      }
      if (now - parsed.iat < MIN_FORM_DWELL_MS) {
        return res.status(403).json({ error: 'Submission rejected due to rapid automated dispatch.' });
      }
      if (consumedFormNonces.has(parsed.nonce)) {
        return res.status(403).json({ error: 'Form session token has already been used.' });
      }

      if (consumedFormNonces.size > 5000) {
        for (const [k, expAt] of consumedFormNonces.entries()) {
          if (now > expAt) consumedFormNonces.delete(k);
        }
      }
      consumedFormNonces.set(parsed.nonce, parsed.exp);
      return next();
    } catch {
      return res.status(403).json({ error: 'Malformed form session token.' });
    }
  }

  // --- SEO: Dynamic XML Sitemap & Robots.txt ---
  app.get('/sitemap.xml', async (req, res) => {
    try {
      const origin = getOriginUrl(req);
      const { settings, services } = await getPublicCmsForSeo();
      const xml = generateSitemapXml({ origin, services, settings });

      res.setHeader('Content-Type', 'application/xml; charset=utf-8');
      res.setHeader('Cache-Control', 'public, max-age=300');
      return res.send(xml);
    } catch {
      return res.status(500).type('text/plain').send('Unable to generate sitemap');
    }
  });

  app.get('/robots.txt', (req, res) => {
    const origin = getOriginUrl(req);
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    return res.send(buildRobotsTxt(origin));
  });

  // --- Admin Auth & Role Verification ---
  app.get('/api/admin/verify', verifyAdminServerSide, (req: AuthenticatedRequest, res) => {
    return res.json({ authorized: true, email: req.adminEmail, role: req.adminRole });
  });

  app.post('/api/admin/revalidate-cache', verifyAdminServerSide, (_req, res) => {
    invalidateSeoCache();
    return res.json({ ok: true });
  });

  app.get('/api/admin/media/status', verifyAdminServerSide, (_req, res) => {
    return res.json(getHostingerStorageStatus(false));
  });

  app.post('/api/admin/media/verify', verifyAdminServerSide, requireFullAdmin, (_req, res) => {
    const check = getHostingerStorageStatus(true);
    if (!check.writable) {
      return res.status(500).json({ ...check, ok: false });
    }
    return res.json({ ...check, ok: true });
  });

  app.post('/api/admin/media/presign', verifyAdminServerSide, async (req, res) => {
    try {
      const r2Status = getR2Status();
      if (!r2Status.configured) {
        return res.status(400).json({ error: r2Status.reason || 'Cloudflare R2 is not configured.' });
      }

      const filename = typeof req.body?.filename === 'string' ? req.body.filename.trim() : 'media';
      const contentType =
        typeof req.body?.contentType === 'string'
          ? req.body.contentType.split(';')[0].trim().toLowerCase()
          : '';
      const category = typeof req.body?.category === 'string' ? req.body.category.trim() : 'General';
      const isThumbnail = Boolean(req.body?.isThumbnail);
      const uniquePrefix =
        typeof req.body?.uniquePrefix === 'string' ? req.body.uniquePrefix.trim() : undefined;
      const sizeBytes = Number(req.body?.sizeBytes);

      if (!isAllowedR2MimeType(contentType)) {
        return res.status(400).json({ error: `Unsupported media content type: ${contentType}` });
      }

      if (Number.isFinite(sizeBytes)) {
        const isImage = ALLOWED_IMAGE_MIME_TYPES.includes(contentType);
        const maxBytes = isImage ? MAX_IMAGE_BYTES : MAX_VIDEO_BYTES;
        if (sizeBytes <= 0 || sizeBytes > maxBytes) {
          return res.status(413).json({ error: 'Media file exceeds the allowed size limit.' });
        }
      }

      const key = buildR2ObjectKey(category, filename, { isThumbnail, uniquePrefix });
      const signed = await createR2PresignedUpload({ key, contentType });
      return res.json(signed);
    } catch (err) {
      return res.status(400).json({
        error: err instanceof Error ? err.message : 'Unable to generate R2 presigned upload URL.',
      });
    }
  });

  app.post('/api/admin/media/migrate-blob', verifyAdminServerSide, requireFullAdmin, async (req, res) => {
    try {
      const r2Status = getR2Status();
      if (!r2Status.configured) {
        return res.status(400).json({ error: r2Status.reason || 'Cloudflare R2 is not configured.' });
      }

      const blobId = typeof req.body?.blobId === 'string' ? req.body.blobId.trim() : '';
      if (!/^[a-zA-Z0-9_-]{4,128}$/.test(blobId)) {
        return res.status(400).json({ error: 'Invalid Firestore media blob identifier.' });
      }

      const resolved = await resolvePersistentMediaBlob(blobId);
      if (!resolved) {
        return res.status(404).json({ error: 'Media blob not found in Firestore.' });
      }

      const buffer = await fs.promises.readFile(resolved.filePath);
      const category = typeof req.body?.category === 'string' ? req.body.category : 'General';
      const filename = typeof req.body?.filename === 'string' ? req.body.filename : `${blobId}.bin`;
      const isThumbnail = Boolean(req.body?.isThumbnail);
      const key = buildR2ObjectKey(category, filename, { isThumbnail });

      const uploaded = await uploadBufferToR2({
        key,
        buffer,
        contentType: resolved.mimeType,
      });

      return res.json({
        ...uploaded,
        mimeType: resolved.mimeType,
      });
    } catch (err) {
      return res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to migrate media blob to Cloudflare R2.',
      });
    }
  });

  app.post('/api/admin/delete-media', verifyAdminServerSide, requireFullAdmin, async (req, res) => {
    try {
      const storagePath = typeof req.body?.storagePath === 'string' ? req.body.storagePath.trim() : '';
      if (storagePath.startsWith('amani-studio/')) {
        if (!isSafeR2Key(storagePath)) {
          return res.status(400).json({ error: 'Invalid R2 media storage path.' });
        }
        const deleted = await deleteR2Object(storagePath);
        return res.json({ ok: true, provider: 'cloudflare-r2', deleted });
      }
      if (storagePath.startsWith('firestore-blob/')) {
        const blobId = storagePath.slice('firestore-blob/'.length);
        if (/^[a-zA-Z0-9_-]{4,128}$/.test(blobId)) {
          await fs.promises.unlink(path.join(BLOB_CACHE_DIR, `${blobId}.bin`)).catch(() => undefined);
          await fs.promises.unlink(path.join(BLOB_CACHE_DIR, `${blobId}.json`)).catch(() => undefined);
        }
        return res.json({ ok: true });
      }
      if (!storagePath.startsWith('uploads/')) {
        return res.json({ ok: true, skipped: true });
      }
      const deleted = await deleteHostingerUploadedImage(storagePath, UPLOADS_DIR);
      return res.json({ ok: true, provider: 'hostinger-storage', deleted });
    } catch (err) {
      return res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to delete media file.',
      });
    }
  });

  app.get('/api/admin/email-status', verifyAdminServerSide, requireFullAdmin, (_req, res) => {
    return res.json(getEmailProviderStatus());
  });

  app.post('/api/admin/email-verify', verifyAdminServerSide, requireFullAdmin, async (_req, res) => {
    const verification = await verifySmtpConnection();
    if (!verification.configured) {
      return res.status(400).json(verification);
    }
    if (!verification.ok) {
      return res.status(502).json(verification);
    }
    return res.json(verification);
  });

  app.post('/api/admin/email-test', verifyAdminServerSide, requireFullAdmin, async (req: AuthenticatedRequest, res) => {
    const targetEmail =
      typeof req.body?.to === 'string' && isValidEmail(req.body.to.trim())
        ? req.body.to.trim()
        : req.adminEmail || OWNER_EMAIL;

    const { settings } = await getPublicCmsForSeo();
    const company = settings.companyName || 'Amani Studio';
    const businessEmail = getEmailProviderStatus().smtpUser || BUSINESS_EMAIL_FALLBACK;
    const contactEmail = isValidEmail(settings.contactEmail) ? settings.contactEmail : businessEmail;

    const verification = await verifySmtpConnection();
    if (!verification.configured) {
      return res.status(400).json({
        delivered: false,
        configured: false,
        provider: verification.provider,
        reason: verification.reason,
      });
    }
    if (!verification.ok) {
      return res.status(502).json({
        delivered: false,
        configured: true,
        provider: verification.provider,
        reason: verification.reason,
      });
    }

    const result = await sendTransactionalEmail({
      to: targetEmail,
      subject: `${company} — Hostinger SMTP Verification`,
      text: `Your ${company} Hostinger SMTP configuration (${verification.smtpHost}:${verification.smtpPort}) is verified and delivering messages.`,
      html: wrapEmailTemplate(
        'Hostinger SMTP Verification',
        `<p>Your <strong>${escapeHtml(company)}</strong> Hostinger SMTP configuration is connected, verified, and actively delivering transactional emails.</p>
         <p style="background:#F8F7F4;padding:12px 16px;border:1px solid #E4E0D8;">
           <strong>SMTP Host:</strong> ${escapeHtml(verification.smtpHost)}:${verification.smtpPort} (${verification.smtpSecure ? 'SSL/TLS' : 'STARTTLS'})<br/>
           <strong>Account:</strong> ${escapeHtml(verification.smtpUser)}<br/>
           <strong>Triggered By:</strong> ${escapeHtml(req.adminEmail || OWNER_EMAIL)}
         </p>`,
        company,
        contactEmail
      ),
    });

    if (!result.configured) {
      return res.status(400).json(result);
    }
    if (!result.delivered) {
      return res.status(502).json(result);
    }
    return res.json(result);
  });

  app.post('/api/admin/booking-email', verifyAdminServerSide, requireFullAdmin, async (req, res) => {
    const { customerEmail, customerName, service, eventDate, status, note } = req.body || {};
    if (
      typeof customerEmail !== 'string' ||
      !isValidEmail(customerEmail.trim()) ||
      typeof customerName !== 'string' ||
      typeof service !== 'string' ||
      !['Confirmed', 'Cancelled', 'Completed'].includes(status)
    ) {
      return res.status(400).json({ error: 'Invalid booking notification payload.' });
    }

    const { settings } = await getPublicCmsForSeo();
    const company = settings.companyName || 'Amani Studio';
    const businessEmail = getEmailProviderStatus().smtpUser || BUSINESS_EMAIL_FALLBACK;
    const replyToEmail = isValidEmail(settings.contactEmail) ? settings.contactEmail : businessEmail;
    const isConfirmed = status === 'Confirmed';
    const subject = isConfirmed
      ? `${company} — Booking Confirmed: ${service}`
      : status === 'Cancelled'
        ? `${company} — Booking Cancelled: ${service}`
        : `${company} — Project Completed: ${service}`;

    const intro = isConfirmed
      ? `Great news—your booking request for <strong>${escapeHtml(service)}</strong>${eventDate ? ` on <strong>${escapeHtml(String(eventDate))}</strong>` : ''} has been <strong>Confirmed</strong>.`
      : status === 'Cancelled'
        ? `We are writing regarding your booking request for <strong>${escapeHtml(service)}</strong>${eventDate ? ` on <strong>${escapeHtml(String(eventDate))}</strong>` : ''}. This booking has been marked as <strong>Cancelled</strong>.`
        : `Thank you for working with ${escapeHtml(company)} on <strong>${escapeHtml(service)}</strong>. Your booking is now marked as <strong>Completed</strong>.`;

    const noteHtml =
      typeof note === 'string' && note.trim()
        ? `<p style="background:#F8F7F4;padding:12px 16px;border:1px solid #E4E0D8;color:#141413;"><strong>Studio Coordinator Note:</strong><br/>${escapeHtml(note.trim().slice(0, 1000))}</p>`
        : '';

    const result = await sendTransactionalEmail({
      to: customerEmail.trim(),
      subject,
      replyTo: replyToEmail,
      text: `${company} — Booking ${status}\n\nHello ${customerName},\n\nService: ${service}\nDate: ${eventDate || 'TBD'}\nStatus: ${status}\n${note ? `\nStudio Note: ${note}\n` : ''}\nContact: ${replyToEmail}`,
      html: wrapEmailTemplate(
        `Booking ${status}`,
        `<p>Hello ${escapeHtml(customerName)},</p>
         <p>${intro}</p>
         ${noteHtml}
         <p style="margin-top:20px;color:#57534E;">If you have any questions or schedule updates, simply reply to this email or contact ${escapeHtml(company)}.</p>`,
        company,
        replyToEmail
      ),
    });

    if (!result.configured) {
      return res.status(200).json(result);
    }
    return res.status(result.delivered ? 200 : 502).json(result);
  });

  // --- Public Form Notification Endpoints (Rate-limited + Signed Form Token + Cooldown + Validated) ---
  app.post('/api/notify/booking', publicFormLimiter, requireValidFormToken, recipientEmailCooldown, async (req, res) => {
    const body = req.body || {};

    const fullName = typeof body.fullName === 'string' ? body.fullName.trim() : '';
    const email = typeof body.email === 'string' ? body.email.trim() : '';
    const phone = typeof body.phone === 'string' ? body.phone.trim() : '';
    const service = typeof body.service === 'string' ? body.service.trim() : '';
    const eventDate = typeof body.eventDate === 'string' ? body.eventDate.trim() : '';
    const preferredTime = typeof body.preferredTime === 'string' ? body.preferredTime.trim() : '';
    const location = typeof body.location === 'string' ? body.location.trim() : '';
    const budget = typeof body.budget === 'string' ? body.budget.trim() : '';
    const details = typeof body.details === 'string' ? body.details.trim() : '';

    if (
      fullName.length < FIELD_LIMITS.fullNameMin ||
      fullName.length > FIELD_LIMITS.fullNameMax ||
      !isValidEmail(email) ||
      phone.length < FIELD_LIMITS.phoneMin ||
      service.length < FIELD_LIMITS.serviceMin ||
      !eventDate ||
      location.length < FIELD_LIMITS.locationMin
    ) {
      return res.status(400).json({ error: 'Invalid booking notification payload.' });
    }

    const { settings } = await getPublicCmsForSeo();
    const company = settings.companyName || 'Amani Studio';
    const status = getEmailProviderStatus();
    const businessEmail = status.smtpUser || BUSINESS_EMAIL_FALLBACK;
    const replyToEmail = isValidEmail(settings.contactEmail) ? settings.contactEmail : businessEmail;

    if (!status.configured) {
      return res.json({
        configured: false,
        adminDelivered: false,
        customerDelivered: false,
        reason: status.reason,
      });
    }

    let adminDelivered = false;
    let customerDelivered = false;
    let lastError: string | undefined;

    const adminRecipient = isValidEmail(settings.adminNotifyEmail)
      ? settings.adminNotifyEmail.trim()
      : OWNER_EMAIL;

    if (settings.notifyOnNewBooking !== false) {
      const adminRes = await sendTransactionalEmail({
        to: adminRecipient,
        replyTo: email,
        subject: `${company} — New Booking Request: ${service} (${fullName})`,
        text: `New Booking Request (Pending Approval)\nClient: ${fullName}\nEmail: ${email}\nPhone: ${phone}\nService: ${service}\nDate: ${eventDate} ${preferredTime}\nLocation: ${location}\nBudget: ${budget || 'Not specified'}\nDetails: ${details || 'None'}`,
        html: wrapEmailTemplate(
          'New Booking Request (Pending)',
          `<p>A new production booking request has been submitted through the ${escapeHtml(company)} website.</p>
           <table style="width:100%;border-collapse:collapse;font-size:14px;border:1px solid #E4E0D8;">
             <tr><td style="padding:8px 12px;border-bottom:1px solid #E4E0D8;color:#78716C;">Client</td><td style="padding:8px 12px;border-bottom:1px solid #E4E0D8;font-weight:600;">${escapeHtml(fullName)}</td></tr>
             <tr><td style="padding:8px 12px;border-bottom:1px solid #E4E0D8;color:#78716C;">Email</td><td style="padding:8px 12px;border-bottom:1px solid #E4E0D8;">${escapeHtml(email)}</td></tr>
             <tr><td style="padding:8px 12px;border-bottom:1px solid #E4E0D8;color:#78716C;">Phone</td><td style="padding:8px 12px;border-bottom:1px solid #E4E0D8;">${escapeHtml(phone)}</td></tr>
             <tr><td style="padding:8px 12px;border-bottom:1px solid #E4E0D8;color:#78716C;">Service</td><td style="padding:8px 12px;border-bottom:1px solid #E4E0D8;">${escapeHtml(service)}</td></tr>
             <tr><td style="padding:8px 12px;border-bottom:1px solid #E4E0D8;color:#78716C;">Date &amp; Time</td><td style="padding:8px 12px;border-bottom:1px solid #E4E0D8;">${escapeHtml(eventDate)} ${escapeHtml(preferredTime)}</td></tr>
             <tr><td style="padding:8px 12px;border-bottom:1px solid #E4E0D8;color:#78716C;">Location</td><td style="padding:8px 12px;border-bottom:1px solid #E4E0D8;">${escapeHtml(location)}</td></tr>
             <tr><td style="padding:8px 12px;color:#78716C;">Budget</td><td style="padding:8px 12px;">${escapeHtml(budget || 'Not specified')}</td></tr>
           </table>
           <p style="margin-top:16px;"><strong>Project Details:</strong><br/>${escapeHtml(details || 'None provided')}</p>`,
          company,
          replyToEmail
        ),
      });
      adminDelivered = adminRes.delivered;
      if (!adminRes.delivered && adminRes.reason) {
        lastError = adminRes.reason;
      }
    }

    if (settings.sendCustomerAckEmail !== false) {
      const custRes = await sendTransactionalEmail({
        to: email,
        replyTo: replyToEmail,
        subject: `${company} — We Received Your Booking Request`,
        text: `Hello ${fullName},\n\nThank you for requesting ${service} with ${company} for ${eventDate}. Your request is currently Pending review by our production coordinator, who will confirm crew and studio availability shortly.\n\nWarm regards,\n${company}`,
        html: wrapEmailTemplate(
          'Booking Request Received',
          `<p>Hello ${escapeHtml(fullName)},</p>
           <p>Thank you for contacting <strong>${escapeHtml(company)}</strong> regarding <strong>${escapeHtml(service)}</strong> on <strong>${escapeHtml(eventDate)}</strong>.</p>
           <p>Your request is currently marked as <strong>Pending</strong> while our production coordinator verifies crew, equipment, and studio availability. You will receive an official confirmation email once approved.</p>`,
          company,
          replyToEmail
        ),
      });
      customerDelivered = custRes.delivered;
      if (!custRes.delivered && custRes.reason) {
        lastError = custRes.reason;
      }
    }

    return res.json({
      configured: true,
      adminDelivered,
      customerDelivered,
      ...(lastError ? { reason: lastError } : {}),
    });
  });

  app.post('/api/notify/contact', publicFormLimiter, requireValidFormToken, recipientEmailCooldown, async (req, res) => {
    const body = req.body || {};
    const fullName = typeof body.fullName === 'string' ? body.fullName.trim() : '';
    const email = typeof body.email === 'string' ? body.email.trim() : '';
    const phone = typeof body.phone === 'string' ? body.phone.trim() : '';
    const subject = typeof body.subject === 'string' ? body.subject.trim() : '';
    const message = typeof body.message === 'string' ? body.message.trim() : '';

    if (fullName.length < 2 || !isValidEmail(email) || subject.length < 2 || message.length < 5) {
      return res.status(400).json({ error: 'Invalid contact inquiry payload.' });
    }

    const status = getEmailProviderStatus();
    if (!status.configured) {
      return res.json({ configured: false, delivered: false, reason: status.reason });
    }

    const { settings } = await getPublicCmsForSeo();
    const company = settings.companyName || 'Amani Studio';
    const businessEmail = status.smtpUser || BUSINESS_EMAIL_FALLBACK;
    const replyToEmail = isValidEmail(settings.contactEmail) ? settings.contactEmail : businessEmail;
    const adminRecipient = isValidEmail(settings.adminNotifyEmail)
      ? settings.adminNotifyEmail.trim()
      : businessEmail;

    const emailRes = await sendTransactionalEmail({
      to: adminRecipient,
      replyTo: email,
      subject: `${company} — Contact Inquiry: ${subject}`,
      text: `From: ${fullName} <${email}>\nPhone: ${phone || 'Not provided'}\nSubject: ${subject}\n\n${message}`,
      html: wrapEmailTemplate(
        'New Contact Inquiry',
        `<p><strong>From:</strong> ${escapeHtml(fullName)} (${escapeHtml(email)})</p>
         ${phone ? `<p><strong>Phone:</strong> ${escapeHtml(phone)}</p>` : ''}
         <p><strong>Subject:</strong> ${escapeHtml(subject)}</p>
         <div style="background:#F8F7F4;padding:14px 16px;border:1px solid #E4E0D8;white-space:pre-wrap;">${escapeHtml(message)}</div>`,
        company,
        replyToEmail
      ),
    });

    return res.json({
      configured: true,
      delivered: emailRes.delivered,
      ...(emailRes.reason ? { reason: emailRes.reason } : {}),
    });
  });

  app.post('/api/notify/newsletter', publicFormLimiter, requireValidFormToken, recipientEmailCooldown, async (req, res) => {
    const body = req.body || {};

    const email = typeof body.email === 'string' ? body.email.trim() : '';
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const consent = body.consent === true;

    if (!isValidEmail(email) || !consent) {
      return res.status(400).json({ error: 'Valid email address and subscription consent are required.' });
    }

    const status = getEmailProviderStatus();
    if (!status.configured) {
      return res.json({
        configured: false,
        subscriberDelivered: false,
        adminDelivered: false,
        reason: status.reason,
      });
    }

    const { settings } = await getPublicCmsForSeo();
    const company = settings.companyName || 'Amani Studio';
    const businessEmail = status.smtpUser || BUSINESS_EMAIL_FALLBACK;
    const replyToEmail = isValidEmail(settings.contactEmail) ? settings.contactEmail : businessEmail;
    const adminRecipient = isValidEmail(settings.adminNotifyEmail)
      ? settings.adminNotifyEmail.trim()
      : businessEmail;

    const greetingName = name || 'Creative Partner';

    const subscriberRes = await sendTransactionalEmail({
      to: email,
      replyTo: replyToEmail,
      subject: `${company} — Newsletter Subscription Confirmed`,
      text: `Hello ${greetingName},\n\nThank you for subscribing to ${company} Studio Dispatches. You will receive occasional production updates, behind-the-scenes showcases, and seasonal studio offers.\n\nWarm regards,\n${company}`,
      html: wrapEmailTemplate(
        'Welcome to Studio Dispatches',
        `<p>Hello ${escapeHtml(greetingName)},</p>
         <p>Thank you for subscribing to <strong>${escapeHtml(company)}</strong> updates. You are now on our list for seasonal production offers, new studio capabilities, and project highlights.</p>`,
        company,
        replyToEmail
      ),
    });

    const adminRes = await sendTransactionalEmail({
      to: adminRecipient,
      replyTo: email,
      subject: `${company} — New Newsletter Subscriber`,
      text: `A new subscriber joined the ${company} mailing list.\nEmail: ${email}\nName: ${name || 'Not provided'}`,
      html: wrapEmailTemplate(
        'New Newsletter Subscriber',
        `<p>A visitor subscribed to ${escapeHtml(company)} updates.</p>
         <p><strong>Email:</strong> ${escapeHtml(email)}<br/><strong>Name:</strong> ${escapeHtml(name || 'Not provided')}</p>`,
        company,
        replyToEmail
      ),
    });

    return res.json({
      configured: true,
      subscriberDelivered: subscriberRes.delivered,
      adminDelivered: adminRes.delivered,
      ...(subscriberRes.reason || adminRes.reason
        ? { reason: subscriberRes.reason || adminRes.reason }
        : {}),
    });
  });

  app.post('/api/notify/order', publicFormLimiter, requireValidFormToken, recipientEmailCooldown, async (req, res) => {
    const body = req.body || {};
    const customerName = typeof body.customerName === 'string' ? body.customerName.trim() : '';
    const email = typeof body.email === 'string' ? body.email.trim() : '';
    const phone = typeof body.phone === 'string' ? body.phone.trim() : '';
    const fulfillmentMethod =
      body.fulfillmentMethod === 'Delivery' || body.fulfillmentMethod === 'Studio Pickup'
        ? body.fulfillmentMethod
        : null;
    const deliveryAddress =
      typeof body.deliveryAddress === 'string' ? body.deliveryAddress.trim().slice(0, 300) : '';
    const notes = typeof body.notes === 'string' ? body.notes.trim().slice(0, 1000) : '';
    const rawItems = Array.isArray(body.items) ? body.items : [];
    const totalAmount = Number(body.totalAmount);

    if (
      customerName.length < FIELD_LIMITS.fullNameMin ||
      customerName.length > FIELD_LIMITS.fullNameMax ||
      !isValidEmail(email) ||
      phone.length < FIELD_LIMITS.phoneMin ||
      !fulfillmentMethod ||
      rawItems.length < 1 ||
      rawItems.length > 25 ||
      !Number.isFinite(totalAmount) ||
      totalAmount < 0 ||
      totalAmount > MAX_PRICE_VALUE
    ) {
      return res.status(400).json({ error: 'Invalid equipment order payload.' });
    }

    const items: Array<{ name: string; quantity: number; unitPrice: number }> = rawItems.map(
      (item: unknown) => {
        const rec = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
        return {
          name: typeof rec.name === 'string' ? rec.name.trim().slice(0, 140) : 'Equipment Item',
          quantity: Math.max(1, Math.min(100, Number(rec.quantity) || 1)),
          unitPrice: Math.max(0, Math.min(MAX_PRICE_VALUE, Number(rec.unitPrice) || 0)),
        };
      }
    );

    const status = getEmailProviderStatus();
    if (!status.configured) {
      return res.json({
        configured: false,
        adminDelivered: false,
        customerDelivered: false,
        reason: status.reason,
      });
    }

    const { settings } = await getPublicCmsForSeo();
    const company = settings.companyName || 'Amani Studio';
    const businessEmail = status.smtpUser || BUSINESS_EMAIL_FALLBACK;
    const replyToEmail = isValidEmail(settings.contactEmail) ? settings.contactEmail : businessEmail;
    const adminRecipient = isValidEmail(settings.adminNotifyEmail)
      ? settings.adminNotifyEmail.trim()
      : businessEmail;
    const currency = settings.currencySymbol || settings.currencyCode || 'RWF';
    const itemLines = items
      .map((i) => `${i.quantity}x ${i.name} (${currency} ${(i.unitPrice * i.quantity).toLocaleString('en-US')})`)
      .join('\n');
    const itemRowsHtml = items
      .map(
        (i) =>
          `<tr><td style="padding:8px 12px;border-bottom:1px solid #E4E0D8;">${escapeHtml(i.name)} &times; ${i.quantity}</td><td style="padding:8px 12px;border-bottom:1px solid #E4E0D8;text-align:right;">${escapeHtml(currency)} ${(i.unitPrice * i.quantity).toLocaleString('en-US')}</td></tr>`
      )
      .join('');

    let adminDelivered = false;
    let customerDelivered = false;
    let lastError: string | undefined;

    const adminRes = await sendTransactionalEmail({
      to: adminRecipient,
      replyTo: email,
      subject: `${company} — New Equipment Order from ${customerName}`,
      text: `New Equipment Order Request\nCustomer: ${customerName}\nEmail: ${email}\nPhone: ${phone}\nFulfillment: ${fulfillmentMethod}\n${deliveryAddress ? `Address: ${deliveryAddress}\n` : ''}\nItems:\n${itemLines}\n\nTotal: ${currency} ${totalAmount.toLocaleString('en-US')}\nNotes: ${notes || 'None'}`,
      html: wrapEmailTemplate(
        'New Equipment Order Request',
        `<p>A new studio equipment order has been placed on ${escapeHtml(company)}.</p>
         <p><strong>Customer:</strong> ${escapeHtml(customerName)} (${escapeHtml(email)}, ${escapeHtml(phone)})<br/>
         <strong>Fulfillment:</strong> ${escapeHtml(fulfillmentMethod)}${deliveryAddress ? ` — ${escapeHtml(deliveryAddress)}` : ''}</p>
         <table style="width:100%;border-collapse:collapse;font-size:14px;border:1px solid #E4E0D8;">${itemRowsHtml}
           <tr><td style="padding:10px 12px;font-weight:700;">Total</td><td style="padding:10px 12px;text-align:right;font-weight:700;">${escapeHtml(currency)} ${totalAmount.toLocaleString('en-US')}</td></tr>
         </table>
         ${notes ? `<p style="margin-top:14px;"><strong>Customer Notes:</strong><br/>${escapeHtml(notes)}</p>` : ''}`,
        company,
        replyToEmail
      ),
    });
    adminDelivered = adminRes.delivered;
    if (!adminRes.delivered && adminRes.reason) lastError = adminRes.reason;

    if (settings.sendCustomerAckEmail !== false) {
      const custRes = await sendTransactionalEmail({
        to: email,
        replyTo: replyToEmail,
        subject: `${company} — Equipment Order Received`,
        text: `Hello ${customerName},\n\nThank you for your equipment order with ${company}.\n\nItems:\n${itemLines}\nTotal: ${currency} ${totalAmount.toLocaleString('en-US')}\nFulfillment: ${fulfillmentMethod}\n\nOur team will verify stock availability and contact you shortly to finalize pickup or delivery.`,
        html: wrapEmailTemplate(
          'Equipment Order Received',
          `<p>Hello ${escapeHtml(customerName)},</p>
           <p>Thank you for placing an equipment order with <strong>${escapeHtml(company)}</strong>. Our team is confirming stock availability and will reach out shortly to finalize <strong>${escapeHtml(fulfillmentMethod)}</strong>.</p>
           <table style="width:100%;border-collapse:collapse;font-size:14px;border:1px solid #E4E0D8;">${itemRowsHtml}
             <tr><td style="padding:10px 12px;font-weight:700;">Total</td><td style="padding:10px 12px;text-align:right;font-weight:700;">${escapeHtml(currency)} ${totalAmount.toLocaleString('en-US')}</td></tr>
           </table>`,
          company,
          replyToEmail
        ),
      });
      customerDelivered = custRes.delivered;
      if (!custRes.delivered && custRes.reason) lastError = custRes.reason;
    }

    return res.json({
      configured: true,
      adminDelivered,
      customerDelivered,
      ...(lastError ? { reason: lastError } : {}),
    });
  });

  // --- Vite Dev Middleware or Production Static + SSR Metadata Injection ---
  const isProd = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(process.cwd(), 'dist');

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'custom',
    });
    app.use(vite.middlewares);

    app.use('*', async (req, res, next) => {
      if (req.originalUrl.startsWith('/api/')) return next();
      try {
        const rawHtml = fs.readFileSync(path.resolve(process.cwd(), 'index.html'), 'utf-8');
        const transformed = await vite.transformIndexHtml(req.originalUrl, rawHtml);
        const { settings, services } = await getPublicCmsForSeo();
        const { html, statusCode } = buildSeoHtmlInjection(
          transformed,
          req.originalUrl,
          getOriginUrl(req),
          settings,
          services
        );
        return res.status(statusCode).set({ 'Content-Type': 'text/html' }).end(html);
      } catch (err) {
        vite.ssrFixStacktrace(err as Error);
        return next(err);
      }
    });
  } else {
    app.use(
      express.static(distDir, {
        index: false,
        maxAge: '7d',
      })
    );

    app.use('*', async (req, res) => {
      try {
        const rawHtml = fs.readFileSync(path.join(distDir, 'index.html'), 'utf-8');
        const { settings, services } = await getPublicCmsForSeo();
        const { html, statusCode } = buildSeoHtmlInjection(
          rawHtml,
          req.originalUrl,
          getOriginUrl(req),
          settings,
          services
        );
        return res.status(statusCode).set({ 'Content-Type': 'text/html' }).end(html);
      } catch {
        return res.status(500).send('Application build missing. Run npm run build first.');
      }
    });
  }

  function resolveListenPort(): number {
    for (let i = 0; i < process.argv.length; i += 1) {
      const arg = process.argv[i];
      if (arg === '--port' && process.argv[i + 1]) {
        const parsed = Number(process.argv[i + 1]);
        if (Number.isInteger(parsed) && parsed > 0 && parsed <= 65535) return parsed;
      } else if (arg.startsWith('--port=')) {
        const parsed = Number(arg.slice(7));
        if (Number.isInteger(parsed) && parsed > 0 && parsed <= 65535) return parsed;
      }
    }
    const envPort = Number(process.env.PORT || 3000);
    return Number.isInteger(envPort) && envPort > 0 && envPort <= 65535 ? envPort : 3000;
  }

  const PORT = resolveListenPort();
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Amani Studio server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
