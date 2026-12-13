# Security Specification & Audit Matrix — Amani Studio

## 1. Data & Authorization Invariants
1. **3-Tier Role-Based Access Control (RBAC)**:
   - `owner`: Sole primary studio owner (`gakweve2016@gmail.com`) — full read/write/delete across all collections including `site_settings` deletion and exclusive provisioning/revocation of `admin_emails` records (`admin` / `editor` roles only for non-bootstrap emails).
   - `admin`: Full access to CMS content, equipment catalog, customer PII (`bookings`, `product_orders`, `contact_messages`, `newsletter_subscribers`), Hostinger SMTP test/notification APIs, and Hostinger storage verification/deletion. **Cannot** create, update, or delete `admin_emails` accounts or delete `site_settings`.
   - `editor`: Scoped editorial access to public CMS collections (`site_settings`, `hero_slides`, `services`, `offers`, `team_members`, `gallery_items`, `testimonials`, `media_assets`, `products`) and Hostinger photo uploads. **Cannot** read, list, update, or delete PII collections or `admin_emails`, **cannot** perform destructive deletes on catalog or media collections, and **cannot** invoke `admin`-only SMTP endpoints.
2. **Public CMS Collections**: `site_settings`, `hero_slides`, `services`, `offers`, `team_members`, `gallery_items`, `testimonials`, `media_assets`, `products` are readable by visitors (`get`, `list`), writable only by verified staff (`isStaffEditor()`), and deletable only by `isAdminOrOwner()` (or `isOwner()` for `site_settings`).
3. **Private PII & Orders Collections**: `bookings`, `product_orders`, `contact_messages`, `newsletter_subscribers` allow schema-validated public `create` only, with `get`, `list`, `update`, and `delete` restricted strictly to `isAdminOrOwner()`.
4. **Workflow Integrity**:
   - Public `bookings` and `product_orders` creation must set `status == 'Pending'`, valid email format, bounded prices/quantities (`<= 1,000,000,000`), and `createdAt == request.time`.
   - Public `contact_messages` creation must set `status == 'Unread'` and `createdAt == request.time`; admin status updates preserve `fullName`, `email`, `phone`, `subject`, `message`, and `createdAt` immutably.
   - Public `newsletter_subscribers` creation requires `consent == true`, valid email format, and `createdAt == request.time`.
5. **Safe Media Policy**:
   - Active content types such as `image/svg+xml` are blocked across client validation, magic-byte inspection, `server.ts` (`hostinger-upload` + `/uploads` with `X-Content-Type-Options: nosniff` + `index: false`), `firestore.rules`, `storage.rules`, SEO OG/favicon rendering, and `/api/media/*` binary serving.
   - Photographs are stored on Hostinger persistent disk (`MEDIA_STORAGE_DIR` outside `public_html`, `hbuilds`, `.builds`, `dist`), while showcase videos are embedded strictly from validated `youtube.com` / `youtu.be` / `youtube-nocookie.com` URLs.
6. **Backend API & Email Anti-Relay Hardening**:
   - Public `/api/notify/{booking,contact,newsletter,order}` endpoints enforce single-use HMAC-SHA256 `/api/form-token` verification with minimum human dwell time, origin checks, IP rate limiting (`req.ip` with `trust proxy = 1`), per-recipient email cooldowns, and CRLF header sanitization.
   - `/api/admin/*` endpoints verify Firebase ID tokens, disallow non-bootstrap `owner` elevation, enforce `requireOwner` / `requireFullAdmin` allowlists, emit `Cache-Control: no-store, private`, and serialize API errors as structured JSON without stack traces.

## 2. Adversarial Payloads Verified
1. Unauthenticated write to `site_settings/main` -> `PERMISSION_DENIED`
2. Authenticated `editor` reading or listing `bookings`, `product_orders`, `contact_messages`, `newsletter_subscribers`, or `admin_emails` -> `PERMISSION_DENIED`
3. Authenticated `editor` or ordinary `admin` creating/modifying/escalating records in `admin_emails` -> `PERMISSION_DENIED` (and backend `verifyAdminServerSide` rejects non-bootstrap `'owner'` claims)
4. Authenticated `editor` deleting records in `services`, `products`, or `media_assets` -> `PERMISSION_DENIED`
5. Public booking or equipment order attempting to set `status: "Confirmed"` or forged `createdAt` -> `PERMISSION_DENIED`
6. Public booking or equipment order injecting ghost fields or negative/overflow `totalAmount` -> `PERMISSION_DENIED`
7. Admin contact status update mutating original `email` or `message` body -> `PERMISSION_DENIED`
8. Unverified email claiming owner email (`email_verified: false`) -> `PERMISSION_DENIED` / `403 Forbidden`
9. SVG (`image/svg+xml`) or spoofed HTML upload to `/api/admin/media/hostinger-upload`, `media_blobs`, or `/api/media/*` -> `400` Rejected / `PERMISSION_DENIED`
10. Unauthenticated request to `/api/admin/verify`, `/api/admin/owner-check`, `/api/admin/email-verify`, `/api/admin/email-test`, or `/api/admin/media/hostinger-upload` -> `401 Unauthorized`
11. Spoofed `Host: evil.com` header on `/sitemap.xml` or `/robots.txt` -> Ignored, canonical/allowlisted origin returned
12. Missing/forged `_formToken`, tripped honeypot, or malformed JSON on `/api/notify/*` -> `400` / `403` JSON rejected
13. Path traversal `/api/media-exists?url=/uploads/../../package.json` -> HTTP `200 {"exists":false}`
