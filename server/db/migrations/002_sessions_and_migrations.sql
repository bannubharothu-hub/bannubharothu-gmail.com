-- =============================================================================
-- One Vision. Multiple Innovations. — PostgreSQL Migration 002 (UP)
-- Durable server-side sessions (hashed tokens only) and migration audit log.
-- =============================================================================

CREATE TABLE IF NOT EXISTS user_sessions (
  jti                 TEXT         PRIMARY KEY,
  user_id             TEXT         NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  business_id         TEXT         NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  token_hash          CHAR(64)     NOT NULL UNIQUE,
  token_version       INTEGER      NOT NULL DEFAULT 0,
  created_at          TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  expires_at          TIMESTAMPTZ  NOT NULL,
  revoked_at          TIMESTAMPTZ,
  revoked_reason      VARCHAR(80),
  last_seen_at        TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  ip_prefix           VARCHAR(45)  NOT NULL DEFAULT '',
  user_agent_summary  VARCHAR(160) NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_user_sessions_user_id ON user_sessions (user_id, revoked_at);
CREATE INDEX IF NOT EXISTS idx_user_sessions_expires_at ON user_sessions (expires_at);

CREATE TABLE IF NOT EXISTS migration_runs (
  id                  TEXT         PRIMARY KEY,
  mode                VARCHAR(16)  NOT NULL CHECK (mode IN ('dry_run', 'live', 'rollback')),
  status              VARCHAR(20)  NOT NULL CHECK (status IN ('pending', 'completed', 'failed', 'rolled_back')),
  source_checksum     CHAR(64)     NOT NULL,
  backup_file_name    TEXT         NOT NULL DEFAULT '',
  summary_json        JSONB        NOT NULL DEFAULT '{}'::jsonb,
  reconciliation_json JSONB        NOT NULL DEFAULT '{}'::jsonb,
  error_message       TEXT,
  started_at          TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  completed_at        TIMESTAMPTZ
);
