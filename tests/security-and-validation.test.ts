import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import type { NextFunction, Request, Response } from 'express';
import { DEFAULT_SERVICES, DEFAULT_SITE_SETTINGS } from '../src/lib/seedData.ts';
import {
  ALLOWED_IMAGE_MIME_TYPES,
  BOOKING_SERVICES,
  clampString,
  isValidEmail,
  sanitizeHeaderValue,
} from '../src/lib/validation.ts';
import { createEmailCooldownLimiter, createRateLimiter } from '../src/server/rateLimit.ts';
import { escapeAttr, isSafeSeoAssetUrl } from '../src/server/seo.ts';
import {
  buildRobotsTxt,
  collectSitemapEntries,
  escapeXml,
  generateSitemapXml,
  normalizeOriginUrl,
} from '../src/server/sitemap.ts';
import {
  extractYouTubeVideoId,
  getYouTubeEmbedUrl,
  getYouTubeThumbnailUrl,
  isYouTubeUrl,
  normalizeYouTubeWatchUrl,
} from '../src/lib/youtube.ts';
import {
  buildR2ObjectKey,
  buildR2PublicUrl,
  getR2Status,
  isSafeR2Key,
  validateMediaBufferMagicBytes,
} from '../src/server/r2.ts';
import {
  SUPPORTED_LANGUAGES,
  buildGoogTransCookieValue,
  getLanguageOption,
  isSupportedLanguageCode,
  parseGoogTransCookie,
} from '../src/lib/translate.ts';
import {
  buildHostingerMediaRelativePath,
  checkHostingerDirectoryWritable,
  deleteHostingerUploadedImage,
  getHostingerMediaConfig,
  getHostingerStorageStatus,
  resolveConfinedUploadPath,
  saveHostingerUploadedImage,
  validateHostingerImageMagicBytes,
} from '../src/server/hostingerMedia.ts';
import { getSmtpConfigFromEnv, sanitizeSmtpError } from '../src/server/email.ts';

function createMockRes() {
  const headers: Record<string, string> = {};
  let statusCode = 200;
  let body: unknown = null;

  const res = {
    setHeader(name: string, val: string) {
      headers[name.toLowerCase()] = val;
      return res;
    },
    status(code: number) {
      statusCode = code;
      return res;
    },
    json(payload: unknown) {
      body = payload;
      return res;
    },
  } as unknown as Response;

  return {
    res,
    getStatus: () => statusCode,
    getHeaders: () => headers,
    getBody: () => body,
  };
}

test('ALLOWED_IMAGE_MIME_TYPES excludes image/svg+xml', () => {
  assert.equal(ALLOWED_IMAGE_MIME_TYPES.includes('image/svg+xml'), false);
  assert.equal(ALLOWED_IMAGE_MIME_TYPES.includes('image/jpeg'), true);
  assert.equal(ALLOWED_IMAGE_MIME_TYPES.includes('image/png'), true);
  assert.equal(ALLOWED_IMAGE_MIME_TYPES.includes('image/webp'), true);
});

test('isValidEmail & clampString enforce bounds and format', () => {
  assert.equal(isValidEmail('client@example.com'), true);
  assert.equal(isValidEmail('bad-email'), false);
  assert.equal(isValidEmail('user@localhost'), false);
  assert.equal(clampString('   abcdef   ', 4), 'abcd');
});

test('sanitizeHeaderValue neutralizes CRLF and control character injection', () => {
  const malicious = 'Subject Line\r\nBcc: attacker@evil.com\n\u0000X-Injected: yes';
  const cleaned = sanitizeHeaderValue(malicious, 180);
  assert.equal(/[\r\n\u0000]/.test(cleaned), false);
  assert.equal(cleaned, 'Subject Line Bcc: attacker@evil.com X-Injected: yes');
});

test('escapeAttr strips control chars and escapes attribute delimiters', () => {
  const dirty = 'Hello "World"\r\n<script>alert(1)</script> & test';
  const escaped = escapeAttr(dirty);
  assert.equal(/[\r\n]/.test(escaped), false);
  assert.equal(escaped.includes('"'), false);
  assert.equal(escaped.includes('<script>'), false);
  assert.ok(escaped.includes('&quot;World&quot;'));
  assert.ok(escaped.includes('&lt;script&gt;'));
});

test('isSafeSeoAssetUrl blocks SVG, javascript:, and data: URIs while allowing safe raster assets', () => {
  assert.equal(isSafeSeoAssetUrl('https://cdn.example.com/logo.png'), true);
  assert.equal(isSafeSeoAssetUrl('/uploads/branding/logo.webp'), true);
  assert.equal(isSafeSeoAssetUrl('https://cdn.example.com/logo.svg'), false);
  assert.equal(isSafeSeoAssetUrl('https://cdn.example.com/logo.svgz?v=1'), false);
  assert.equal(isSafeSeoAssetUrl('data:image/svg+xml;base64,PHN2Zz4='), false);
  assert.equal(isSafeSeoAssetUrl('data:image/png;base64,AAAA'), false);
  assert.equal(isSafeSeoAssetUrl('javascript:alert(1)'), false);
  assert.equal(isSafeSeoAssetUrl(''), false);
});

test('createRateLimiter keys by req.ip (ignoring spoofed x-forwarded-for) and enforces 429', () => {
  const limiter = createRateLimiter({ windowMs: 60_000, max: 2, keyPrefix: 'test_ip' });

  for (let i = 0; i < 2; i += 1) {
    let nextCalled = false;
    const req = {
      ip: '198.51.100.10',
      headers: { 'x-forwarded-for': `203.0.113.${i + 1}` },
      socket: { remoteAddress: '198.51.100.10' },
    } as unknown as Request;
    const mock = createMockRes();
    limiter(req, mock.res, (() => {
      nextCalled = true;
    }) as NextFunction);
    assert.equal(nextCalled, true);
  }

  // 3rd request from same req.ip with different spoofed x-forwarded-for must still hit 429
  let blockedNextCalled = false;
  const thirdReq = {
    ip: '198.51.100.10',
    headers: { 'x-forwarded-for': '203.0.113.99' },
    socket: { remoteAddress: '198.51.100.10' },
  } as unknown as Request;
  const thirdMock = createMockRes();
  limiter(thirdReq, thirdMock.res, (() => {
    blockedNextCalled = true;
  }) as NextFunction);

  assert.equal(blockedNextCalled, false);
  assert.equal(thirdMock.getStatus(), 429);
  assert.ok(Number(thirdMock.getHeaders()['retry-after']) >= 1);
});

test('createEmailCooldownLimiter throttles repeated emails per window', () => {
  const cooldown = createEmailCooldownLimiter({
    windowMs: 60_000,
    max: 1,
    keyPrefix: 'test_email',
    extractEmail: (req) => String((req.body as { email?: string })?.email || ''),
  });

  let firstNext = false;
  cooldown(
    { body: { email: 'Visitor@Example.com' } } as Request,
    createMockRes().res,
    (() => {
      firstNext = true;
    }) as NextFunction
  );
  assert.equal(firstNext, true);

  let secondNext = false;
  const secondMock = createMockRes();
  cooldown(
    { body: { email: 'visitor@example.com' } } as Request,
    secondMock.res,
    (() => {
      secondNext = true;
    }) as NextFunction
  );
  assert.equal(secondNext, false);
  assert.equal(secondMock.getStatus(), 429);
});

test('firestore.rules & storage.rules enforce 3-tier RBAC, PII isolation, and SVG exclusion', () => {
  const rootDir = path.resolve(import.meta.dirname, '..');
  const firestoreRules = fs.readFileSync(path.join(rootDir, 'firestore.rules'), 'utf8');
  const storageRules = fs.readFileSync(path.join(rootDir, 'storage.rules'), 'utf8');

  assert.ok(firestoreRules.includes('function isOwner()'));
  assert.ok(firestoreRules.includes('function isAdminOrOwner()'));
  assert.ok(firestoreRules.includes('function isStaffEditor()'));
  assert.equal(firestoreRules.includes('image/svg+xml'), false);

  // PII collections restricted to isAdminOrOwner() for reads/writes/deletes
  assert.match(
    firestoreRules,
    /match \/bookings\/\{bookingId\}[\s\S]*allow get: if isValidId\(bookingId\) && isAdminOrOwner\(\);[\s\S]*allow list: if isAdminOrOwner\(\);[\s\S]*allow update:[\s\S]*isAdminOrOwner\(\)[\s\S]*allow delete: if isValidId\(bookingId\) && isAdminOrOwner\(\);/
  );
  assert.match(
    firestoreRules,
    /match \/product_orders\/\{orderId\}[\s\S]*allow get: if isValidId\(orderId\) && isAdminOrOwner\(\);[\s\S]*allow list: if isAdminOrOwner\(\);[\s\S]*allow update:[\s\S]*isAdminOrOwner\(\)[\s\S]*allow delete: if isValidId\(orderId\) && isAdminOrOwner\(\);/
  );
  assert.match(
    firestoreRules,
    /match \/contact_messages\/\{messageId\}[\s\S]*allow get: if isValidId\(messageId\) && isAdminOrOwner\(\);[\s\S]*allow list: if isAdminOrOwner\(\);[\s\S]*allow update:[\s\S]*isAdminOrOwner\(\)[\s\S]*allow delete: if isValidId\(messageId\) && isAdminOrOwner\(\);/
  );
  assert.match(
    firestoreRules,
    /match \/newsletter_subscribers\/\{subscriberId\}[\s\S]*allow get: if isValidId\(subscriberId\) && isAdminOrOwner\(\);[\s\S]*allow list: if isAdminOrOwner\(\);[\s\S]*allow update: if false;[\s\S]*allow delete: if isValidId\(subscriberId\) && isAdminOrOwner\(\);/
  );

  // Storage rules use exact named database path, exclude SVG, and support thumbnails
  assert.ok(storageRules.includes('/databases/ai-studio-gemini-429ea3a8-71ad-43af-b446-c53c480d6d54/documents/admin_emails/'));
  assert.equal(storageRules.includes('svg'), false);
  assert.ok(storageRules.includes('/amani-studio/media/{category}/thumbnails/{fileName}'));

  // Service YouTube episode links guard
  assert.ok(firestoreRules.includes('function isValidServiceVideo(video)'));
  assert.ok(firestoreRules.includes("'youtubeVideos'"));

  // Storage providers, admin_emails validation helper, and YouTube/Gallery published controls
  assert.ok(firestoreRules.includes("'hostinger-storage'"));
  assert.ok(firestoreRules.includes("'cloudflare-r2'"));
  assert.ok(firestoreRules.includes('function isValidEmailId(emailId)'));
  assert.ok(firestoreRules.includes("'published'"));
});

test('sitemap utility generates valid XML with dynamic routes, excludes unpublished & admin paths, and escapes XML', () => {
  assert.equal(normalizeOriginUrl('https://amanistudio.rw/'), 'https://amanistudio.rw');
  assert.equal(normalizeOriginUrl('javascript:alert(1)'), 'http://localhost:3000');
  assert.equal(escapeXml('A&B <test> "1" \'2\''), 'A&amp;B &lt;test&gt; &quot;1&quot; &apos;2&apos;');

  const services = [
    ...DEFAULT_SERVICES.slice(0, 2),
    {
      ...DEFAULT_SERVICES[2],
      slug: 'draft-hidden-service',
      published: false,
    },
    {
      ...DEFAULT_SERVICES[0],
      id: 'dup_slug_test',
      slug: DEFAULT_SERVICES[0].slug,
      published: true,
    },
    {
      ...DEFAULT_SERVICES[3],
      id: 'svc_xml_escape',
      slug: 'photo&video',
      title: 'Photo & "Cinema" <Live>',
      imageUrl: 'https://cdn.example.com/pic.jpg?a=1&b=2',
      published: true,
    },
  ];

  const entries = collectSitemapEntries({
    origin: 'https://amanistudio.rw/',
    services,
    settings: {
      ...DEFAULT_SITE_SETTINGS,
      navLinks: [
        ...DEFAULT_SITE_SETTINGS.navLinks,
        { id: 'n_admin', label: 'Admin', href: '/admin', visible: true },
      ],
    },
    now: new Date('2026-11-25T00:00:00Z'),
  });

  const locs = entries.map((e) => e.loc);
  assert.ok(locs.includes('https://amanistudio.rw/'));
  assert.ok(locs.includes('https://amanistudio.rw/privacy'));
  assert.ok(locs.includes('https://amanistudio.rw/terms'));
  assert.ok(locs.includes(`https://amanistudio.rw/services/${encodeURIComponent(DEFAULT_SERVICES[0].slug)}`));
  assert.equal(locs.includes('https://amanistudio.rw/services/draft-hidden-service'), false);
  assert.equal(locs.includes('https://amanistudio.rw/admin'), false);
  assert.equal(new Set(locs).size, locs.length);

  const xml = generateSitemapXml({
    origin: 'https://amanistudio.rw',
    services,
    settings: DEFAULT_SITE_SETTINGS,
    now: new Date('2026-11-25T00:00:00Z'),
  });

  assert.ok(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>'));
  assert.ok(xml.includes('http://www.sitemaps.org/schemas/sitemap/0.9'));
  assert.ok(xml.includes('<image:title>Photo &amp; &quot;Cinema&quot; &lt;Live&gt;</image:title>'));
  assert.ok(xml.includes('<image:loc>https://cdn.example.com/pic.jpg?a=1&amp;b=2</image:loc>'));

  const robots = buildRobotsTxt('https://amanistudio.rw/');
  assert.ok(robots.includes('Disallow: /admin'));
  assert.ok(robots.includes('Disallow: /api/'));
  assert.ok(robots.includes('Sitemap: https://amanistudio.rw/sitemap.xml'));
});

test('youtube helpers validate official YouTube URLs, reject unsafe hosts, and build privacy-enhanced embeds', () => {
  assert.equal(extractYouTubeVideoId('https://www.youtube.com/watch?v=dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  assert.equal(extractYouTubeVideoId('https://youtu.be/dQw4w9WgXcQ?t=42'), 'dQw4w9WgXcQ');
  assert.equal(extractYouTubeVideoId('https://www.youtube.com/shorts/abcDEF12345'), 'abcDEF12345');
  assert.equal(extractYouTubeVideoId('https://www.youtube.com/live/xyz_987-654?feature=share'), 'xyz_987-654');
  assert.equal(extractYouTubeVideoId('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ'), 'dQw4w9WgXcQ');

  assert.equal(isYouTubeUrl('https://youtu.be/dQw4w9WgXcQ'), true);
  assert.equal(
    normalizeYouTubeWatchUrl('https://youtu.be/dQw4w9WgXcQ?si=123'),
    'https://www.youtube.com/watch?v=dQw4w9WgXcQ'
  );
  assert.equal(
    getYouTubeEmbedUrl('https://youtu.be/dQw4w9WgXcQ', { autoplay: true }),
    'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0&modestbranding=1&playsinline=1&autoplay=1'
  );
  assert.equal(
    getYouTubeThumbnailUrl('https://youtu.be/dQw4w9WgXcQ'),
    'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg'
  );

  // Unsafe or malformed inputs must be rejected
  assert.equal(extractYouTubeVideoId('javascript:alert(1)'), null);
  assert.equal(extractYouTubeVideoId('https://evil.com/watch?v=dQw4w9WgXcQ'), null);
  assert.equal(extractYouTubeVideoId('https://youtube.com.evil.com/watch?v=dQw4w9WgXcQ'), null);
  assert.equal(extractYouTubeVideoId('https://www.youtube.com/watch?v=short'), null);
  assert.equal(isYouTubeUrl('/uploads/gallery/reel.mp4'), false);
  assert.equal(getYouTubeEmbedUrl('https://evil.com/watch?v=dQw4w9WgXcQ'), null);
});

test('Cloudflare R2 key builders, public URLs, env status, and magic-byte validators enforce safety', () => {
  const key = buildR2ObjectKey('Weddings & Events', '../hero shot!!.webp', {
    uniquePrefix: '1700000_abcd',
  });
  assert.equal(key, 'amani-studio/media/weddings-events/1700000_abcd_hero_shot_.webp');
  assert.equal(isSafeR2Key(key), true);

  const thumbKey = buildR2ObjectKey('Branding', 'logo.png', {
    isThumbnail: true,
    uniquePrefix: '1700000_thumb',
  });
  assert.equal(thumbKey, 'amani-studio/media/branding/thumbnails/1700000_thumb_logo.png');
  assert.equal(isSafeR2Key(thumbKey), true);

  assert.equal(isSafeR2Key('../etc/passwd'), false);
  assert.equal(isSafeR2Key('amani-studio/../secret.jpg'), false);
  assert.equal(isSafeR2Key('/amani-studio/media/test.jpg'), false);
  assert.equal(isSafeR2Key('other-bucket/test.jpg'), false);

  assert.equal(
    buildR2PublicUrl(key, 'https://media.amanistudio.rw/'),
    'https://media.amanistudio.rw/amani-studio/media/weddings-events/1700000_abcd_hero_shot_.webp'
  );

  // Magic-byte validation rejects spoofed payloads and SVG
  const validPng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
  const validJpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46]);
  const validWebp = Buffer.concat([
    Buffer.from('RIFF', 'ascii'),
    Buffer.from([0x00, 0x00, 0x00, 0x00]),
    Buffer.from('WEBP', 'ascii'),
  ]);
  const spoofedHtml = Buffer.from('<html><script>alert(1)</script></html>', 'utf8');

  assert.equal(validateMediaBufferMagicBytes(validPng, 'image/png'), true);
  assert.equal(validateMediaBufferMagicBytes(validJpeg, 'image/jpeg'), true);
  assert.equal(validateMediaBufferMagicBytes(validWebp, 'image/webp'), true);
  assert.equal(validateMediaBufferMagicBytes(spoofedHtml, 'image/jpeg'), false);
  assert.equal(validateMediaBufferMagicBytes(spoofedHtml, 'image/svg+xml'), false);

  // Environment status safely reports unconfigured when R2 vars are absent
  const prevEnv = {
    R2_ACCOUNT_ID: process.env.R2_ACCOUNT_ID,
    R2_ACCESS_KEY_ID: process.env.R2_ACCESS_KEY_ID,
    R2_SECRET_ACCESS_KEY: process.env.R2_SECRET_ACCESS_KEY,
    R2_BUCKET_NAME: process.env.R2_BUCKET_NAME,
    R2_PUBLIC_BASE_URL: process.env.R2_PUBLIC_BASE_URL,
  };
  try {
    delete process.env.R2_ACCOUNT_ID;
    const missingStatus = getR2Status();
    assert.equal(missingStatus.configured, false);
    assert.equal(missingStatus.provider, 'none');
    assert.ok(missingStatus.reason?.includes('R2_ACCOUNT_ID'));
  } finally {
    Object.entries(prevEnv).forEach(([k, v]) => {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    });
  }
});

test('Google Translate utilities validate languages and safely parse googtrans cookies', () => {
  const codes = SUPPORTED_LANGUAGES.map((l) => l.code);
  assert.ok(codes.includes('en'));
  assert.ok(codes.includes('rw'));
  assert.ok(codes.includes('fr'));
  assert.ok(codes.includes('sw'));
  assert.equal(new Set(codes).size, codes.length);

  assert.equal(isSupportedLanguageCode('rw'), true);
  assert.equal(isSupportedLanguageCode('ZH-CN'), true);
  assert.equal(isSupportedLanguageCode('<script>'), false);

  assert.equal(getLanguageOption('fr').nativeLabel, 'Français');
  assert.equal(getLanguageOption('zh-cn').code, 'zh-CN');
  assert.equal(getLanguageOption('invalid').code, 'en');

  assert.equal(parseGoogTransCookie('foo=bar; googtrans=/en/fr; theme=dark'), 'fr');
  assert.equal(parseGoogTransCookie('googtrans=%2Fen%2Frw'), 'rw');
  assert.equal(parseGoogTransCookie('googtrans=/en/evil<script>'), 'en');
  assert.equal(parseGoogTransCookie(''), 'en');

  assert.equal(buildGoogTransCookieValue('fr'), '/en/fr');
  assert.equal(buildGoogTransCookieValue('en'), '/en/en');
  assert.equal(buildGoogTransCookieValue('unknown'), '/en/en');
});

test('Professional AI Content Creation is configured across services catalog, booking options, and sitemap', () => {
  const aiService = DEFAULT_SERVICES.find((s) => s.id === 'svc_ai_content');
  assert.ok(aiService);
  assert.equal(aiService.slug, 'ai-content-creation');
  assert.equal(aiService.title, 'Professional AI Content Creation');
  assert.equal(aiService.published, true);
  assert.ok(aiService.deliverables.length >= 3);
  assert.ok(
    BOOKING_SERVICES.includes('Professional AI content creation')
  );

  const entries = collectSitemapEntries({
    origin: 'https://amanistudio.rw',
    services: DEFAULT_SERVICES,
    settings: DEFAULT_SITE_SETTINGS,
  });
  assert.ok(
    entries.some((e) => e.loc === 'https://amanistudio.rw/services/ai-content-creation')
  );
});

test('Blender camera GLB asset is staged cleanly and normalizer excludes giant studio floor/backdrop planes', async () => {
  const rootDir = path.resolve(import.meta.dirname, '..');
  const glbPath = path.join(rootDir, 'public', 'models', 'amani_camera.glb');
  assert.equal(fs.existsSync(glbPath), true);
  const header = fs.readFileSync(glbPath).subarray(0, 4).toString('ascii');
  assert.equal(header, 'glTF');

  const THREE = await import('three');
  const { normalizeBlenderCameraScene } = await import('../src/lib/webgl.ts');

  const root = new THREE.Group();
  const cameraBody = new THREE.Mesh(
    new THREE.BoxGeometry(2, 1, 1),
    new THREE.MeshStandardMaterial({ color: 0x111111 })
  );
  cameraBody.name = 'Main magnesium chassis | sculpted shell';

  const giantFloor = new THREE.Mesh(
    new THREE.BoxGeometry(200, 0.2, 200),
    new THREE.MeshStandardMaterial({ color: 0x222222 })
  );
  giantFloor.name = 'Infinite studio floor';

  const giantBackdrop = new THREE.Mesh(
    new THREE.BoxGeometry(200, 12, 0.25),
    new THREE.MeshStandardMaterial({ color: 0x222222 })
  );
  giantBackdrop.name = 'Studio backdrop';

  root.add(cameraBody, giantFloor, giantBackdrop);

  const metrics = normalizeBlenderCameraScene(root, { targetWidth: 2.8, enableShadows: true });
  assert.equal(metrics.hiddenBackdropNodes, 2);
  assert.equal(metrics.meshCount, 1);
  assert.equal(giantFloor.visible, false);
  assert.equal(giantBackdrop.visible, false);
  assert.equal(cameraBody.visible, true);
  assert.ok(Math.abs(metrics.size.x - 2) < 0.01);
  assert.ok(Math.abs(metrics.scaleFactor - 1.4) < 0.01);
});

test('Hostinger media storage enforces path confinement, magic bytes, video rejection, and disk persistence', async () => {
  const os = await import('node:os');
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'amani-hostinger-media-'));

  try {
    // Write/read/delete probe confirms directory writability
    const probe = checkHostingerDirectoryWritable(tmpRoot);
    assert.equal(probe.writable, true);

    // Path confinement rejects traversal and absolute escapes
    assert.equal(resolveConfinedUploadPath(tmpRoot, '../secret.jpg'), null);
    assert.equal(resolveConfinedUploadPath(tmpRoot, 'media\\..\\..\\etc\\passwd'), null);
    assert.equal(resolveConfinedUploadPath(tmpRoot, ''), null);
    const validResolved = resolveConfinedUploadPath(tmpRoot, 'media/gallery/test.webp');
    assert.ok(validResolved && validResolved.startsWith(path.resolve(tmpRoot) + path.sep));

    // Relative path builder sanitizes category and filename
    const rel = buildHostingerMediaRelativePath('Events & Galas', '../../my photo!!.webp', {
      uniquePrefix: '1700000_ab12',
    });
    assert.equal(rel, 'media/events-galas/1700000_ab12_my_photo_.webp');

    // Magic-byte validation rejects SVG/HTML spoofing and allows JPEG/PNG/WebP
    const validPng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
    const validWebp = Buffer.concat([
      Buffer.from('RIFF', 'ascii'),
      Buffer.from([0x00, 0x00, 0x00, 0x00]),
      Buffer.from('WEBP', 'ascii'),
    ]);
    const spoofedSvg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>', 'utf8');

    assert.equal(validateHostingerImageMagicBytes(validPng, 'image/png'), true);
    assert.equal(validateHostingerImageMagicBytes(validWebp, 'image/webp'), true);
    assert.equal(validateHostingerImageMagicBytes(spoofedSvg, 'image/png'), false);
    assert.equal(validateHostingerImageMagicBytes(spoofedSvg, 'image/svg+xml'), false);

    // Save & delete photo round-trip
    const saved = await saveHostingerUploadedImage({
      buffer: validWebp,
      contentType: 'image/webp',
      category: 'Gallery',
      filename: 'studio-shot.webp',
      uniquePrefix: 'test_1234',
      storageDir: tmpRoot,
    });
    assert.equal(saved.storageProvider, 'hostinger-storage');
    assert.equal(saved.url, '/uploads/media/gallery/test_1234_studio-shot.webp');
    assert.equal(saved.storagePath, 'uploads/media/gallery/test_1234_studio-shot.webp');
    const savedFilePath = path.join(tmpRoot, 'media/gallery/test_1234_studio-shot.webp');
    assert.equal(fs.existsSync(savedFilePath), true);

    // Reject video uploads to Hostinger disk
    await assert.rejects(
      () =>
        saveHostingerUploadedImage({
          buffer: Buffer.from([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70]),
          contentType: 'video/mp4',
          category: 'Gallery',
          filename: 'reel.mp4',
          storageDir: tmpRoot,
        }),
      /YouTube links/i
    );

    // Delete cleans up stored file
    const deleted = await deleteHostingerUploadedImage(saved.storagePath, tmpRoot);
    assert.equal(deleted, true);
    assert.equal(fs.existsSync(savedFilePath), false);

    // Deployment-managed folder detection warns when MEDIA_STORAGE_DIR points into public_html/hbuilds
    const prevMediaDir = process.env.MEDIA_STORAGE_DIR;
    try {
      process.env.MEDIA_STORAGE_DIR = path.join(tmpRoot, 'public_html', 'uploads');
      const insideManaged = getHostingerMediaConfig();
      assert.equal(insideManaged.explicitlyConfigured, true);
      assert.equal(insideManaged.insideDeploymentDir, true);

      process.env.MEDIA_STORAGE_DIR = tmpRoot;
      const externalCfg = getHostingerMediaConfig();
      assert.equal(externalCfg.explicitlyConfigured, true);
      assert.equal(externalCfg.insideDeploymentDir, false);
      const status = getHostingerStorageStatus(true);
      assert.equal(status.configured, true);
      assert.equal(status.writable, true);
      assert.equal(status.provider, 'hostinger-storage');
      assert.equal(status.persistenceWarning, undefined);
    } finally {
      if (prevMediaDir === undefined) delete process.env.MEDIA_STORAGE_DIR;
      else process.env.MEDIA_STORAGE_DIR = prevMediaDir;
    }
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test('Hostinger SMTP configuration defaults, validation, and secret redaction behave safely', () => {
  const missingPass = getSmtpConfigFromEnv({
    EMAIL_PROVIDER: 'hostinger',
  } as NodeJS.ProcessEnv);
  assert.equal(missingPass.configured, false);
  assert.equal(missingPass.provider, 'none');
  assert.equal(missingPass.smtpHost, 'smtp.hostinger.com');
  assert.equal(missingPass.smtpPort, 465);
  assert.equal(missingPass.smtpSecure, true);
  assert.equal(missingPass.smtpUser, 'bookings@amanistudios.live');
  assert.equal(missingPass.fromAddress, 'Amani Studio <bookings@amanistudios.live>');

  const validHostinger = getSmtpConfigFromEnv({
    EMAIL_PROVIDER: 'hostinger',
    SMTP_PASS: 'super-secret-mailbox-pass',
  } as NodeJS.ProcessEnv);
  assert.equal(validHostinger.configured, true);
  assert.equal(validHostinger.provider, 'hostinger');
  assert.equal(validHostinger.smtpHost, 'smtp.hostinger.com');
  assert.equal(validHostinger.smtpPort, 465);
  assert.equal(validHostinger.smtpSecure, true);

  const validSmtpAlias = getSmtpConfigFromEnv({
    EMAIL_PROVIDER: 'smtp',
    SMTP_HOST: 'smtp.hostinger.com',
    SMTP_PORT: '587',
    SMTP_USER: 'bookings@amanistudios.live',
    SMTP_PASS: 'super-secret-mailbox-pass',
  } as NodeJS.ProcessEnv);
  assert.equal(validSmtpAlias.configured, true);
  assert.equal(validSmtpAlias.provider, 'smtp');
  assert.equal(validSmtpAlias.smtpPort, 587);
  assert.equal(validSmtpAlias.smtpSecure, false);

  const unsupportedProvider = getSmtpConfigFromEnv({
    EMAIL_PROVIDER: 'sendgrid',
    SMTP_PASS: 'super-secret-mailbox-pass',
  } as NodeJS.ProcessEnv);
  assert.equal(unsupportedProvider.configured, false);
  assert.equal(unsupportedProvider.provider, 'none');

  const redacted = sanitizeSmtpError(
    new Error('Auth failed with password super-secret-mailbox-pass at smtp.hostinger.com'),
    'super-secret-mailbox-pass'
  );
  assert.equal(redacted.includes('super-secret-mailbox-pass'), false);
  assert.ok(redacted.includes('[REDACTED]'));
});


