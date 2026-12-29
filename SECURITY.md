# Security & Privacy Architecture

## Authentication & Tenant Isolation
- Passwords hashed with `crypto.scrypt` + random per-user salt, verified with `crypto.timingSafeEqual`.
- HMAC-signed session tokens with expiry, `jti` revocation on logout, and `tokenVersion` rotation.
- Every private endpoint derives `businessId` strictly from the verified session token — never from client payloads or URLs.

## Encryption & Webhooks
- External API keys, payment secrets, and webhook secrets are encrypted with **AES-256-GCM** (`server/crypto.ts`) using `CREDENTIALS_ENCRYPTION_KEY` (or `SESSION_SECRET` fallback).
- Secrets are never returned in API responses or bundled into frontend assets.
- Payment verification and webhooks validate HMAC-SHA256 signatures in constant time and deduplicate webhook `eventId` values.

## Privacy & DPDP Controls
- Per-workspace consent flags (`analyticsConsent`, `marketingConsent`, `aiProcessingConsent`) and retention days (`30–3650`).
- Full JSON export, validated backup restore with automatic pre-restore snapshot, and complete cross-collection deletion (`deleteBusinessCompletely`).

## Honest Known Limitations
- Active storage is local single-server JSON (`.data/store.json`); PostgreSQL live cutover awaits a provisioned DB host.
- External payment/messaging providers remain **NOT CONNECTED** until verified merchant credentials are configured.
