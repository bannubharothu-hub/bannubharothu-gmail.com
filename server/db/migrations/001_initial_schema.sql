-- =============================================================================
-- One Vision. Multiple Innovations. — PostgreSQL Migration 001 (UP)
-- Normalized multi-tenant SaaS schema preserving all existing .data/store.json
-- modules plus Phase 4–10 foundation tables (suppliers, purchases, subscriptions).
-- Every tenant-owned table includes business_id with foreign key + index.
-- =============================================================================

CREATE TABLE IF NOT EXISTS businesses (
  id                  TEXT PRIMARY KEY,
  owner_user_id       TEXT,
  business_name       VARCHAR(150) NOT NULL,
  category            VARCHAR(100) NOT NULL DEFAULT '',
  location            VARCHAR(200) NOT NULL DEFAULT '',
  address             VARCHAR(300) NOT NULL DEFAULT '',
  city                VARCHAR(100) NOT NULL DEFAULT '',
  state               VARCHAR(100) NOT NULL DEFAULT '',
  postal_code         VARCHAR(20)  NOT NULL DEFAULT '',
  country             VARCHAR(100) NOT NULL DEFAULT 'India',
  phone               VARCHAR(40)  NOT NULL DEFAULT '',
  email               VARCHAR(180) NOT NULL DEFAULT '',
  currency            VARCHAR(3)   NOT NULL DEFAULT 'INR'
                      CHECK (currency IN ('INR', 'USD', 'EUR', 'GBP', 'AED')),
  logo_data_url       TEXT         NOT NULL DEFAULT '',
  status              VARCHAR(20)  NOT NULL DEFAULT 'active'
                      CHECK (status IN ('active', 'suspended', 'deleted')),
  onboarding_completed BOOLEAN     NOT NULL DEFAULT FALSE,
  onboarding_step     INTEGER      NOT NULL DEFAULT 1 CHECK (onboarding_step BETWEEN 1 AND 8),
  demo_mode_active    BOOLEAN      NOT NULL DEFAULT FALSE,
  created_at          TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS business_settings (
  business_id         TEXT         PRIMARY KEY REFERENCES businesses(id) ON DELETE CASCADE,
  tax_enabled         BOOLEAN      NOT NULL DEFAULT TRUE,
  tax_name            VARCHAR(30)  NOT NULL DEFAULT 'GST',
  tax_rate            NUMERIC(5,2) NOT NULL DEFAULT 18.00 CHECK (tax_rate >= 0 AND tax_rate <= 50),
  gst_number          VARCHAR(40)  NOT NULL DEFAULT '',
  include_tax_in_price BOOLEAN     NOT NULL DEFAULT FALSE,
  allow_negative_stock BOOLEAN     NOT NULL DEFAULT FALSE,
  invoice_prefix      VARCHAR(12)  NOT NULL DEFAULT 'INV',
  notify_low_stock    BOOLEAN      NOT NULL DEFAULT TRUE,
  notify_payment_reminders BOOLEAN NOT NULL DEFAULT TRUE,
  notify_invoice_activity BOOLEAN  NOT NULL DEFAULT TRUE,
  notify_ai_updates   BOOLEAN      NOT NULL DEFAULT TRUE,
  updated_at          TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS users (
  id                  TEXT PRIMARY KEY,
  business_id         TEXT         NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  owner_name          VARCHAR(120) NOT NULL,
  email               VARCHAR(180) NOT NULL,
  phone               VARCHAR(40)  NOT NULL DEFAULT '',
  role                VARCHAR(32)  NOT NULL DEFAULT 'owner'
                      CHECK (role IN ('owner', 'admin', 'manager', 'accountant', 'sales_staff', 'inventory_staff', 'viewer', 'super_admin')),
  preferred_language  VARCHAR(2)   NOT NULL DEFAULT 'en' CHECK (preferred_language IN ('en', 'te', 'hi')),
  theme               VARCHAR(10)  NOT NULL DEFAULT 'dark' CHECK (theme IN ('dark', 'light')),
  password_hash       TEXT         NOT NULL,
  token_version       INTEGER      NOT NULL DEFAULT 0 CHECK (token_version >= 0),
  is_active           BOOLEAN      NOT NULL DEFAULT TRUE,
  created_at          TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_lower ON users (LOWER(email));
CREATE INDEX IF NOT EXISTS idx_users_business_id ON users (business_id);

CREATE TABLE IF NOT EXISTS customers (
  id                  TEXT PRIMARY KEY,
  business_id         TEXT         NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  name                VARCHAR(160) NOT NULL,
  email               VARCHAR(180) NOT NULL DEFAULT '',
  phone               VARCHAR(40)  NOT NULL DEFAULT '',
  address             VARCHAR(300) NOT NULL DEFAULT '',
  category            VARCHAR(20)  NOT NULL DEFAULT 'regular'
                      CHECK (category IN ('retail', 'wholesale', 'vip', 'regular', 'lead')),
  notes               TEXT         NOT NULL DEFAULT '',
  follow_up_date      VARCHAR(20)  NOT NULL DEFAULT '',
  total_purchases     NUMERIC(14,2) NOT NULL DEFAULT 0.00,
  total_payments      NUMERIC(14,2) NOT NULL DEFAULT 0.00,
  outstanding_amount  NUMERIC(14,2) NOT NULL DEFAULT 0.00,
  invoice_count       INTEGER      NOT NULL DEFAULT 0,
  created_by          TEXT         REFERENCES users(id) ON DELETE SET NULL,
  created_at          TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_customers_business_id ON customers (business_id);
CREATE INDEX IF NOT EXISTS idx_customers_business_name ON customers (business_id, name);

CREATE TABLE IF NOT EXISTS suppliers (
  id                  TEXT PRIMARY KEY,
  business_id         TEXT         NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  name                VARCHAR(160) NOT NULL,
  contact_name        VARCHAR(120) NOT NULL DEFAULT '',
  email               VARCHAR(180) NOT NULL DEFAULT '',
  phone               VARCHAR(40)  NOT NULL DEFAULT '',
  address             VARCHAR(300) NOT NULL DEFAULT '',
  gst_number          VARCHAR(40)  NOT NULL DEFAULT '',
  outstanding_balance NUMERIC(14,2) NOT NULL DEFAULT 0.00,
  notes               TEXT         NOT NULL DEFAULT '',
  created_by          TEXT         REFERENCES users(id) ON DELETE SET NULL,
  created_at          TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_suppliers_business_id ON suppliers (business_id);

CREATE TABLE IF NOT EXISTS products (
  id                  TEXT PRIMARY KEY,
  business_id         TEXT         NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  supplier_id         TEXT         REFERENCES suppliers(id) ON DELETE SET NULL,
  name                VARCHAR(160) NOT NULL,
  category            VARCHAR(100) NOT NULL,
  sku                 VARCHAR(80)  NOT NULL DEFAULT '',
  barcode             VARCHAR(80)  NOT NULL DEFAULT '',
  supplier_name       VARCHAR(150) NOT NULL DEFAULT '',
  supplier_contact    VARCHAR(100) NOT NULL DEFAULT '',
  purchase_price      NUMERIC(14,2) NOT NULL DEFAULT 0.00 CHECK (purchase_price >= 0),
  selling_price       NUMERIC(14,2) NOT NULL DEFAULT 0.00 CHECK (selling_price >= 0),
  unit                VARCHAR(30)  NOT NULL DEFAULT 'pcs',
  image_url           TEXT         NOT NULL DEFAULT '',
  description         TEXT         NOT NULL DEFAULT '',
  created_by          TEXT         REFERENCES users(id) ON DELETE SET NULL,
  created_at          TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_products_business_id ON products (business_id);
CREATE INDEX IF NOT EXISTS idx_products_business_sku ON products (business_id, sku);

-- Normalized inventory snapshot separated from product catalog for multi-branch extensibility
CREATE TABLE IF NOT EXISTS inventory (
  id                  TEXT PRIMARY KEY,
  business_id         TEXT         NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  product_id          TEXT         NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  branch_id           TEXT         NOT NULL DEFAULT 'default',
  stock_quantity      NUMERIC(14,3) NOT NULL DEFAULT 0,
  min_stock_level     NUMERIC(14,3) NOT NULL DEFAULT 0 CHECK (min_stock_level >= 0),
  updated_at          TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  UNIQUE (business_id, product_id, branch_id)
);
CREATE INDEX IF NOT EXISTS idx_inventory_business_id ON inventory (business_id);
CREATE INDEX IF NOT EXISTS idx_inventory_low_stock ON inventory (business_id, stock_quantity, min_stock_level);

CREATE TABLE IF NOT EXISTS stock_movements (
  id                  TEXT PRIMARY KEY,
  business_id         TEXT         NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  product_id          TEXT         NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  product_name        VARCHAR(160) NOT NULL,
  branch_id           TEXT         NOT NULL DEFAULT 'default',
  type                VARCHAR(20)  NOT NULL
                      CHECK (type IN ('stock_in', 'stock_out', 'sale', 'return', 'adjustment')),
  quantity            NUMERIC(14,3) NOT NULL,
  previous_stock      NUMERIC(14,3) NOT NULL,
  new_stock           NUMERIC(14,3) NOT NULL,
  reference_id        TEXT         NOT NULL DEFAULT '',
  reference_label     VARCHAR(120) NOT NULL DEFAULT '',
  notes               TEXT         NOT NULL DEFAULT '',
  created_by          TEXT         REFERENCES users(id) ON DELETE SET NULL,
  created_at          TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_stock_movements_business_id ON stock_movements (business_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_stock_movements_product_id ON stock_movements (business_id, product_id);

CREATE TABLE IF NOT EXISTS invoices (
  id                  TEXT PRIMARY KEY,
  business_id         TEXT         NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  customer_id         TEXT         NOT NULL REFERENCES customers(id) ON DELETE RESTRICT,
  invoice_number      VARCHAR(40)  NOT NULL,
  invoice_date        DATE         NOT NULL,
  due_date            DATE         NOT NULL,
  customer_name       VARCHAR(160) NOT NULL,
  customer_email      VARCHAR(180) NOT NULL DEFAULT '',
  customer_phone      VARCHAR(40)  NOT NULL DEFAULT '',
  customer_address    VARCHAR(300) NOT NULL DEFAULT '',
  subtotal            NUMERIC(14,2) NOT NULL DEFAULT 0.00 CHECK (subtotal >= 0),
  discount_total      NUMERIC(14,2) NOT NULL DEFAULT 0.00 CHECK (discount_total >= 0),
  tax_total           NUMERIC(14,2) NOT NULL DEFAULT 0.00 CHECK (tax_total >= 0),
  cgst                NUMERIC(14,2) NOT NULL DEFAULT 0.00 CHECK (cgst >= 0),
  sgst                NUMERIC(14,2) NOT NULL DEFAULT 0.00 CHECK (sgst >= 0),
  total               NUMERIC(14,2) NOT NULL DEFAULT 0.00 CHECK (total >= 0),
  amount_paid         NUMERIC(14,2) NOT NULL DEFAULT 0.00 CHECK (amount_paid >= 0),
  balance_due         NUMERIC(14,2) NOT NULL DEFAULT 0.00 CHECK (balance_due >= 0),
  status              VARCHAR(20)  NOT NULL DEFAULT 'draft'
                      CHECK (status IN ('draft', 'sent', 'partial', 'paid', 'overdue', 'cancelled')),
  inventory_deducted  BOOLEAN      NOT NULL DEFAULT FALSE,
  deducted_items_json JSONB        NOT NULL DEFAULT '[]'::jsonb,
  cancelled_at        TIMESTAMPTZ,
  cancel_reason       TEXT,
  notes               TEXT         NOT NULL DEFAULT '',
  terms               TEXT         NOT NULL DEFAULT '',
  created_by          TEXT         REFERENCES users(id) ON DELETE SET NULL,
  created_at          TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  UNIQUE (business_id, invoice_number)
);
CREATE INDEX IF NOT EXISTS idx_invoices_business_date ON invoices (business_id, invoice_date DESC);
CREATE INDEX IF NOT EXISTS idx_invoices_business_status ON invoices (business_id, status);
CREATE INDEX IF NOT EXISTS idx_invoices_customer_id ON invoices (business_id, customer_id);

CREATE TABLE IF NOT EXISTS invoice_items (
  id                  TEXT PRIMARY KEY,
  business_id         TEXT         NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  invoice_id          TEXT         NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  product_id          TEXT         REFERENCES products(id) ON DELETE SET NULL,
  name                VARCHAR(160) NOT NULL,
  description         TEXT         NOT NULL DEFAULT '',
  quantity            NUMERIC(14,3) NOT NULL CHECK (quantity > 0),
  unit_price          NUMERIC(14,2) NOT NULL CHECK (unit_price >= 0),
  discount_percent    NUMERIC(5,2) NOT NULL DEFAULT 0.00 CHECK (discount_percent >= 0 AND discount_percent <= 100),
  tax_rate            NUMERIC(5,2) NOT NULL DEFAULT 0.00 CHECK (tax_rate >= 0 AND tax_rate <= 50),
  line_subtotal       NUMERIC(14,2) NOT NULL DEFAULT 0.00,
  line_tax            NUMERIC(14,2) NOT NULL DEFAULT 0.00,
  line_total          NUMERIC(14,2) NOT NULL DEFAULT 0.00
);
CREATE INDEX IF NOT EXISTS idx_invoice_items_invoice_id ON invoice_items (business_id, invoice_id);
CREATE INDEX IF NOT EXISTS idx_invoice_items_product_id ON invoice_items (business_id, product_id);

CREATE TABLE IF NOT EXISTS payments (
  id                  TEXT PRIMARY KEY,
  business_id         TEXT         NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  invoice_id          TEXT         NOT NULL REFERENCES invoices(id) ON DELETE RESTRICT,
  customer_id         TEXT         NOT NULL REFERENCES customers(id) ON DELETE RESTRICT,
  invoice_number      VARCHAR(40)  NOT NULL,
  customer_name       VARCHAR(160) NOT NULL,
  amount              NUMERIC(14,2) NOT NULL CHECK (amount > 0),
  method              VARCHAR(20)  NOT NULL
                      CHECK (method IN ('cash', 'upi', 'card', 'bank_transfer', 'cheque', 'other')),
  reference           VARCHAR(120) NOT NULL DEFAULT '',
  notes               TEXT         NOT NULL DEFAULT '',
  payment_date        DATE         NOT NULL,
  provider            VARCHAR(24)  NOT NULL DEFAULT 'manual',
  provider_payment_id VARCHAR(120),
  is_test_mode        BOOLEAN      NOT NULL DEFAULT FALSE,
  status              VARCHAR(20)  NOT NULL DEFAULT 'confirmed'
                      CHECK (status IN ('pending', 'confirmed', 'failed', 'refunded', 'cancelled')),
  created_by          TEXT         REFERENCES users(id) ON DELETE SET NULL,
  created_at          TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_payments_business_date ON payments (business_id, payment_date DESC);
CREATE INDEX IF NOT EXISTS idx_payments_invoice_id ON payments (business_id, invoice_id);

CREATE TABLE IF NOT EXISTS purchases (
  id                  TEXT PRIMARY KEY,
  business_id         TEXT         NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  supplier_id         TEXT         REFERENCES suppliers(id) ON DELETE SET NULL,
  purchase_number     VARCHAR(40)  NOT NULL,
  purchase_date       DATE         NOT NULL,
  supplier_name       VARCHAR(160) NOT NULL,
  items_json          JSONB        NOT NULL DEFAULT '[]'::jsonb,
  subtotal            NUMERIC(14,2) NOT NULL DEFAULT 0.00 CHECK (subtotal >= 0),
  tax_total           NUMERIC(14,2) NOT NULL DEFAULT 0.00 CHECK (tax_total >= 0),
  total               NUMERIC(14,2) NOT NULL DEFAULT 0.00 CHECK (total >= 0),
  amount_paid         NUMERIC(14,2) NOT NULL DEFAULT 0.00 CHECK (amount_paid >= 0),
  balance_due         NUMERIC(14,2) NOT NULL DEFAULT 0.00 CHECK (balance_due >= 0),
  status              VARCHAR(20)  NOT NULL DEFAULT 'ordered'
                      CHECK (status IN ('draft', 'ordered', 'received', 'partial', 'paid', 'returned', 'cancelled')),
  notes               TEXT         NOT NULL DEFAULT '',
  created_by          TEXT         REFERENCES users(id) ON DELETE SET NULL,
  created_at          TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  UNIQUE (business_id, purchase_number)
);
CREATE INDEX IF NOT EXISTS idx_purchases_business_date ON purchases (business_id, purchase_date DESC);

CREATE TABLE IF NOT EXISTS expenses (
  id                  TEXT PRIMARY KEY,
  business_id         TEXT         NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  title               VARCHAR(160) NOT NULL,
  category            VARCHAR(100) NOT NULL,
  amount              NUMERIC(14,2) NOT NULL CHECK (amount > 0),
  transaction_date    DATE         NOT NULL,
  payment_method      VARCHAR(20)  NOT NULL
                      CHECK (payment_method IN ('cash', 'upi', 'card', 'bank_transfer', 'cheque', 'other')),
  notes               TEXT         NOT NULL DEFAULT '',
  receipt_name        VARCHAR(180) NOT NULL DEFAULT '',
  created_by          TEXT         REFERENCES users(id) ON DELETE SET NULL,
  created_at          TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_expenses_business_date ON expenses (business_id, transaction_date DESC);

CREATE TABLE IF NOT EXISTS income (
  id                  TEXT PRIMARY KEY,
  business_id         TEXT         NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  title               VARCHAR(160) NOT NULL,
  category            VARCHAR(100) NOT NULL,
  amount              NUMERIC(14,2) NOT NULL CHECK (amount > 0),
  transaction_date    DATE         NOT NULL,
  payment_method      VARCHAR(20)  NOT NULL
                      CHECK (payment_method IN ('cash', 'upi', 'card', 'bank_transfer', 'cheque', 'other')),
  notes               TEXT         NOT NULL DEFAULT '',
  receipt_name        VARCHAR(180) NOT NULL DEFAULT '',
  created_by          TEXT         REFERENCES users(id) ON DELETE SET NULL,
  created_at          TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_income_business_date ON income (business_id, transaction_date DESC);

CREATE TABLE IF NOT EXISTS feedback (
  id                  TEXT PRIMARY KEY,
  business_id         TEXT         NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  customer_name       VARCHAR(120) NOT NULL DEFAULT 'Anonymous',
  product_or_service  VARCHAR(150) NOT NULL DEFAULT 'General',
  rating              INTEGER      CHECK (rating IS NULL OR (rating >= 1 AND rating <= 5)),
  source              VARCHAR(16)  NOT NULL DEFAULT 'manual' CHECK (source IN ('manual', 'csv')),
  comment             TEXT         NOT NULL,
  sentiment           VARCHAR(16)  CHECK (sentiment IS NULL OR sentiment IN ('Positive', 'Negative', 'Neutral', 'Mixed')),
  submitted_at        VARCHAR(20)  NOT NULL,
  created_by          TEXT         REFERENCES users(id) ON DELETE SET NULL,
  created_at          TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_feedback_business_id ON feedback (business_id, created_at DESC);

CREATE TABLE IF NOT EXISTS feedback_analysis (
  id                  TEXT PRIMARY KEY,
  business_id         TEXT         NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  language            VARCHAR(2)   NOT NULL CHECK (language IN ('en', 'te', 'hi')),
  feedback_count      INTEGER      NOT NULL DEFAULT 0,
  overall_sentiment   VARCHAR(16)  NOT NULL CHECK (overall_sentiment IN ('Positive', 'Negative', 'Neutral', 'Mixed')),
  payload_json        JSONB        NOT NULL,
  created_at          TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_feedback_analysis_business_id ON feedback_analysis (business_id, created_at DESC);

CREATE TABLE IF NOT EXISTS business_plans (
  id                  TEXT PRIMARY KEY,
  business_id         TEXT         NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  business_name       VARCHAR(160) NOT NULL,
  category            VARCHAR(100) NOT NULL,
  language            VARCHAR(2)   NOT NULL CHECK (language IN ('en', 'te', 'hi')),
  startup_budget      NUMERIC(14,2) NOT NULL DEFAULT 0.00,
  payload_json        JSONB        NOT NULL,
  created_by          TEXT         REFERENCES users(id) ON DELETE SET NULL,
  created_at          TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_business_plans_business_id ON business_plans (business_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS marketing_content (
  id                  TEXT PRIMARY KEY,
  business_id         TEXT         NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  product_name        VARCHAR(160) NOT NULL,
  platform            VARCHAR(40)  NOT NULL,
  language            VARCHAR(2)   NOT NULL CHECK (language IN ('en', 'te', 'hi')),
  payload_json        JSONB        NOT NULL,
  created_by          TEXT         REFERENCES users(id) ON DELETE SET NULL,
  created_at          TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_marketing_content_business_id ON marketing_content (business_id, created_at DESC);

CREATE TABLE IF NOT EXISTS reminders (
  id                  TEXT PRIMARY KEY,
  business_id         TEXT         NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  invoice_id          TEXT         REFERENCES invoices(id) ON DELETE SET NULL,
  customer_id         TEXT         REFERENCES customers(id) ON DELETE SET NULL,
  invoice_number      VARCHAR(40)  NOT NULL DEFAULT '',
  customer_name       VARCHAR(160) NOT NULL DEFAULT '',
  amount_due          NUMERIC(14,2) NOT NULL DEFAULT 0.00,
  due_date            VARCHAR(20)  NOT NULL DEFAULT '',
  channel             VARCHAR(24)  NOT NULL CHECK (channel IN ('manual', 'email_draft', 'whatsapp_draft', 'email', 'whatsapp')),
  language            VARCHAR(2)   NOT NULL CHECK (language IN ('en', 'te', 'hi')),
  message             TEXT         NOT NULL,
  status              VARCHAR(20)  NOT NULL CHECK (status IN ('draft', 'approved', 'logged', 'sent', 'failed', 'cancelled')),
  delivery_note       TEXT         NOT NULL DEFAULT '',
  created_by          TEXT         REFERENCES users(id) ON DELETE SET NULL,
  created_at          TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_reminders_business_id ON reminders (business_id, created_at DESC);

CREATE TABLE IF NOT EXISTS ai_conversations (
  id                  TEXT PRIMARY KEY,
  business_id         TEXT         NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  title               VARCHAR(160) NOT NULL,
  language            VARCHAR(2)   NOT NULL CHECK (language IN ('en', 'te', 'hi')),
  messages_json       JSONB        NOT NULL DEFAULT '[]'::jsonb,
  created_by          TEXT         REFERENCES users(id) ON DELETE SET NULL,
  created_at          TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_ai_conversations_business_id ON ai_conversations (business_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS notifications (
  id                  TEXT PRIMARY KEY,
  business_id         TEXT         NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  type                VARCHAR(24)  NOT NULL CHECK (type IN ('low_stock', 'payment', 'invoice', 'reminder', 'ai', 'system')),
  title               VARCHAR(180) NOT NULL,
  message             TEXT         NOT NULL,
  is_read             BOOLEAN      NOT NULL DEFAULT FALSE,
  link_to             VARCHAR(200) NOT NULL DEFAULT '/',
  created_at          TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_notifications_business_unread ON notifications (business_id, is_read, created_at DESC);

CREATE TABLE IF NOT EXISTS subscriptions (
  id                  TEXT PRIMARY KEY,
  business_id         TEXT         NOT NULL UNIQUE REFERENCES businesses(id) ON DELETE CASCADE,
  plan_code           VARCHAR(32)  NOT NULL DEFAULT 'free'
                      CHECK (plan_code IN ('free', 'starter', 'professional', 'business', 'enterprise')),
  billing_cycle       VARCHAR(12)  NOT NULL DEFAULT 'monthly' CHECK (billing_cycle IN ('monthly', 'annual')),
  status              VARCHAR(24)  NOT NULL DEFAULT 'active'
                      CHECK (status IN ('trialing', 'active', 'past_due', 'grace_period', 'cancelled', 'suspended')),
  trial_ends_at       TIMESTAMPTZ,
  current_period_start TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  current_period_end  TIMESTAMPTZ,
  cancel_at_period_end BOOLEAN     NOT NULL DEFAULT FALSE,
  limits_json         JSONB        NOT NULL DEFAULT '{}'::jsonb,
  usage_json          JSONB        NOT NULL DEFAULT '{}'::jsonb,
  created_at          TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id                  TEXT PRIMARY KEY,
  business_id         TEXT         NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  actor_id            TEXT,
  action              VARCHAR(80)  NOT NULL,
  entity_type         VARCHAR(60)  NOT NULL,
  entity_id           TEXT         NOT NULL,
  summary             TEXT         NOT NULL,
  created_at          TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_audit_logs_business_created ON audit_logs (business_id, created_at DESC);
