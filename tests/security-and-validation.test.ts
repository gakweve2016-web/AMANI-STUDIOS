import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import type { NextFunction, Request, Response } from 'express';
import { DEFAULT_PRODUCTS, DEFAULT_SERVICES, DEFAULT_SITE_SETTINGS, isBootstrapOwnerEmail } from '../src/lib/seedData.ts';
import {
  ALLOWED_IMAGE_MIME_TYPES,
  BOOKING_SERVICES,
  clampString,
  isValidEmail,
  sanitizeHeaderValue,
} from '../src/lib/validation.ts';
import { createEmailCooldownLimiter, createRateLimiter } from '../src/server/rateLimit.ts';
import { buildSeoHtmlInjection, escapeAttr, isSafeSeoAssetUrl } from '../src/server/seo.ts';
import {
  buildAgentLinkHeader,
  buildLlmsTxt,
  buildMarkdownForRoute,
  buildMcpServerCard,
  handleMcpJsonRpc,
  prefersMarkdownResponse,
} from '../src/server/agentReady.ts';
import { registerAmaniWebMcpTools } from '../src/lib/webmcp.ts';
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
  isAllowedHostingerImageMime,
  resolveConfinedUploadPath,
  saveHostingerUploadedImage,
  validateHostingerImageMagicBytes,
} from '../src/server/hostingerMedia.ts';
import { getSmtpConfigFromEnv, sanitizeSmtpError, type EmailPayload } from '../src/server/email.ts';
import {
  BUSINESS_BOOKING_NOTIFICATION_EMAIL,
  dispatchBookingNotificationEmails,
  validateAndNormalizeBookingPayload,
} from '../src/server/bookingNotifications.ts';
import { DEFAULT_SITE_SETTINGS as SITE_DEFAULTS } from '../src/lib/seedData.ts';
import {
  getOptimizedImageSources,
  getPreferredPreloadUrl,
  isBundledStaticImage,
  resolveGridThumbnailUrl,
} from '../src/lib/imageOptimization.ts';
import { createResponseCompressionMiddleware } from '../src/server/compression.ts';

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
  assert.ok(storageRules.includes('/databases/ai-studio-remixamanistudio-3be8b973-120f-492f-813f-4974186bc064/documents/admin_emails/'));
  assert.equal(storageRules.includes('svg'), false);
  assert.ok(storageRules.includes('/amani-studio/media/{category}/thumbnails/{fileName}'));

  // admin_emails create, update, and delete must be restricted strictly to isOwner()
  assert.match(
    firestoreRules,
    /match \/admin_emails\/\{emailId\}[\s\S]*allow create, update: if isValidEmailId\(emailId\) && isOwner\(\)[\s\S]*allow delete: if isValidEmailId\(emailId\) && isOwner\(\)/
  );

  // Sole bootstrap owner is gakweve2016@gmail.com (secondary bootstrap owner removed)
  assert.ok(firestoreRules.includes('gakweve2016@gmail.com'));
  assert.equal(firestoreRules.includes('ublaise775@gmail.com'), false);
  assert.equal(storageRules.includes('ublaise775@gmail.com'), false);
  assert.equal(isBootstrapOwnerEmail('gakweve2016@gmail.com'), true);
  assert.equal(isBootstrapOwnerEmail('ublaise775@gmail.com'), false);

  // Service YouTube episode links guard
  assert.ok(firestoreRules.includes('function isValidServiceVideo(video)'));
  assert.ok(firestoreRules.includes("'youtubeVideos'"));

  // Storage providers, admin_emails validation helper, and YouTube/Gallery published controls
  assert.ok(firestoreRules.includes("'hostinger-storage'"));
  assert.ok(firestoreRules.includes('function isValidEmailId(emailId)'));
  assert.ok(firestoreRules.includes("'published'"));
});

test('sitemap utility generates valid XML with dynamic routes, excludes unpublished & admin paths, and escapes XML', () => {
  assert.equal(normalizeOriginUrl('https://amanistudios.live/'), 'https://amanistudios.live');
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
    origin: 'https://amanistudios.live/',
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
  assert.ok(locs.includes('https://amanistudios.live/'));
  assert.ok(locs.includes('https://amanistudios.live/privacy'));
  assert.ok(locs.includes('https://amanistudios.live/terms'));
  assert.ok(locs.includes(`https://amanistudios.live/services/${encodeURIComponent(DEFAULT_SERVICES[0].slug)}`));
  assert.equal(locs.includes('https://amanistudios.live/services/draft-hidden-service'), false);
  assert.equal(locs.includes('https://amanistudios.live/admin'), false);
  assert.equal(new Set(locs).size, locs.length);

  const xml = generateSitemapXml({
    origin: 'https://amanistudios.live',
    services,
    settings: DEFAULT_SITE_SETTINGS,
    now: new Date('2026-11-25T00:00:00Z'),
  });

  assert.ok(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>'));
  assert.ok(xml.includes('http://www.sitemaps.org/schemas/sitemap/0.9'));
  assert.ok(xml.includes('<image:title>Photo &amp; &quot;Cinema&quot; &lt;Live&gt;</image:title>'));
  assert.ok(xml.includes('<image:loc>https://cdn.example.com/pic.jpg?a=1&amp;b=2</image:loc>'));

  const robots = buildRobotsTxt('https://amanistudios.live/');
  assert.ok(robots.includes('Disallow: /admin'));
  assert.ok(robots.includes('Disallow: /api/'));
  assert.ok(robots.includes('Sitemap: https://amanistudios.live/sitemap.xml'));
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
    origin: 'https://amanistudios.live',
    services: DEFAULT_SERVICES,
    settings: DEFAULT_SITE_SETTINGS,
  });
  assert.ok(
    entries.some((e) => e.loc === 'https://amanistudios.live/services/ai-content-creation')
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

    // MIME allowlist & magic-byte validation rejects SVG/HTML/video spoofing and allows JPEG/PNG/WebP
    assert.equal(isAllowedHostingerImageMime('image/jpeg'), true);
    assert.equal(isAllowedHostingerImageMime('image/png'), true);
    assert.equal(isAllowedHostingerImageMime('image/webp'), true);
    assert.equal(isAllowedHostingerImageMime('image/svg+xml'), false);
    assert.equal(isAllowedHostingerImageMime('video/mp4'), false);

    const validJpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46]);
    const validPng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
    const validWebp = Buffer.concat([
      Buffer.from('RIFF', 'ascii'),
      Buffer.from([0x00, 0x00, 0x00, 0x00]),
      Buffer.from('WEBP', 'ascii'),
    ]);
    const spoofedSvg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>', 'utf8');
    const spoofedHtml = Buffer.from('<html><script>alert(1)</script></html>', 'utf8');

    assert.equal(validateHostingerImageMagicBytes(validJpeg, 'image/jpeg'), true);
    assert.equal(validateHostingerImageMagicBytes(validPng, 'image/png'), true);
    assert.equal(validateHostingerImageMagicBytes(validWebp, 'image/webp'), true);
    assert.equal(validateHostingerImageMagicBytes(spoofedSvg, 'image/png'), false);
    assert.equal(validateHostingerImageMagicBytes(spoofedHtml, 'image/jpeg'), false);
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

test('Booking notification sends two separate emails: preserved customer confirmation and fixed bookings@amanistudios.live alert', async () => {
  const sentEmails: EmailPayload[] = [];
  const loggedErrors: Array<{ msg: string; meta?: Record<string, unknown> }> = [];

  // Attempt to tamper with recipient and status in payload; server must ignore them
  const normalized = validateAndNormalizeBookingPayload({
    bookingId: 'bk_9876543210xyz',
    fullName: 'Aline Uwase <script>alert(1)</script>',
    email: 'aline@example.com',
    phone: '+250788123456',
    service: 'Photography',
    eventDate: '2026-12-28',
    preferredTime: '14:30',
    location: 'Kigali Convention Centre',
    budget: '500,000 RWF',
    details: 'Corporate keynote coverage & VIP portraits',
    status: 'Confirmed',
    to: 'attacker@evil.com',
    adminNotifyEmail: 'attacker@evil.com',
    businessEmail: 'attacker@evil.com',
  });

  assert.ok(normalized);
  assert.equal(normalized.bookingId, 'bk_9876543210xyz');
  assert.equal(normalized.status, 'Pending');

  const result = await dispatchBookingNotificationEmails({
    booking: normalized,
    settings: {
      ...SITE_DEFAULTS,
      companyName: 'Amani Studio',
      contactEmail: 'hello@amanistudios.live',
      sendCustomerAckEmail: true,
    },
    adminDashboardUrl: 'https://amanistudios.live/admin',
    submittedAt: new Date('2026-12-14T16:15:00.000Z'),
    getProviderStatus: () => ({
      configured: true,
      provider: 'hostinger',
      fromAddress: 'Amani Studio <bookings@amanistudios.live>',
      smtpHost: 'smtp.hostinger.com',
      smtpPort: 465,
      smtpSecure: true,
      smtpUser: 'bookings@amanistudios.live',
      hasPassword: true,
    }),
    sendEmail: async (payload) => {
      sentEmails.push(payload);
      return { delivered: true, configured: true, provider: 'hostinger' };
    },
    logger: {
      warn: () => undefined,
      error: (msg, meta) => loggedErrors.push({ msg, meta }),
    },
  });

  assert.equal(result.configured, true);
  assert.equal(result.customerDelivered, true);
  assert.equal(result.businessDelivered, true);
  assert.equal(result.adminDelivered, true);
  assert.equal(result.businessRecipient, BUSINESS_BOOKING_NOTIFICATION_EMAIL);
  assert.equal(loggedErrors.length, 0);
  assert.equal(sentEmails.length, 2);

  // 1. Customer confirmation email (preserved branding, Pending status, customer recipient)
  const customerMail = sentEmails[0];
  assert.equal(customerMail.to, 'aline@example.com');
  assert.equal(customerMail.replyTo, 'hello@amanistudios.live');
  assert.equal(customerMail.subject, 'Amani Studio — We Received Your Booking Request');
  assert.ok(customerMail.text.includes('Pending'));
  assert.ok(customerMail.html.includes('Booking Request Received'));
  assert.ok(customerMail.html.includes('<strong>Pending</strong>'));
  assert.equal(customerMail.html.includes('<script>'), false);

  // 2. Business notification email (fixed to bookings@amanistudios.live, full booking details + admin link)
  const businessMail = sentEmails[1];
  assert.equal(businessMail.to, 'bookings@amanistudios.live');
  assert.equal(businessMail.replyTo, 'aline@example.com');
  assert.ok(businessMail.subject.includes('New Booking Request: Photography'));
  for (const expectedText of [
    'bk_9876543210xyz',
    'Pending',
    '2026-12-14T16:15:00.000Z',
    'aline@example.com',
    '+250788123456',
    'Photography',
    '2026-12-28',
    '14:30',
    'Kigali Convention Centre',
    '500,000 RWF',
    'Corporate keynote coverage & VIP portraits',
    'https://amanistudios.live/admin',
  ]) {
    assert.ok(businessMail.text.includes(expectedText), `Missing "${expectedText}" in business text email`);
  }
  assert.ok(businessMail.html.includes('bk_9876543210xyz'));
  assert.ok(businessMail.html.includes('https://amanistudios.live/admin'));
  assert.ok(businessMail.html.includes('Review Booking in Admin Dashboard'));
  assert.equal(businessMail.html.includes('<script>'), false);
  assert.ok(businessMail.html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
});

test('Booking email delivery failure logs safely without throwing or blocking the other email or booking', async () => {
  const loggedErrors: Array<{ msg: string; meta?: Record<string, unknown> }> = [];
  const attemptedRecipients: string[] = [];

  const booking = validateAndNormalizeBookingPayload({
    bookingId: 'bk_failover_01',
    fullName: 'Jean Claude',
    email: 'jean@example.com',
    phone: '+250788000111',
    service: 'Videography',
    eventDate: '2026-12-30',
    location: 'Amani Studio',
  });
  assert.ok(booking);

  const result = await dispatchBookingNotificationEmails({
    booking,
    settings: {
      ...SITE_DEFAULTS,
      sendCustomerAckEmail: true,
    },
    adminDashboardUrl: 'javascript:alert(1)',
    getProviderStatus: () => ({
      configured: true,
      provider: 'hostinger',
      fromAddress: 'Amani Studio <bookings@amanistudios.live>',
      smtpHost: 'smtp.hostinger.com',
      smtpPort: 465,
      smtpSecure: true,
      smtpUser: 'bookings@amanistudios.live',
      hasPassword: true,
    }),
    sendEmail: async (payload) => {
      attemptedRecipients.push(payload.to);
      if (payload.to === 'jean@example.com') {
        return {
          delivered: false,
          configured: true,
          provider: 'hostinger',
          reason: 'Temporary customer mailbox bounce',
        };
      }
      assert.equal(payload.html.includes('javascript:'), false);
      assert.ok(payload.html.includes('https://amanistudios.live/admin'));
      return { delivered: true, configured: true, provider: 'hostinger' };
    },
    logger: {
      warn: () => undefined,
      error: (msg, meta) => loggedErrors.push({ msg, meta }),
    },
  });

  // Business email still succeeds even when customer email fails
  assert.deepEqual(attemptedRecipients, ['jean@example.com', 'bookings@amanistudios.live']);
  assert.equal(result.customerDelivered, false);
  assert.equal(result.businessDelivered, true);
  assert.equal(loggedErrors.length, 1);
  assert.equal(loggedErrors[0].meta?.bookingId, 'bk_failover_01');
  assert.equal(loggedErrors[0].meta?.reason, 'Temporary customer mailbox bounce');

  // Verify BookingSection persists to Firestore first, passes bookingId, and guards against duplicate submits
  const rootDir = path.resolve(import.meta.dirname, '..');
  const bookingSectionSrc = fs.readFileSync(
    path.join(rootDir, 'src', 'components', 'public', 'BookingSection.tsx'),
    'utf8'
  );
  assert.ok(bookingSectionSrc.includes('submittingRef.current'));
  assert.ok(bookingSectionSrc.includes("addDoc(collection(db, 'bookings')"));
  assert.ok(bookingSectionSrc.includes('bookingId: createdDocId'));

  // Verify quoted SMTP env vars pasted into hosting UI are normalized cleanly
  const quotedCfg = getSmtpConfigFromEnv({
    EMAIL_PROVIDER: '"hostinger"',
    SMTP_HOST: '"smtp.hostinger.com"',
    SMTP_PORT: '"465"',
    SMTP_USER: '"bookings@amanistudios.live"',
    SMTP_PASS: '"super-secret-mailbox-pass"',
    EMAIL_FROM: '"Amani Studio <bookings@amanistudios.live>"',
  } as NodeJS.ProcessEnv);
  assert.equal(quotedCfg.configured, true);
  assert.equal(quotedCfg.smtpUser, 'bookings@amanistudios.live');
  assert.equal(quotedCfg.fromAddress, 'Amani Studio <bookings@amanistudios.live>');
  assert.equal(quotedCfg.smtpPass, 'super-secret-mailbox-pass');

  // Verify formToken retry respects server MIN_FORM_DWELL_MS
  const formTokenSrc = fs.readFileSync(
    path.join(rootDir, 'src', 'lib', 'formToken.ts'),
    'utf8'
  );
  assert.ok(formTokenSrc.includes('ensureDwellWindow'));
});

test('Agent-readiness: robots Content-Signal, Link header, llms.txt, Markdown negotiation, MCP Server Card, JSON-RPC, rich JSON-LD, semantic SSR, and WebMCP tools', () => {
  const origin = 'https://amanistudios.live';

  // 11. Content-Signal directive in robots.txt
  const robots = buildRobotsTxt(origin);
  assert.ok(robots.includes('Content-Signal: search=yes, ai-input=yes, ai-train=no'));

  // 7. RFC 8288 Link header advertising llms.txt, server-card, and sitemap
  const linkHeader = buildAgentLinkHeader(origin);
  assert.ok(linkHeader.includes('</llms.txt>') || linkHeader.includes('/llms.txt>; rel="alternate"; type="text/markdown"'));
  assert.ok(linkHeader.includes('/.well-known/mcp/server-card.json>; rel="service-desc"'));
  assert.ok(linkHeader.includes('/sitemap.xml>; rel="sitemap"'));

  // 6. Accept: text/markdown negotiation
  assert.equal(prefersMarkdownResponse('text/markdown'), true);
  assert.equal(prefersMarkdownResponse('text/markdown, text/html;q=0.9'), true);
  assert.equal(prefersMarkdownResponse('text/html,application/xhtml+xml,application/xml;q=0.9'), false);
  assert.equal(prefersMarkdownResponse('text/html;q=1.0, text/markdown;q=0.5'), false);

  const homeMd = buildMarkdownForRoute({
    reqPath: '/',
    origin,
    settings: DEFAULT_SITE_SETTINGS,
    services: DEFAULT_SERVICES,
    products: DEFAULT_PRODUCTS,
  });
  assert.equal(homeMd.statusCode, 200);
  assert.ok(homeMd.markdown.startsWith('# Amani Studio'));
  assert.ok(homeMd.markdown.includes('mailto:bookings@amanistudios.live'));
  assert.ok(homeMd.markdown.includes('/about'));
  assert.ok(homeMd.markdown.includes('/contact'));
  assert.ok(homeMd.markdown.includes('/privacy'));
  assert.ok(homeMd.markdown.includes('/terms'));

  // 5. llms.txt
  const llms = buildLlmsTxt({
    origin,
    settings: DEFAULT_SITE_SETTINGS,
    services: DEFAULT_SERVICES,
    products: DEFAULT_PRODUCTS,
  });
  assert.ok(llms.startsWith('# Amani Studio'));
  assert.ok(llms.includes(`${origin}/about`));
  assert.ok(llms.includes(`${origin}/contact`));
  assert.ok(llms.includes(`${origin}/.well-known/mcp/server-card.json`));

  // 4. MCP Server Card (SEP-1649) & JSON-RPC
  const card = buildMcpServerCard({
    origin,
    settings: DEFAULT_SITE_SETTINGS,
    services: DEFAULT_SERVICES,
  });
  assert.equal(card.name, 'amani-studio');
  assert.equal(card.endpoint, `${origin}/api/mcp`);
  assert.ok(Array.isArray(card.tools) && card.tools.length >= 3);

  const rpcServices = handleMcpJsonRpc({
    body: { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'list_studio_services', arguments: { query: 'podcast' } } },
    origin,
    settings: DEFAULT_SITE_SETTINGS,
    services: DEFAULT_SERVICES,
    products: DEFAULT_PRODUCTS,
  });
  assert.equal(rpcServices.status, 200);
  assert.ok(JSON.stringify(rpcServices.payload).includes('podcast-production'));

  // 1, 2, 8, 9, 10, 12. SSR HTML injection (H1, linked pages, mailto, Organization/LocalBusiness, sameAs, multiple schema types)
  const rootDir = path.resolve(import.meta.dirname, '..');
  const rawHtml = fs.readFileSync(path.join(rootDir, 'index.html'), 'utf8');
  const ssrHome = buildSeoHtmlInjection(
    rawHtml,
    '/',
    origin,
    DEFAULT_SITE_SETTINGS,
    DEFAULT_SERVICES,
    DEFAULT_PRODUCTS
  );
  assert.equal(ssrHome.statusCode, 200);
  assert.ok(ssrHome.html.includes('<h1>'));
  assert.ok(ssrHome.html.includes('href="/about"'));
  assert.ok(ssrHome.html.includes('href="/contact"'));
  assert.ok(ssrHome.html.includes('href="/privacy"'));
  assert.ok(ssrHome.html.includes('href="/terms"'));
  assert.ok(ssrHome.html.includes('mailto:bookings@amanistudios.live'));

  const jsonLdMatch = ssrHome.html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
  assert.ok(jsonLdMatch);
  const parsedLd = JSON.parse(jsonLdMatch[1]) as { '@graph': Array<Record<string, unknown>> };
  const schemaTypes = new Set(parsedLd['@graph'].map((node) => String(node['@type'])));
  assert.ok(schemaTypes.has('Organization'));
  assert.ok(schemaTypes.has('LocalBusiness'));
  assert.ok(schemaTypes.has('ProfessionalService'));
  assert.ok(schemaTypes.has('WebSite'));
  assert.ok(schemaTypes.has('Service'));
  assert.ok(schemaTypes.has('Product'));
  assert.ok(schemaTypes.has('FAQPage'));

  const orgNode = parsedLd['@graph'].find((n) => n['@type'] === 'Organization')!;
  const localBizNode = parsedLd['@graph'].find((n) => n['@type'] === 'LocalBusiness')!;
  assert.equal(orgNode.email, 'bookings@amanistudios.live');
  assert.ok(Array.isArray(orgNode.sameAs) && orgNode.sameAs.length >= 3);
  assert.deepEqual(orgNode.address, {
    '@type': 'PostalAddress',
    addressLocality: 'Kigali',
    addressCountry: 'RW',
  });
  assert.deepEqual(localBizNode.address, {
    '@type': 'PostalAddress',
    addressLocality: 'Kigali',
    addressCountry: 'RW',
  });

  // When phone & street address are configured in settings or env, both appear in JSON-LD
  const ssrConfigured = buildSeoHtmlInjection(
    rawHtml,
    '/',
    origin,
    {
      ...DEFAULT_SITE_SETTINGS,
      contactPhone: '+250788000999',
      physicalAddress: 'KG 123 St, Kimihurura',
    },
    DEFAULT_SERVICES,
    DEFAULT_PRODUCTS
  );
  const configuredLd = JSON.parse(
    ssrConfigured.html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)![1]
  ) as { '@graph': Array<Record<string, unknown>> };
  const configuredLocalBiz = configuredLd['@graph'].find((n) => n['@type'] === 'LocalBusiness')!;
  assert.equal(configuredLocalBiz.telephone, '+250788000999');
  assert.deepEqual(configuredLocalBiz.address, {
    '@type': 'PostalAddress',
    streetAddress: 'KG 123 St, Kimihurura',
    addressLocality: 'Kigali',
    addressCountry: 'RW',
  });

  // STUDIO_PHONE & STUDIO_ADDRESS env fallbacks also populate telephone & streetAddress
  const prevStudioPhone = process.env.STUDIO_PHONE;
  const prevStudioAddress = process.env.STUDIO_ADDRESS;
  try {
    process.env.STUDIO_PHONE = '+250788111222';
    process.env.STUDIO_ADDRESS = 'KN 45 Ave, Kiyovu';
    const ssrEnv = buildSeoHtmlInjection(
      rawHtml,
      '/',
      origin,
      DEFAULT_SITE_SETTINGS,
      DEFAULT_SERVICES,
      DEFAULT_PRODUCTS
    );
    const envLd = JSON.parse(
      ssrEnv.html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)![1]
    ) as { '@graph': Array<Record<string, unknown>> };
    const envOrg = envLd['@graph'].find((n) => n['@type'] === 'Organization')!;
    assert.equal(envOrg.telephone, '+250788111222');
    assert.deepEqual(envOrg.address, {
      '@type': 'PostalAddress',
      streetAddress: 'KN 45 Ave, Kiyovu',
      addressLocality: 'Kigali',
      addressCountry: 'RW',
    });
  } finally {
    if (prevStudioPhone === undefined) delete process.env.STUDIO_PHONE;
    else process.env.STUDIO_PHONE = prevStudioPhone;
    if (prevStudioAddress === undefined) delete process.env.STUDIO_ADDRESS;
    else process.env.STUDIO_ADDRESS = prevStudioAddress;
  }

  // Favicon file and link exist cleanly
  assert.equal(fs.existsSync(path.join(rootDir, 'public', 'favicon.ico')), true);
  assert.ok(rawHtml.includes('href="/favicon.ico"'));

  // 3. WebMCP tool registration on page load (registerTool and provideContext fallback) & declarative native forms
  const registered: Array<{ name: string; execute: (args: Record<string, unknown>) => unknown }> = [];
  const names = registerAmaniWebMcpTools({
    registerTool: (tool) => {
      registered.push(tool);
    },
  });
  assert.ok(names.includes('get_studio_info'));
  assert.ok(names.includes('list_studio_services'));
  assert.ok(names.includes('list_equipment_products'));
  const infoOut = registered.find((t) => t.name === 'get_studio_info')!.execute({}) as {
    email: string;
    address: string;
    pages: { about: string; contact: string; privacy: string; terms: string };
  };
  assert.equal(infoOut.email, 'bookings@amanistudios.live');
  assert.equal(infoOut.address, 'Kigali, RW');
  assert.ok(infoOut.pages.about.endsWith('/about'));
  assert.ok(infoOut.pages.contact.endsWith('/contact'));

  let providedCount = 0;
  const fallbackNames = registerAmaniWebMcpTools({
    provideContext: ({ tools }) => {
      providedCount = tools.length;
    },
  });
  assert.equal(providedCount, 5);
  assert.equal(fallbackNames.length, 5);

  const bookingSrc = fs.readFileSync(
    path.join(rootDir, 'src', 'components', 'public', 'BookingSection.tsx'),
    'utf8'
  );
  const footerSrc = fs.readFileSync(
    path.join(rootDir, 'src', 'components', 'public', 'ContactFooterSection.tsx'),
    'utf8'
  );
  assert.equal(bookingSrc.includes('<motion.form'), false);
  assert.ok(bookingSrc.includes('toolname="request_studio_booking"'));
  assert.ok(bookingSrc.includes('name="fullName"'));
  assert.ok(bookingSrc.includes('name="email"'));
  assert.ok(bookingSrc.includes('name="service"'));
  assert.equal(footerSrc.includes('<motion.form'), false);
  assert.ok(footerSrc.includes('toolname="subscribe_studio_newsletter"'));
  assert.ok(footerSrc.includes('name="email"'));
});

test('Performance optimization: WebP srcset variants, gallery thumbnails, SSR logo preload + bootstrap, and zlib response compression', async () => {
  const zlib = await import('node:zlib');
  const rootDir = path.resolve(import.meta.dirname, '..');

  // 1. Bundled static images map to .webp and -w640.webp while preserving Hostinger /uploads URLs verbatim
  const heroJpg = '/src/assets/images/hero_photography_studio_1795005474325.jpg';
  assert.equal(isBundledStaticImage(heroJpg), true);
  assert.equal(isBundledStaticImage('/uploads/media/branding/logo.png'), false);

  const heroSources = getOptimizedImageSources(heroJpg, 'hero');
  assert.equal(heroSources.isBundledStatic, true);
  assert.equal(heroSources.webpSrc, '/src/assets/images/hero_photography_studio_1795005474325.webp');
  assert.equal(
    heroSources.webpSrcSet,
    '/src/assets/images/hero_photography_studio_1795005474325-w640.webp 640w, /src/assets/images/hero_photography_studio_1795005474325.webp 1600w'
  );
  assert.equal(heroSources.fallbackSrc, heroJpg);

  const thumbUrl = resolveGridThumbnailUrl(heroJpg);
  assert.equal(thumbUrl, '/src/assets/images/hero_photography_studio_1795005474325-w640.webp');
  assert.equal(
    resolveGridThumbnailUrl('/uploads/media/gallery/full.jpg', '/uploads/media/gallery/thumb.webp'),
    '/uploads/media/gallery/thumb.webp'
  );
  assert.equal(
    getPreferredPreloadUrl('/uploads/media/branding/1797_logo.png', 'logo'),
    '/uploads/media/branding/1797_logo.png'
  );

  // 2. SSR injects logo preload, hero LCP preload, and XSS-escaped __AMANI_BOOTSTRAP__ on public routes only
  const rawHtml = fs.readFileSync(path.join(rootDir, 'index.html'), 'utf8');
  const ssrWithLogo = buildSeoHtmlInjection(
    rawHtml,
    '/',
    'https://amanistudios.live',
    {
      ...DEFAULT_SITE_SETTINGS,
      logoUrl: '/uploads/media/branding/amani_logo.png',
      companyName: 'Amani </script><script>alert(1)</script> Studio',
    },
    DEFAULT_SERVICES,
    DEFAULT_PRODUCTS
  );
  assert.ok(
    ssrWithLogo.html.includes(
      '<link rel="preload" as="image" href="/uploads/media/branding/amani_logo.png" fetchpriority="high" />'
    )
  );
  assert.ok(
    ssrWithLogo.html.includes(
      '<link rel="preload" as="image" href="/src/assets/images/hero_photography_studio_1795005474325.webp" imagesrcset="/src/assets/images/hero_photography_studio_1795005474325-w640.webp 640w, /src/assets/images/hero_photography_studio_1795005474325.webp 1600w" imagesizes="100vw" fetchpriority="high" />'
    )
  );
  assert.ok(ssrWithLogo.html.includes('window.__AMANI_BOOTSTRAP__='));
  assert.equal(ssrWithLogo.html.includes('</script><script>alert(1)</script>'), false);

  const ssrAdmin = buildSeoHtmlInjection(
    rawHtml,
    '/admin',
    'https://amanistudios.live',
    {
      ...DEFAULT_SITE_SETTINGS,
      logoUrl: '/uploads/media/branding/amani_logo.png',
    },
    DEFAULT_SERVICES,
    DEFAULT_PRODUCTS
  );
  assert.equal(ssrAdmin.html.includes('window.__AMANI_BOOTSTRAP__='), false);
  assert.equal(ssrAdmin.html.includes('rel="preload" as="image"'), false);

  // 3. Built-in response compression middleware compresses >= 1024-byte payloads cleanly with br/gzip
  const mw = createResponseCompressionMiddleware();
  const largeHtml = '<!doctype html><html><body>' + 'Amani Studio '.repeat(200) + '</body></html>';
  let sentBuffer: Buffer | null = null;
  const mockHeaders: Record<string, string> = { 'content-type': 'text/html; charset=utf-8' };
  const fakeReq = {
    method: 'GET',
    headers: { 'accept-encoding': 'gzip, deflate, br' },
  } as unknown as Request;
  const fakeRes = {
    headersSent: false,
    statusCode: 200,
    setHeader(name: string, val: string) {
      mockHeaders[name.toLowerCase()] = val;
      return fakeRes;
    },
    getHeader(name: string) {
      return mockHeaders[name.toLowerCase()];
    },
    removeHeader(name: string) {
      delete mockHeaders[name.toLowerCase()];
    },
    vary(field: string) {
      mockHeaders.vary = field;
      return fakeRes;
    },
    type(val: string) {
      mockHeaders['content-type'] = val;
      return fakeRes;
    },
    send(body: unknown) {
      sentBuffer = Buffer.isBuffer(body) ? body : Buffer.from(String(body));
      return fakeRes;
    },
    end(chunk?: unknown) {
      sentBuffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk || ''));
      return fakeRes;
    },
  } as unknown as Response;

  mw(fakeReq, fakeRes, (() => undefined) as NextFunction);
  fakeRes.send(largeHtml);
  assert.equal(mockHeaders['content-encoding'], 'br');
  assert.equal(mockHeaders.vary, 'Accept-Encoding');
  assert.ok(sentBuffer !== null && (sentBuffer as Buffer).byteLength < Buffer.byteLength(largeHtml));
  assert.equal(zlib.brotliDecompressSync(sentBuffer as Buffer).toString('utf8'), largeHtml);
});
