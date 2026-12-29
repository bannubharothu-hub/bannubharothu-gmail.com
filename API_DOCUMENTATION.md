# API Documentation — Phases 5–14

All private endpoints require `Authorization: Bearer <token>` and isolate data strictly by `req.auth.businessId`.

## Auth & Capabilities
- `GET /api/auth/capabilities` — Returns `{ isSuperAdmin, planCode, subscriptionStatus }`

## Payment Gateways (Phase 5)
- `GET /api/payment-gateway/config` / `PUT /api/payment-gateway/config`
- `POST /api/payment-gateway/test`
- `GET /api/payment-gateway/orders` / `POST /api/payment-gateway/orders`
- `GET /api/payment-gateway/summary`
- `POST /api/payment-gateway/verify` (HMAC-SHA256 server-side verification)
- `POST /api/payment-gateway/orders/:id/refund` (`confirmed: true`)
- `POST /api/payment-gateway/webhooks/:provider` (public, HMAC verified + event dedup)

## Communications (Phase 6)
- `GET/PUT /api/communications/config`
- `GET /api/communications/templates?language=en|te|hi`
- `GET/PUT /api/communications/preferences`
- `GET /api/communications/history`, `POST /api/communications/send`, `POST /api/communications/history/:id/retry`

## Subscriptions (Phase 7)
- `GET /api/subscriptions/plans`, `GET /api/subscriptions/current`, `GET /api/subscriptions/usage`
- `POST /api/subscriptions/change-plan`, `POST /api/subscriptions/cancel`

## Super Admin (Phase 8 — `requireSuperAdmin`)
- `GET /api/admin/overview`, `GET /api/admin/businesses`
- `PUT /api/admin/businesses/:id/status` (`confirmed: true`), `PUT /api/admin/businesses/:id/plan`
- `GET /api/admin/plans`, `PUT /api/admin/plans/:code`
- `GET /api/admin/support-tickets`, `PUT /api/admin/support-tickets/:id`

## AI Business Intelligence (Phase 9)
- `GET /api/ai-bi/insights`
- `POST /api/ai-bi/generate`

## Advanced Operations (Phase 10)
- `GET/POST /api/branches`, `GET /api/branches/comparison`
- `GET/POST /api/employees`, `POST /api/employees/:id/revoke`
- `GET/POST /api/suppliers`
- `GET/POST /api/purchases`, `POST /api/purchases/:id/receive|pay|return`
- `GET/POST /api/recurring-invoices`
- `GET/POST /api/invoice-notes`
- `GET /api/reports/accounting`

## Integrations & Automations (Phase 12)
- `GET /api/integrations`, `PUT /api/integrations/:key`
- `GET /api/automations`, `PUT /api/automations/:id`, `POST /api/automations/:id/run`

## Privacy, Support & Public (Phases 13–14)
- `GET/PUT /api/privacy/settings`
- `GET/POST /api/support/tickets`
- `GET /api/public/plans`, `POST /api/public/contact`
