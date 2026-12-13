# Security Specification & Audit Matrix — Amani Studio

## 1. Data & Authorization Invariants
1. **3-Tier Role-Based Access Control (RBAC)**:
   - `owner`: Root studio owner (`ublaise775@gmail.com`) — full read/write/delete across all collections including `site_settings` deletion.
   - `admin`: Full access to CMS content, equipment catalog, customer PII (`bookings`, `product_orders`, `contact_messages`, `newsletter_subscribers`), and staff management (`admin_emails`).
   - `editor`: Scoped editorial access to public CMS collections (`site_settings`, `hero_slides`, `services`, `offers`, `team_members`, `gallery_items`, `testimonials`, `media_assets`, `products`) and media creation. **Cannot** read, list, update, or delete PII collections or `admin_emails`, and **cannot** perform destructive deletes on catalog or media collections.
2. **Public CMS Collections**: `site_settings`, `hero_slides`, `services`, `offers`, `team_members`, `gallery_items`, `testimonials`, `media_assets`, `products` are readable by visitors (`get`, `list`), writable only by verified staff (`isStaffEditor()`), and deletable only by `isAdminOrOwner()` (or `isOwner()` for `site_settings`).
3. **Private PII & Orders Collections**: `bookings`, `product_orders`, `contact_messages`, `newsletter_subscribers` allow schema-validated public `create` only, with `get`, `list`, `update`, and `delete` restricted strictly to `isAdminOrOwner()`.
4. **Workflow Integrity**:
   - Public `bookings` and `product_orders` creation must set `status == 'Pending'`, valid email format, bounded prices/quantities (`<= 1,000,000,000`), and `createdAt == request.time`.
   - Public `contact_messages` creation must set `status == 'Unread'` and `createdAt == request.time`; admin status updates preserve `fullName`, `email`, `phone`, `subject`, `message`, and `createdAt` immutably.
   - Public `newsletter_subscribers` creation requires `consent == true`, valid email format, and `createdAt == request.time`.
5. **Safe Media Policy**:
   - Active content types such as `image/svg+xml` are blocked across client validation, magic-byte inspection, `firestore.rules`, `storage.rules`, SEO OG/favicon rendering, and `/api/media/*` binary serving.
   - Generated WebP/JPEG thumbnails and video posters are stored separately (`<= 2 MB` in Cloud Storage or compact fallback blobs) alongside dimension/duration metadata.
6. **Backend API & Email Anti-Relay Hardening**:
   - Public `/api/notify/{booking,contact,newsletter,order}` endpoints enforce single-use HMAC-SHA256 `/api/form-token` verification with minimum human dwell time, origin checks, IP rate limiting (`req.ip` with `trust proxy = 1`), per-recipient email cooldowns, and CRLF header sanitization.
   - `/api/admin/*` endpoints verify Firebase ID tokens, enforce `role` allowlists (`requireFullAdmin` for SMTP/email operations), and emit `Cache-Control: no-store, private`.

## 2. Adversarial Payloads Verified
1. Unauthenticated write to `site_settings/main` -> `PERMISSION_DENIED`
2. Authenticated `editor` reading or listing `bookings`, `product_orders`, `contact_messages`, `newsletter_subscribers`, or `admin_emails` -> `PERMISSION_DENIED`
3. Authenticated `editor` escalating self to `admin` in `admin_emails` -> `PERMISSION_DENIED`
4. Authenticated `editor` deleting records in `services`, `products`, or `media_assets` -> `PERMISSION_DENIED`
5. Public booking or equipment order attempting to set `status: "Confirmed"` or forged `createdAt` -> `PERMISSION_DENIED`
6. Public booking or equipment order injecting ghost fields or negative/overflow `totalAmount` -> `PERMISSION_DENIED`
7. Admin contact status update mutating original `email` or `message` body -> `PERMISSION_DENIED`
8. Unverified email claiming owner email (`email_verified: false`) -> `PERMISSION_DENIED`
9. SVG (`image/svg+xml`) upload to `media_blobs`, `storage.rules`, or `/api/media/*` -> Blocked / `PERMISSION_DENIED`
10. Unauthenticated request to `/api/admin/verify` or `/api/admin/email-status` -> `401 Unauthorized`
11. Spoofed `Host: evil.com` header on `/sitemap.xml` or `/robots.txt` -> Ignored, canonical/allowlisted origin returned
12. Missing/forged `_formToken` or tripped honeypot on `/api/notify/*` -> `400` / `403` rejected
