# Deployment Guide — One Vision. Multiple Innovations.

> **IMPORTANT STORAGE LIMITATION:** This application uses a local JSON database (`.data/store.json` or `ONE_VISION_DATA_DIR/store.json`). It is intended for **single-server deployments** backed by a persistent disk volume. **Do not run multiple instances or auto-scale horizontally against the same storage directory.** A built-in instance lock prevents a second server process from opening the same directory.

---

## 1. Prerequisites

- **Node.js 22+** (LTS recommended) and `npm`
- A **persistent disk volume** attached to the host/container (never use temporary `/tmp` storage for business data)
- A valid **Google Gemini API key** (`GEMINI_API_KEY`) for server-side AI modules
- A cryptographically random **session signing secret** (`SESSION_SECRET`, minimum 32 characters)
- A reverse proxy or platform TLS terminator for **HTTPS** in production

---

## 2. Environment Variables

Copy `.env.example` to your platform's secret manager or server environment file. Never commit real secrets to version control.

| Variable | Required in Production | Description |
| --- | --- | --- |
| `NODE_ENV` | Yes | Must be set to `production` |
| `GEMINI_API_KEY` | Yes | Server-side Gemini API key (never exposed to browser) |
| `SESSION_SECRET` | Yes | Minimum 32 random characters for HMAC-SHA256 session tokens |
| `PORT` | No (default `3000`) | HTTP listen port (`1`–`65535`) |
| `APP_URL` | Recommended | Public canonical URL (e.g., `https://app.example.com`) added to CORS allowlist |
| `ALLOWED_ORIGINS` | Optional | Comma-separated additional approved browser origins (wildcards `*` are rejected in production) |
| `ONE_VISION_DATA_DIR` | Recommended | Absolute path on a persistent disk volume for `store.json` and `backups/` |
| `TRUST_PROXY` | Optional (default `1` in prod) | Reverse proxy hop count (`1`, `true`, `false`) so `req.ip` and HTTPS detection work behind proxies |
| `API_RATE_LIMIT_MAX` | Optional (default `120`) | Global `/api/*` requests per minute per client IP |
| `LOG_LEVEL` | Optional (default `info`) | Structured JSON log threshold: `debug`, `info`, `warn`, `error` |
| `CREDENTIALS_ENCRYPTION_KEY` | Recommended in Prod | 32+ char secret for AES-256-GCM provider credentials (falls back to `SESSION_SECRET` if unset) |
| `SUPER_ADMIN_EMAILS` | Optional | Comma-separated lowercase allowlist of emails granted Super Admin dashboard access |

Generate a strong `SESSION_SECRET`:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

The server validates required variables at startup and exits with a clear error message if `GEMINI_API_KEY`, `SESSION_SECRET`, or `NODE_ENV` is invalid, missing, or uses a placeholder/weak value in production.

---

## 3. Production Build

Install dependencies, type-check, build the frontend bundle, and compile the server entry point:

```bash
npm install
npm run lint
npm run build
npm run build:server
```

- `npm run build` compiles the React/Vite frontend into `dist/` (and copies `src/assets/`).
- `npm run build:server` bundles `server.ts` into `server.mjs` with external `node_modules` for reliable execution on standard Node.js runtimes.

---

## 4. Starting the Server

Recommended production start (using the compiled bundle):

```bash
NODE_ENV=production \
GEMINI_API_KEY="<your-key>" \
SESSION_SECRET="<your-48-byte-hex-secret>" \
ONE_VISION_DATA_DIR="/var/lib/one-vision/data" \
APP_URL="https://app.example.com" \
npm run start:prod
```

Alternatively, `npm start` executes `node server.ts` directly (for runtimes supporting native TypeScript execution / platform runners), or `npx tsx server.ts` can be used in container setups where `tsx` is installed.

Run exactly **one server instance** per `ONE_VISION_DATA_DIR`.

---

## 5. Persistent Disk Configuration

By default, business records and backups are written to `./.data` inside the application working directory.

For production:

1. Attach a persistent volume (e.g., `/var/lib/one-vision/data`).
2. Ensure the Node.js process user has read and write permissions (`chmod 700 /var/lib/one-vision/data`).
3. Set `ONE_VISION_DATA_DIR=/var/lib/one-vision/data`.
4. Avoid pointing storage at `/tmp`, `/var/tmp`, or ephemeral container filesystems. The server detects temporary locations on startup, emits a warning in logs, and flags `tempStorageWarning: true` on `/api/health`.

On startup, the server verifies read/write access with an atomic probe file and acquires `.instance.lock` to prevent concurrent instances from writing to the same JSON file.

---

## 6. HTTPS and Domain Setup

Terminate TLS/HTTPS at your hosting platform, load balancer, or reverse proxy (e.g., Nginx, Caddy, Cloudflare Tunnel) and forward requests to `http://127.0.0.1:3000` with standard forwarding headers:

- `X-Forwarded-Proto: https`
- `X-Forwarded-For: <client-ip>`
- `Host: <your-domain>`

When `NODE_ENV=production` and requests arrive over HTTPS, the server automatically adds `Strict-Transport-Security`, `Content-Security-Policy`, `X-Content-Type-Options`, `Referrer-Policy`, `X-DNS-Prefetch-Control`, `X-Permitted-Cross-Domain-Policies`, and `Permissions-Policy`.

Set `APP_URL` to your exact HTTPS domain (e.g., `https://app.example.com`) so CORS accepts your frontend origin while rejecting unauthorized cross-origin API calls with HTTP `403`.

---

## 7. Backup and Restore

- **Atomic writes:** Every store mutation writes to a temporary file (`0600`), calls `fsync`, and atomically renames it to `store.json`.
- **Automatic backups:** The server creates validated backups under `<DATA_DIR>/backups/` before risky operations (`pre-demo-seed`, `pre-restore`, `pre-delete`) and automatically retains the **15 most recent backups**.
- **Corrupt file protection:** If `store.json` is unreadable or invalid JSON on startup, it is preserved as `store.corrupt.<timestamp>.json` (never silently overwritten), and the server attempts recovery from the latest valid backup.
- **Workspace export & restore:** Business owners can export a JSON snapshot and restore it with schema validation and preview confirmation under **Settings → Data & Backup**.
- **Off-host backups:** Schedule periodic snapshots of your persistent volume (or copy `<DATA_DIR>/backups/`) to off-server encrypted storage.

---

## 8. Health Monitoring & Logging

Configure your hosting platform or uptime monitor against these unauthenticated, secret-free endpoints:

- **Liveness:** `GET /api/health` — Returns `200` with `{ ok: true, data: { status: "ok", uptimeSeconds, aiConfigured, storageMode, singleServerOnly, storageRecovered, tempStorageWarning } }`.
- **Readiness:** `GET /api/ready` — Returns `200` when configuration is valid, storage is readable/writable, and the single-instance lock is held; returns `503` otherwise.

The server outputs **structured JSON logs** to stdout/stderr with request IDs (`X-Request-Id`), HTTP status, duration in milliseconds, startup/shutdown events, and redacted sensitive fields (passwords, tokens, API keys, and cookies are automatically masked). Health probe polling is suppressed from request logs unless it returns an error (`>= 400`).

---

## 9. Server Restart & Session Behavior

- Authentication uses HMAC-SHA256 signed Bearer tokens stored **in browser memory** (not `localStorage` or cookies), with server-side logout revocation and password-change token rotation (`tokenVersion`).
- When the server restarts:
  - In-memory revocation records clear and, if `SESSION_SECRET` is unchanged, previously issued unexpired tokens continue to be validated against `tokenVersion`.
  - If `SESSION_SECRET` changes (or is unset in development, which uses an ephemeral secret), all previously issued tokens are immediately rejected with HTTP `401` (`Session expired or invalid. Please sign in again.`).
  - Reloading the browser tab clears the in-memory token and asks the user to sign in again.
- On `SIGTERM` or `SIGINT`, the server stops accepting new requests, drains active connections (up to 10 seconds), releases `.instance.lock`, and exits cleanly with code `0`.

---

## 10. Troubleshooting

- **Startup fails with `Startup configuration validation failed`:** Check that `NODE_ENV=production`, `GEMINI_API_KEY` is real (not a placeholder), `SESSION_SECRET` is at least 32 random characters with high entropy, and `ALLOWED_ORIGINS` contains no `*` wildcard.
- **Startup fails with `Another server instance is already using this JSON storage directory`:** Ensure only one process points to `ONE_VISION_DATA_DIR`. If a previous process crashed unexpectedly, remove a stale lock only after confirming no running server PID owns it.
- **`/api/ready` returns `503`:** Check directory ownership/write permissions on `ONE_VISION_DATA_DIR` and confirm no configuration errors were logged on startup.
- **CORS `403 Origin not allowed`:** Ensure `APP_URL` or `ALLOWED_ORIGINS` matches the exact browser origin (scheme + domain + non-default port, no trailing slash).
- **AI endpoints return `502`:** Confirm `GEMINI_API_KEY` is valid and has quota; check structured server logs for the error event without printing secrets.
- **Rate limit `429`:** Respect the `Retry-After` response header or tune `API_RATE_LIMIT_MAX` behind shared office NATs.
