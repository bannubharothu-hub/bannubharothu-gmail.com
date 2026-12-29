-- =============================================================================
-- One Vision. Multiple Innovations. — PostgreSQL Migration 001 (DOWN / Rollback)
-- Drops tables in reverse dependency order. NEVER run on production data
-- without a verified backup and explicit administrator confirmation.
-- =============================================================================

DROP TABLE IF EXISTS audit_logs;
DROP TABLE IF EXISTS subscriptions;
DROP TABLE IF EXISTS notifications;
DROP TABLE IF EXISTS ai_conversations;
DROP TABLE IF EXISTS reminders;
DROP TABLE IF EXISTS marketing_content;
DROP TABLE IF EXISTS business_plans;
DROP TABLE IF EXISTS feedback_analysis;
DROP TABLE IF EXISTS feedback;
DROP TABLE IF EXISTS income;
DROP TABLE IF EXISTS expenses;
DROP TABLE IF EXISTS purchases;
DROP TABLE IF EXISTS payments;
DROP TABLE IF EXISTS invoice_items;
DROP TABLE IF EXISTS invoices;
DROP TABLE IF EXISTS stock_movements;
DROP TABLE IF EXISTS inventory;
DROP TABLE IF EXISTS products;
DROP TABLE IF EXISTS suppliers;
DROP TABLE IF EXISTS customers;
DROP TABLE IF EXISTS users;
DROP TABLE IF EXISTS business_settings;
DROP TABLE IF EXISTS businesses;
