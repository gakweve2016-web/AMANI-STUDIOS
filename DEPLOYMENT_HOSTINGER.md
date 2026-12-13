# Amani Studio — Production Deployment Guide (Hostinger + Persistent Photo Storage + Hostinger SMTP + Firebase + YouTube)

This guide covers everything needed to run **Amani Studio** on **Hostinger** with persistent photograph storage on Hostinger, transactional emails via **Hostinger SMTP** (`bookings@amanistudios.live`), showcase video streaming via **YouTube**, and structured CMS data + admin authentication on **Firebase Firestore & Authentication**.

---

## Architecture Overview

| Layer | Service | Role |
|---|---|---|
| **Frontend** | React 19 + Vite + Tailwind CSS v4 | Public studio site, SEO, Service pages, Gallery Lightbox, Admin Dashboard |
| **Backend & API** | Node.js + Express (`dist/server.js`) | Form anti-spam, Hostinger SMTP notifications, authenticated photo uploads (`/api/admin/media/hostinger-upload`), `/uploads/*` static serving, SSR meta & dynamic `sitemap.xml` |
| **Hosting** | Hostinger (VPS or Node.js Web App) | Serves built `dist/` SPA and Express `/api/*` + `/uploads/*` routes over HTTPS |
| **Database & Auth** | Firebase Firestore & Authentication | Content, bookings, orders, messages, media metadata (never Base64 photos), 3-tier Admin RBAC |
| **Photograph Storage** | Hostinger Persistent Filesystem (`MEDIA_STORAGE_DIR`) | Permanent storage for photos & thumbnails outside deployment-managed directories (`public_html`, `hbuilds`, `.builds`, `dist`) |
| **Email Provider** | Hostinger SMTP (`smtp.hostinger.com:465`) | Booking requests, client acknowledgements, status updates, and contact inquiry notifications |
| **Video Hosting** | YouTube (`youtube-nocookie.com`) | Streaming showcase reels, service videos & podcast episodes |

---

## 1. Hostinger Persistent Photograph Storage (`MEDIA_STORAGE_DIR`)

Uploaded photographs and generated thumbnails must **never** live inside deployment-managed folders such as `public_html`, `hbuilds`, `.builds`, or `dist`, because Hostinger rebuilds and Git redeployments replace those directories.

### Important Hosting Plan Persistence Note
- **Hostinger VPS (Recommended)**: You have full control over `/var/lib/amani-studio/uploads` or `/home/<user>/amani-media`, which persists indefinitely across Node.js restarts (`pm2`/`systemd`), builds, and Git deployments.
- **Hostinger Shared / Managed Node.js Web App**: Verify whether your plan preserves directories outside the application release folder (`~/amani-media` above `domains/<domain>/`) across Git/build redeployments. Some managed app containers reset local workspace files on redeploy. **Always test persistence before relying on it in production (see Section 5).**

### Setup Steps on Hostinger
1. Create a persistent directory **outside** `public_html`, `hbuilds`, `.builds`, and the app directory, for example:
   ```bash
   mkdir -p /home/u510884073/amani-media/media
   chmod 755 /home/u510884073/amani-media
   ```
   *(Configured production directory: `/home/u510884073/amani-media`.)*
2. Set `MEDIA_STORAGE_DIR=/home/u510884073/amani-media` in your Hostinger Environment Variables.
3. Restart the Node.js application and verify writability from **Admin Dashboard → Media Library → Verify Storage Folder**.

---

## 2. Hostinger Business Email (SMTP) Setup

1. In **Hostinger hPanel → Emails**, ensure the mailbox **`bookings@amanistudios.live`** exists and is active, and verify SPF, DKIM, and DMARC DNS records are active for `amanistudios.live`.
2. Note your Hostinger SMTP connection parameters:
   - **SMTP Host**: `smtp.hostinger.com`
   - **SMTP Port**: `465`
   - **Encryption**: `SSL/TLS` (`SMTP_SECURE=true`)
   - **Username**: `bookings@amanistudios.live`
   - **From Address**: `Amani Studio <bookings@amanistudios.live>`
3. Set `SMTP_PASS` strictly as a server-side environment variable in Hostinger hPanel (never commit `SMTP_PASS` to Git and never expose it with a `VITE_` prefix).

---

## 3. Firebase Production Domain Authorization & Security Rules

1. Open **Firebase Console** → Project `gen-lang-client-0289917712` → **Authentication** → **Settings** → **Authorized domains**.
2. Add your Hostinger domains so Google Sign-In works for administrators (`ADMIN_OWNER_EMAIL=gakweve2016@gmail.com`):
   - `amanistudios.live`
   - `www.amanistudios.live`
3. Confirm `firestore.rules` (and `storage.rules` if needed) is deployed to database `ai-studio-remixamanistudio-3be8b973-120f-492f-813f-4974186bc064` so customer bookings/orders/messages PII and owner-only `admin_emails` management stay protected and media metadata accepts `'hostinger-storage'`.

---

## 4. Build, Start & Environment Variables on Hostinger

- **Framework**: `Express`
- **Runtime / Node.js Version**: `Node.js 22.x`
- **Package Manager**: `npm`
- **Root Directory**: `./`
- **Entry File**: `dist/server.js`
- **Build Command**:
  ```bash
  npm ci && npm run build
  ```
- **Start Command**:
  ```bash
  npm start
  ```
  *(Executes `NODE_ENV=production node dist/server.js`, binding to `0.0.0.0` on `process.env.PORT || 3000`.)*

### Production Environment Variables in Hostinger
```env
NODE_ENV=production
APP_URL=https://amanistudios.live
ALLOWED_HOSTS=amanistudios.live,www.amanistudios.live

# Primary Admin Account (Firebase Auth Google Sign-In)
ADMIN_OWNER_EMAIL=gakweve2016@gmail.com

# Persistent Photograph Directory (outside public_html / hbuilds / .builds / dist)
MEDIA_STORAGE_DIR=/home/u510884073/amani-media

# Hostinger SMTP (bookings@amanistudios.live)
EMAIL_PROVIDER=hostinger
EMAIL_FROM="Amani Studio <bookings@amanistudios.live>"
SMTP_HOST=smtp.hostinger.com
SMTP_PORT=465
SMTP_SECURE=true
SMTP_USER=bookings@amanistudios.live
SMTP_PASS=<your-hostinger-mailbox-password>

# Anti-Spam Form HMAC Secret (generate with: openssl rand -hex 32)
FORM_TOKEN_SECRET=<64-char-random-hex>
```

---

## 5. Post-Deployment Verification & Persistence Test Checklist

1. **Check Server Health**:
   - Visit `https://amanistudios.live/api/health` → confirm HTTP `200`, `"status": "ok"`, `"storageMode": "hostinger-storage"`, `"storageWritable": true`, and `"emailConfigured": true`.
2. **Verify Storage Writability & Persistence Across Restart + Redeploy**:
   - Sign in at `https://amanistudios.live/admin` with `gakweve2016@gmail.com`.
   - Go to **Media Library** → click **Verify Storage Folder** and confirm there is no `Persistence Notice` warning.
   - Upload a test photograph, copy its `/uploads/...` URL, and open it in the browser (HTTP `200`).
   - **Restart** the Node.js app in Hostinger hPanel and verify the uploaded `/uploads/...` photo still loads (`200`).
   - Perform a **redeployment / rebuild** (`npm run build && restart`) and verify the same uploaded `/uploads/...` photo still loads (`200`). If the file disappears after redeploy, move `MEDIA_STORAGE_DIR` outside the deployment directory or host on a Hostinger VPS.
3. **Verify Hostinger SMTP Email**:
   - Go to **Admin → Site Settings** → click **Verify SMTP Connection** and **Send Test Email**.
   - Submit a test booking on the public site and confirm admin notification + client acknowledgement delivery.
4. **Manage Showcase Videos via YouTube**:
   - Add YouTube links in **Admin → Media Library**, **Admin → Gallery**, or **Admin → Services → Videos**.
