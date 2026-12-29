# Database Schema & Migration Architecture — One Vision. Multiple Innovations.

> **Current Live Status:** Active runtime storage remains **local single-server JSON (`.data/store.json`)**. PostgreSQL is **NOT CONNECTED** in this environment. Do not disable JSON storage or cut over until a live PostgreSQL instance is provisioned, migrations are applied, and reconciliation is independently verified.

## 1. Migration Files

Located under `server/db/migrations/`:

- `001_initial_schema.sql` / `001_initial_schema.down.sql` — Normalized multi-tenant core schema.
- `002_sessions_and_migrations.sql` / `002_sessions_and_migrations.down.sql` — Durable hashed server-side sessions and migration run audit table.

Applied migrations are tracked in `schema_migrations` with SHA-256 checksums to prevent silent edits to previously applied SQL files.

## 2. Normalized Tables

Every tenant-owned table includes `business_id` referencing `businesses(id)` with explicit indexes to support strict server-derived tenant isolation:

| Table | Purpose | Key Indexes / Constraints |
| --- | --- | --- |
| `businesses` | Workspace profile, currency, status (`active`/`suspended`/`deleted`), onboarding | PK `id`, currency check |
| `business_settings` | Tax/GST configuration, invoice prefix, stock & notification preferences | PK/FK `business_id`, tax rate `0–50` |
| `users` | Account credentials (`password_hash`), role, language, theme, `token_version` | Unique `LOWER(email)`, idx `business_id` |
| `customers` | CRM records and recomputed purchase/payment/outstanding aggregates | idx `(business_id, name)` |
| `suppliers` | Supplier profiles and outstanding balances (Phase 10 foundation) | idx `business_id` |
| `products` | Product catalog, SKU, pricing, supplier links | idx `(business_id, sku)` |
| `inventory` | Branch-scoped stock snapshot (`stock_quantity`, `min_stock_level`) | Unique `(business_id, product_id, branch_id)` |
| `stock_movements` | Immutable ledger of `stock_in`, `stock_out`, `sale`, `return`, `adjustment` | idx `(business_id, created_at DESC)` |
| `invoices` | Invoice header, GST breakdown (`cgst`, `sgst`), balance due, cancellation metadata | Unique `(business_id, invoice_number)` |
| `invoice_items` | Normalized line items linked to invoices and optional products | idx `(business_id, invoice_id)` |
| `payments` | Confirmed/pending/refunded payment transactions (manual or gateway) | idx `(business_id, payment_date DESC)` |
| `purchases` | Supplier purchase orders/invoices (Phase 10 foundation) | Unique `(business_id, purchase_number)` |
| `expenses` | Business expenses (`recordType = 'expense'`) | idx `(business_id, transaction_date DESC)` |
| `income` | Non-invoice additional income (`recordType = 'income'`) | idx `(business_id, transaction_date DESC)` |
| `feedback` | Customer feedback items and sentiment labels | idx `(business_id, created_at DESC)` |
| `feedback_analysis` | Saved Gemini feedback analysis reports | idx `(business_id, created_at DESC)` |
| `business_plans` | Generated/edited AI business plans | idx `(business_id, updated_at DESC)` |
| `marketing_content` | Generated/edited AI marketing copy | idx `(business_id, created_at DESC)` |
| `reminders` | Draft/approved/logged/sent payment reminders | idx `(business_id, created_at DESC)` |
| `ai_conversations` | Persisted AI assistant threads | idx `(business_id, updated_at DESC)` |
| `notifications` | In-app business notifications | idx `(business_id, is_read, created_at DESC)` |
| `subscriptions` | SaaS plan tier, billing cycle, status, configurable limits/usage (Phase 7) | Unique `business_id` |
| `audit_logs` | Sensitive action trail per business | idx `(business_id, created_at DESC)` |
| `user_sessions` | Durable server-side sessions storing **SHA-256 token hashes only** | Unique `token_hash`, idx `user_id`, `expires_at` |
| `migration_runs` | Audit log for dry-run, live, and rolled-back JSON-to-PostgreSQL imports | PK `id`, status check |

## 3. Tenant Isolation & Session Security

- `assertTenantBusinessId()` in `server/db/types.ts` rejects missing/empty `businessId` before any tenant-scoped query runs.
- `TenantScopedRepository` in `server/db/repository.ts` binds every query parameter (`$1`, `$2`, ...) and scopes every `SELECT` with `WHERE business_id = $1`.
- `DurableSessionRepository` in `server/db/sessions.ts` never stores raw Bearer tokens — only `sha256(token)` hashes with expiration (`expires_at`) and revocation (`revoked_at`, `revoked_reason`).

## 4. Non-Destructive JSON-to-PostgreSQL Migration Process

1. Provision a PostgreSQL 15+ database and install the optional driver (`npm install pg @types/pg`).
2. Configure `PGHOST`, `PGPORT`, `PGDATABASE`, `PGUSER`, `PGPASSWORD`, and `PGSSLMODE=require`.
3. Run `runMigrations(driver, { dryRun: true })` then `runMigrations(driver, { dryRun: false })`.
4. Run `importJsonStoreToPostgres({ sourcePath, backupDir, driver: null, dryRun: true })` to validate schema, detect duplicates/orphans, and generate the financial & inventory reconciliation report without modifying data.
5. Verify financial totals (`invoicedTotal`, `taxTotal`, `cgstPlusSgst`, `paymentsTotal`, `expensesTotal`, `incomeTotal`, `outstandingTotal`) and inventory totals (`productCount`, `totalStockUnits`, `movementCount`, `inventoryValuationCost`).
6. Only with explicit administrator confirmation (`confirmed: true`), execute `importJsonStoreToPostgres({ ..., dryRun: false, confirmed: true })`.
   - Creates a verified pre-migration backup (`store-pre-pg-migration-<ts>.json`).
   - Inserts all records inside a single PostgreSQL transaction (rolls back automatically on any error).
   - **Never deletes or modifies** the original `.data/store.json`.
   - Supports `rollbackImportedBusinessRecords(driver, runId, businessIds, { confirmed: true })` and `rollbackMigration(driver, version, { confirmed: true })`.
