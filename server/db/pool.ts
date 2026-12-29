import { logger } from '../logger';
import type { DatabaseDriver, PostgresConfig } from './types';

export function readPostgresConfig(env: NodeJS.ProcessEnv = process.env): PostgresConfig {
  const host = env.PGHOST?.trim() || '';
  const database = env.PGDATABASE?.trim() || '';
  const user = env.PGUSER?.trim() || '';
  const password = env.PGPASSWORD?.trim() || '';
  const rawPort = Number(env.PGPORT || 5432);
  const port = Number.isInteger(rawPort) && rawPort > 0 && rawPort <= 65535 ? rawPort : 5432;
  const maxRaw = Number(env.PGPOOL_MAX || 10);
  const maxPoolSize = Number.isInteger(maxRaw) && maxRaw >= 1 && maxRaw <= 50 ? maxRaw : 10;
  const idleRaw = Number(env.PGPOOL_IDLE_MS || 30_000);
  const idleTimeoutMs = Number.isFinite(idleRaw) && idleRaw >= 1000 ? idleRaw : 30_000;
  const connRaw = Number(env.PGCONNECT_TIMEOUT_MS || 5_000);
  const connectionTimeoutMs = Number.isFinite(connRaw) && connRaw >= 500 ? connRaw : 5_000;
  const sslMode = (env.PGSSLMODE || '').trim().toLowerCase();
  const ssl = sslMode === 'require' || sslMode === 'verify-full' || sslMode === 'verify-ca';
  const configured = Boolean(host && database && user && password);

  return {
    configured,
    host,
    port,
    database,
    user,
    passwordSet: Boolean(password),
    ssl,
    maxPoolSize,
    idleTimeoutMs,
    connectionTimeoutMs,
  };
}

export function getPostgresConnectionStatus(env: NodeJS.ProcessEnv = process.env) {
  const cfg = readPostgresConfig(env);
  return {
    status: cfg.configured ? ('configured_unverified' as const) : ('not_connected' as const),
    activeStorageMode: 'local-server' as const,
    configured: cfg.configured,
    poolMax: cfg.maxPoolSize,
    sslEnabled: cfg.ssl,
  };
}

let cachedDriver: DatabaseDriver | null = null;

/**
 * Lazily initializes a PostgreSQL pool ONLY when explicitly called and PG* env vars
 * are configured alongside the `pg` package. Never runs eager startup probes.
 */
export async function getPostgresDriver(env: NodeJS.ProcessEnv = process.env): Promise<DatabaseDriver> {
  if (cachedDriver) return cachedDriver;
  const cfg = readPostgresConfig(env);
  if (!cfg.configured) {
    throw new Error('PostgreSQL is not configured (NOT CONNECTED). Set PGHOST, PGPORT, PGDATABASE, PGUSER, and PGPASSWORD.');
  }

  try {
    // Dynamic import keeps `pg` optional until PostgreSQL cutover is authorized
    const pgModuleName = 'pg';
    const pgMod = (await import(/* @vite-ignore */ pgModuleName)) as {
      Pool?: new (opts: Record<string, unknown>) => DatabaseDriver;
      default?: { Pool?: new (opts: Record<string, unknown>) => DatabaseDriver };
    };
    const PoolCtor = pgMod.Pool || pgMod.default?.Pool;
    if (!PoolCtor) {
      throw new Error('Installed pg driver does not export Pool.');
    }

    const pool = new PoolCtor({
      host: cfg.host,
      port: cfg.port,
      database: cfg.database,
      user: cfg.user,
      password: env.PGPASSWORD,
      max: cfg.maxPoolSize,
      idleTimeoutMillis: cfg.idleTimeoutMs,
      connectionTimeoutMillis: cfg.connectionTimeoutMs,
      ssl: cfg.ssl ? { rejectUnauthorized: true } : false,
    });

    cachedDriver = {
      async query(text, params) {
        try {
          return await pool.query(text, params);
        } catch (err) {
          logger.error('db.query_failed', { error: err instanceof Error ? err.message : String(err) });
          throw new Error('Database operation failed.', { cause: err });
        }
      },
      async connect() {
        try {
          return await pool.connect();
        } catch (err) {
          logger.error('db.connect_failed', { error: err instanceof Error ? err.message : String(err) });
          throw new Error('Database connection failed.', { cause: err });
        }
      },
      async end() {
        await pool.end();
        cachedDriver = null;
      },
    };
    return cachedDriver;
  } catch (err) {
    logger.error('db.driver_unavailable', { error: err instanceof Error ? err.message : String(err) });
    throw new Error(
      'PostgreSQL driver is unavailable. Install "pg" and configure PGHOST, PGPORT, PGDATABASE, PGUSER, and PGPASSWORD to connect.',
      { cause: err }
    );
  }
}

export async function closePostgresDriver(): Promise<void> {
  if (!cachedDriver) return;
  const driver = cachedDriver;
  cachedDriver = null;
  await driver.end();
}
