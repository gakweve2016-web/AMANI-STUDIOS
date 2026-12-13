# Security Summary

**Reviewed Files**: 23
**Issues Resolved**: 11

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Role & PII Access Control | `firestore.rules` | 206–305 | All staff accounts shared broad administrative access, allowing lower-privilege content editors to read or delete private customer bookings, equipment orders, inquiries, subscribers, and the admin user registry. | High | Fixed | Split permissions into three roles (`isOwner()`, `isAdminOrOwner()`, and `isStaffEditor()`). Restricted customer PII collections and destructive deletes to `owner` and `admin`, while keeping `editor` scoped to public CMS catalogs and media creation/updates. |
| Storage Authorization & DB Path | `storage.rules` | 5–45 | Storage rules pointed to the `(default)` Firestore database path instead of the named database instance and omitted role verification on `admin_emails` records. | High | Fixed | Updated the Firestore cross-service path to the named database (`ai-studio-gemini-429ea3a8-71ad-43af-b446-c53c480d6d54`), enforced explicit role checks (`owner`/`admin`/`editor`), added thumbnail path validation, and excluded SVG uploads. |
| SVG Script Execution Surface | `src/lib/validation.ts`, `src/lib/mediaProcessor.ts`, `src/server/seo.ts`, `firestore.rules`, `storage.rules` | 134–142 (`validation.ts`), 52 (`mediaProcessor.ts`) | `image/svg+xml` uploads and SVG URLs in SEO metadata (`ogImageUrl`, `faviconUrl`) could carry embedded `<script>` or event handlers. | High | Fixed | Removed `image/svg+xml` from allowed upload types, added client-side magic-byte inspection (`mediaProcessor.ts`), blocked `.svg`/XML/HTML headers in Firestore/Storage rules, and filtered `.svg`/`javascript:`/`data:` URLs in `isSafeSeoAssetUrl()`. |
| Host Header Injection in SEO & Sitemaps | `server.ts` | 138 | `getOriginUrl()` trusted raw `Host` and `X-Forwarded-Host` headers directly when constructing canonical URLs, `<loc>` sitemap entries, and `robots.txt` directives. | Medium | Fixed | Validated hostnames against a strict hostname regex and an explicit domain allowlist (`localhost`, `127.0.0.1`, `.run.app`, `.web.app`, `.firebaseapp.com`, `amanistudio.*`, and `ALLOWED_HOSTS`). |
| Unprotected Form Notification & Email Relay | `server.ts`, `src/lib/formToken.ts`, `src/components/public/*` | 404–466, 709–1040 | Public `/api/notify/*` routes accepted unauthenticated POSTs without replay protection or per-recipient cooldowns, and equipment orders had no server notification flow. | Medium | Fixed | Added HMAC-SHA256 signed single-use form tokens (`GET /api/form-token` + `requireValidFormToken` with dwell-time, same-origin, and honeypot checks), added `recipientEmailCooldown`, and wired `/api/notify/order`. |
| Spoofable Rate-Limit Key | `src/server/rateLimit.ts` | 18–41 | `createRateLimiter` read the raw `X-Forwarded-For` header directly, letting callers rotate spoofed header values to bypass per-IP rate limits. | Medium | Fixed | Switched key derivation to Express's resolved `req.ip` (governed by `app.set('trust proxy', 1)` in `server.ts`). |
| Email Header Injection | `src/server/email.ts`, `src/lib/validation.ts` | 77–83 (`validation.ts`) | User-supplied names/subjects flowed into outbound email headers without stripping `\r`, `\n`, or control characters. | Medium | Fixed | Added `sanitizeHeaderValue()` across `from`, `to`, `replyTo`, and `subject` (clamped to 180 characters). |
| Missing HTTP Security Headers | `server.ts` | 162 | Server responses omitted `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, and exposed `X-Powered-By`. | Low | Fixed | Disabled `x-powered-by`, added `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, and `Cache-Control: no-store, private` on `/api/admin`. |
| Legacy Unauthenticated Upload Route & Stale Client Storage Flags | `server.ts`, `src/context/CmsContext.tsx` | 342 (`server.ts`) | Legacy `/api/admin/upload-media` endpoint and `localStorage` sync/deletion override flags created divergent persistence state. | Low | Fixed | Removed the legacy upload endpoint and `localStorage` override keys; standardized on Storage-first uploads (`uploadBytesResumable`) with atomic Firestore blob fallback (`media_blobs`). |
| PII Listener Exposure in Admin Session | `src/context/CmsContext.tsx`, `src/pages/AdminDashboardPage.tsx`, `src/components/admin/AdminShopPanel.tsx` | 76–101 (`AdminDashboardPage.tsx`) | Client Firestore listeners for `bookings`, `product_orders`, `contact_messages`, and `newsletter_subscribers` subscribed for all authenticated staff roles, causing permission-denied crashes for `editor` accounts. | Medium | Fixed | Gated PII `onSnapshot` subscriptions and admin tabs strictly on `adminRole === 'owner' || adminRole === 'admin'` and handled snapshot errors with non-crashing `cmsError` alerts. |
| Cloud Storage Bucket Provisioning | `src/context/CmsContext.tsx`, `src/components/admin/AdminMediaLibrary.tsx` | 1464 (`CmsContext.tsx`) | Firebase Storage bucket `gen-lang-client-0864974577.firebasestorage.app` currently returns HTTP 404 (Cloud Storage / Blaze billing not provisioned in Firebase Console). | Medium | Needs Follow-Up | Implemented Storage-first uploads with automatic chunked `media_blobs` Firestore fallback plus generated WebP/JPEG thumbnails and a one-click `Migrate Blob(s)` admin tool once the user enables Storage in Firebase Console. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| Admin API Authentication | `server.ts` (lines 56–137) | All `/api/admin/*` routes verify the Firebase ID token via `verifyIdToken()` and look up the caller's `admin_emails` record using their Bearer token before enforcing `requireFullAdmin` on privileged actions. |
| Media Existence Check | `server.ts` (lines 342–375) | `/api/media-exists` normalizes paths, verifies `path.resolve` stays strictly inside `uploads/`, and blocks path traversal before checking disk presence. |
| Client-Side File Validation | `src/lib/mediaProcessor.ts` | Validates binary magic bytes against declared MIME types, rejects SVG/HTML/XML content, enforces 15 MB image / 100 MB video caps, and extracts video poster frames client-side. |
| Admin Bundle Isolation | `src/App.tsx` (lines 10–47) | `AdminDashboardPage` is lazy-loaded via `React.lazy` and `Suspense` so public site visitors do not download admin bundle code. |

---

## PoC Verification

### 1. Three-Tier Role Isolation & Unauthenticated Admin Access Control
#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Role Separation & Unauthorized Admin Access |
| Impact | High |
| Affected File | `firestore.rules:206-305`, `server.ts:56-137, 547-660` |
| Test Scenario | Unauthenticated HTTP requests to `GET /api/admin/verify`, `POST /api/admin/revalidate-cache`, and `GET /api/admin/email-status`, plus structural rule verification against `firestore.rules` and `storage.rules`. |

#### How It Was Fixed
Split `isAdmin()` into `isOwner()`, `isAdminOrOwner()`, and `isStaffEditor()` in `firestore.rules` and `storage.rules`, added `req.adminRole` extraction + `requireFullAdmin` in `server.ts`, and validated rules with `@firebase/eslint-plugin-security-rules` before deploying via `DeployRules`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Unauthenticated `GET /api/admin/verify`, `POST /api/admin/revalidate-cache`, and `GET /api/admin/email-status` arrive at `server.ts:56` | `verifyAdminServerSide` checks `req.headers.authorization` for `Bearer <token>` |
| 2 | Missing Bearer token triggers early rejection at `server.ts:60` | Returns HTTP `401 {"error":"Missing Authorization Bearer token."}` |
| 3 | `tests/security-and-validation.test.ts` + `npx eslint firestore.rules` verify `isAdminOrOwner()` isolation across PII collections (`bookings`, `product_orders`, `contact_messages`, `newsletter_subscribers`) | All 8 automated tests pass; ESLint exits `0`; `DeployRules` RPC succeeds (`{}`) |

#### Conclusion
**Fix Verified** - Unauthenticated callers are rejected with HTTP 401 and `editor` accounts cannot access PII collections or privileged administrative endpoints.

---

### 2. SVG Upload & Metadata Injection Prevention
#### Summary
| Field | Value |
|---|---|
| Issue Type | Stored Script Execution Surface (SVG Upload & SEO Assets) |
| Impact | High |
| Affected File | `src/lib/validation.ts:134`, `src/lib/mediaProcessor.ts:52`, `src/server/seo.ts:166`, `firestore.rules`, `storage.rules` |
| Test Scenario | Supplying `image/svg+xml`, `.svg`/`.svgz` URLs, `javascript:alert(1)`, and `data:image/svg+xml;base64,...` to `ALLOWED_IMAGE_MIME_TYPES`, `isSafeSeoAssetUrl()`, and Firestore/Storage rules. |

#### How It Was Fixed
Excluded `image/svg+xml` from `ALLOWED_IMAGE_MIME_TYPES` and `<input accept>` lists, added client binary magic-byte + header checks in `mediaProcessor.ts`, disallowed SVG MIME types in `firestore.rules`/`storage.rules`, and gated SEO tags via `isSafeSeoAssetUrl()`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `ALLOWED_IMAGE_MIME_TYPES` checked in `tests/security-and-validation.test.ts` | `image/svg+xml` is rejected |
| 2 | `isSafeSeoAssetUrl()` evaluates `.svg`, `.svgz`, `data:image/svg+xml`, and `javascript:` payloads | All unsafe URLs return `false` (`server.ts`/`seo.ts` omit them from `<meta>`/`<link>`) |
| 3 | `firestore.rules` & `storage.rules` assertions verify exclusion of `image/svg+xml` | **Handled Safely** |

#### Conclusion
**Fix Verified** - SVG uploads and unsafe SEO asset URLs are blocked consistently across browser validation, database/storage rules, and server-side HTML rendering.

---

### 3. Host Header Injection on Sitemap & Robots Endpoints
#### Summary
| Field | Value |
|---|---|
| Issue Type | Host Header Poisoning |
| Impact | Medium |
| Affected File | `server.ts:138` |
| Test Scenario | `GET /sitemap.xml` and `GET /robots.txt` sent with spoofed headers `Host: evil.com` and `X-Forwarded-Host: evil.com`. |

#### How It Was Fixed
`getOriginUrl()` extracts only the first header token, enforces strict hostname character validation, and restricts reflected hosts to an allowlist (`localhost`, `127.0.0.1`, `.run.app`, `.web.app`, `.firebaseapp.com`, `amanistudio.*`, and `ALLOWED_HOSTS`).

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Request reaches `/sitemap.xml` (`server.ts:493`) and `/robots.txt` (`server.ts:534`) with `Host: evil.com` | Calls `getOriginUrl(req)` |
| 2 | `getOriginUrl(req)` validates against `ALLOWED_HOST_PATTERNS` (`server.ts:144`) | `evil.com` fails allowlist check and falls back to `DEFAULT_ORIGIN` |
| 3 | Live `curl`/Node `http.request` check inspects response bodies | HTTP `200`, `reflects evil.com: false` |

#### Conclusion
**Fix Verified** - Spoofed `Host` and `X-Forwarded-Host` headers are never reflected in sitemap URLs, robots directives, or canonical tags.

---

### 4. Form Replay, Honeypot Bypass, Rate-Limit Spoofing & Path Traversal
#### Summary
| Field | Value |
|---|---|
| Issue Type | Anti-Bot Replay, Rate-Limit Bypass, and Local File Path Traversal |
| Impact | Medium |
| Affected File | `server.ts:342, 404-466, 709, 929`, `src/server/rateLimit.ts:18-41` |
| Test Scenario | Live HTTP requests against `http://localhost:3000`: (a) `/api/media-exists?url=/uploads/../../package.json`; (b) `POST /api/notify/booking` with missing token, `_hp: "spam-bot"`, valid single-use token, and immediate replay; (c) `POST /api/notify/order`; (d) spoofed `X-Forwarded-For` unit test on `createRateLimiter`. |

#### How It Was Fixed
Constrained `/api/media-exists` with `path.resolve` boundary checks inside `uploads/`, switched rate limiting to `req.ip`, and enforced single-use HMAC-SHA256 tokens + dwell timing + honeypot validation on `/api/notify/*`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `GET /api/media-exists?url=/uploads/../../package.json` | HTTP `200 {"exists":false}` (blocked outside `uploads/`) |
| 2 | `POST /api/notify/booking` without `X-Form-Token` | HTTP `403 {"error":"Missing or invalid form session token."}` |
| 3 | `GET /api/form-token` -> `800ms` dwell -> `POST /api/notify/booking` with `_hp: "spam-bot"` | HTTP `400 {"error":"Spam check triggered."}` |
| 4 | Fresh token -> `800ms` dwell -> `POST /api/notify/booking` (valid), then immediate replay of same token | First call HTTP `200 {"configured":true,"adminDelivered":true,"customerDelivered":true}`; replay HTTP `403 {"error":"Form session token has already been used."}` |
| 5 | Fresh token -> `800ms` dwell -> `POST /api/notify/order` (valid) | HTTP `200 {"configured":true,"adminDelivered":true,"customerDelivered":true}` |
| 6 | Unit test sends 3 requests from `req.ip: 198.51.100.10` with rotating `x-forwarded-for` headers | 3rd request blocked with HTTP `429` + `Retry-After` header |

#### Conclusion
**Fix Verified** - Path traversal, missing/replayed form tokens, honeypot submissions, and `X-Forwarded-For` rate-limit spoofing are all blocked cleanly.
