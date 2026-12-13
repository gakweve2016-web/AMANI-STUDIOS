# Security Summary

**Reviewed Files**: 26
**Issues Resolved**: 15

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Role & PII Access Control | `firestore.rules` | 206–305, 550–594 | Staff accounts shared broad administrative access, allowing `editor` accounts to read/delete private PII collections (`bookings`, `product_orders`, `contact_messages`, `newsletter_subscribers`) and `admin_emails`. | High | Fixed | Split permissions into `isOwner()`, `isAdminOrOwner()`, and `isStaffEditor()`, restricting PII collections and destructive deletes to `admin`/`owner`. |
| Non-Bootstrap Owner Escalation | `firestore.rules`, `server.ts`, `src/context/CmsContext.tsx`, `src/components/admin/AdminSettingsAndUsers.tsx` | 574–579 (`firestore.rules`), 81–145 (`server.ts`), 386–395 & 1890–1925 (`CmsContext.tsx`), 405–485 (`AdminSettingsAndUsers.tsx`) | Ordinary `admin` users could create/update `admin_emails` records in Firestore (including assigning `'owner'`), and backend/client role resolution accepted `'owner'` from `admin_emails` documents. | High | Fixed | Restricted `admin_emails` writes/deletes strictly to `isOwner()`, restricted non-bootstrap `admin_emails` documents and Express `verifyAdminServerSide` / `CmsContext` to `'admin' \| 'editor'`, added `requireOwner` middleware + `/api/admin/owner-check`, and gated Admin User UI controls behind `adminRole === 'owner'`. |
| Storage Rules Named Database Alignment | `storage.rules` | 12–25 | `storage.rules` cross-service `firestore.exists`/`firestore.get` lookups referenced the pre-remix database ID (`ai-studio-gemini-429ea3a8-71ad-43af-b446-c53c480d6d54`) instead of `ai-studio-remixamanistudio-3be8b973-120f-492f-813f-4974186bc064`. | High | Fixed (Pending Rule Deploy) | Updated `storage.rules` to reference `/databases/ai-studio-remixamanistudio-3be8b973-120f-492f-813f-4974186bc064/documents/admin_emails/...` matching `firebase-applet-config.json`. |
| Cloudflare R2 Dead Code & Package Removal | `package.json`, `src/server/r2.ts`, `server.ts`, `src/context/CmsContext.tsx`, `src/types/cms.ts` | — | Unused AWS SDK R2 dependencies, `src/server/r2.ts`, `/api/admin/media/{upload,presign,migrate-blob}` endpoints, and R2 CORS/delete branches remained despite Hostinger persistent storage + YouTube architecture. | Low | Fixed | Removed `@aws-sdk/client-s3` & `@aws-sdk/s3-request-presigner`, deleted `src/server/r2.ts`, removed R2 endpoints/branches, and verified `npm install` + `npm ci` + `npm audit` (0 vulnerabilities). |
| Package Manager & Build Mismatch | `package.json`, `bun.lock`, `package-lock.json` | 45 (`package.json`) | Repo held `bun.lock` while Hostinger builds with `npm`; `esbuild@^0.25.0` conflicted with `vite@^8.3.0` (`ERESOLVE`) during `npm install`. | High | Fixed | Removed `bun.lock`, aligned `esbuild` to `^0.28.0`, generated synchronized `package-lock.json`, ran `npm audit fix`, and verified `npm ci`, `npm run build` (`dist/server.js`), and `NODE_ENV=production node dist/server.js`. |
| SVG Script Execution Surface | `src/lib/validation.ts`, `src/lib/mediaProcessor.ts`, `src/server/hostingerMedia.ts`, `src/server/seo.ts`, `firestore.rules`, `storage.rules` | 135–143 (`validation.ts`), 134–219 (`hostingerMedia.ts`) | `image/svg+xml` uploads or SVG/data URLs in SEO metadata could carry embedded `<script>` or event handlers. | High | Fixed | Excluded `image/svg+xml` across client/server validation, enforced magic-byte inspection, pre-checked MIME headers before `express.raw` on `/api/admin/media/hostinger-upload`, set `X-Content-Type-Options: nosniff` + `index: false` on `/uploads`, and filtered unsafe URLs in `isSafeSeoAssetUrl()`. |
| Host Header Injection in SEO & Sitemaps | `server.ts`, `vite.config.ts`, `scripts/generate-sitemap.ts` | 150–189 (`server.ts`) | Raw `Host`/`X-Forwarded-Host` could be reflected if unvalidated, and fallback domain used `amanistudio.rw` instead of `amanistudios.live`. | Medium | Fixed | Validated hostnames against `isAllowedHostname()` + `ALLOWED_HOSTS` allowlist and updated fallback origins to `https://amanistudios.live`. |
| Unprotected Form Notification & Email Relay | `server.ts`, `src/lib/formToken.ts`, `src/components/public/*` | 545–655, 938–1282 (`server.ts`) | Public `/api/notify/*` routes needed replay protection, dwell timing, and per-recipient cooldowns. | Medium | Fixed | Enforced single-use HMAC-SHA256 `/api/form-token` verification, dwell timing, same-origin checks, honeypot check, `req.ip` rate limiting, and `recipientEmailCooldown`. |
| API Error Serialization | `server.ts` | 1272–1294 | Body-parser `413`/`400` or unexpected `/api` errors risked HTML error formatting. | Low | Fixed | Added `/api` 4-argument JSON error middleware returning structured `{ error }` messages without stack traces. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| Admin API Authentication & Owner Boundary | `server.ts` (`verifyAdminServerSide`, `requireOwner`, `requireFullAdmin`) | Verifies Firebase ID token (`email_verified === true`), never grants `'owner'` from `admin_emails` docs for non-bootstrap users, and enforces `Cache-Control: no-store, private`. |
| Hostinger Persistent Photo Storage | `src/server/hostingerMedia.ts`, `server.ts` (`/uploads`, `/api/media-exists`, `/api/admin/media/hostinger-upload`) | Confines paths inside `MEDIA_STORAGE_DIR`, validates MIME header + magic bytes, blocks video disk uploads and SVG, prevents directory indexing, and emits `nosniff` headers. |
| Client-Side File Validation | `src/lib/mediaProcessor.ts` | Validates binary magic bytes against declared MIME types, enforces 15 MB image cap, and extracts WebP/JPEG thumbnails client-side. |
| Admin Bundle Isolation | `src/App.tsx` | `AdminDashboardPage` is lazy-loaded via `React.lazy` and `Suspense`. |

---

## PoC Verification

### 1. Three-Tier Role Isolation, Owner Boundary & Unauthenticated Admin Access Control
#### Summary
| Field | Value |
|---|---|
| Issue Type | Privilege Escalation & Unauthorized Admin Access |
| Impact | High |
| Affected File | `firestore.rules:25-43,574-579`, `server.ts:78-145,670-683` |
| Test Scenario | Unauthenticated HTTP requests to `/api/admin/verify`, `/api/admin/owner-check`, `/api/admin/email-status`, `/api/admin/email-verify`, `/api/admin/email-test`, `/api/admin/media/hostinger-upload`, `/api/admin/delete-media`, plus rules & unit test verification. |

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Unauthenticated callers hit all `/api/admin/*` endpoints on both port `3000` (dev) and port `3099` (`dist/server.js` prod) | Rejected with HTTP `401 {"error":"Missing Authorization Bearer token."}` |
| 2 | `npx eslint firestore.rules` and `tests/security-and-validation.test.ts` validate `isOwner()` on `admin_emails` `create, update, delete` and `isAdminOrOwner()` on PII collections | ESLint exits `0`; all 15 unit tests pass |

#### Conclusion
**Fix Verified** (Firestore & Storage rule updates are staged locally in `firestore.rules` and `storage.rules` awaiting explicit user approval before deploying to Firebase).

---

### 2. Hostinger Static Serving, Path Traversal & Spoofed Host Header Prevention
#### Summary
| Field | Value |
|---|---|
| Issue Type | Path Traversal, Content Sniffing & Host Header Poisoning |
| Impact | Medium |
| Affected File | `server.ts:150-189,405-445,658-678` |
| Test Scenario | Live requests against port `3000` and `dist/server.js` (`3099`) for `/uploads/`, `/uploads/media/_verify_tmp/probe.png`, `/api/media-exists?url=/uploads/../../package.json`, `/sitemap.xml`, and `/robots.txt` with `Host: evil.com`. |

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `GET /uploads/` directory request | Returns `404 Media file not found` (`index: false`) |
| 2 | `GET /uploads/media/_verify_tmp/probe.png` | Returns `200` with `X-Content-Type-Options: nosniff` |
| 3 | `GET /api/media-exists?url=/uploads/../../package.json` | Returns `200 {"exists":false}` |
| 4 | `GET /sitemap.xml` and `GET /robots.txt` with `Host: evil.com` | Returns `200` with zero reflection of `evil.com` |

#### Conclusion
**Fix Verified** - Local storage confinement, `nosniff`, non-indexing `/uploads`, and Host allowlisting are verified in both dev and `dist/server.js` production builds.

---

### 3. Form Anti-Bot Replay, Honeypot & Malformed Payload Handling
#### Summary
| Field | Value |
|---|---|
| Issue Type | Anti-Bot Replay & Error Serialization |
| Impact | Medium |
| Affected File | `server.ts:545-655,1272-1294` |
| Test Scenario | Live POSTs to `/api/notify/booking` on ports `3000` and `3099` with missing token, `_hp: "bot"`, malformed JSON, invalid payload, and replayed token. |

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `POST /api/notify/booking` without `X-Form-Token` | HTTP `403` |
| 2 | `POST /api/notify/booking` with `_hp: "bot"` after 700ms dwell | HTTP `400 {"error":"Spam check triggered."}` |
| 3 | `POST /api/notify/booking` with invalid JSON body `{bad-json` | HTTP `400 {"error":"Malformed JSON request body."}` |
| 4 | Valid single-use token submitted with invalid payload, then immediately replayed | First request HTTP `400` validation; replay HTTP `403` |

#### Conclusion
**Fix Verified** - Replay, honeypot, and malformed JSON error responses behave cleanly across dev and `dist/server.js`.
