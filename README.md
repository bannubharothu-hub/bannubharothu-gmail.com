# One Vision. Multiple Innovations.

**Tagline:** One Platform. Infinite Business Possibilities.

An AI-powered, multilingual (English, Telugu `తెలుగు`, Hindi `हिन्दी`), multi-tenant small business management SaaS platform built with React, TypeScript, Tailwind CSS, Express, Zod, Recharts, and server-side Gemini AI.

## Current Active Architecture
- **Frontend**: React 19 SPA on Vite with dark/light theme support, responsive mobile navigation, and installable PWA manifest/service worker.
- **Backend**: Express REST API (`server.ts`, `server/*.ts`) with strict server-derived `businessId` tenant isolation, AES-256-GCM credential encryption, HMAC-SHA256 verification, rate limiting, security headers, and structured logging.
- **Active Storage**: Local single-server atomic JSON store (`.data/store.json`) with automatic rotating backups and instance lock. PostgreSQL migration architecture is prepared in `server/db/` (**NOT CONNECTED**).
- **External Integrations**: Payment gateways (Razorpay/Stripe) and messaging providers (Resend/SendGrid/WhatsApp/SMS) have complete encrypted configuration, webhook verification, and queue/history infrastructure, and remain honestly labeled **NOT CONNECTED** until live credentials are verified.

## Scripts
- `npm run dev` — Start development server (Express + Vite middleware on port 3000)
- `npm run lint` — TypeScript check (`tsc --noEmit`)
- `npm run build` — Build frontend production bundle into `dist/`
- `npm run build:server` — Bundle production server into `server.mjs`
- `npm test` — Run all automated test suites (Phases 2–14)
- `npm run start:prod` — Start bundled production server

## Documentation
- `PHASE_PROGRESS.md` — Phase-by-phase honest completion status
- `DEPLOYMENT.md` — Production environment & infrastructure guide
- `DATABASE_SCHEMA.md` — PostgreSQL migration schema reference
- `SECURITY.md` — Security architecture, encryption, and DPDP controls
- `API_DOCUMENTATION.md` — REST API endpoints overview
- `ADMIN_GUIDE.md` — Super Admin setup & governance guide
- `USER_GUIDE.md` — Business owner quick-start guide
