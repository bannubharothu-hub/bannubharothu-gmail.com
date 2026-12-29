import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { withTransaction, type DatabaseDriver, type MigrationFile, type SqlExecutor } from './types';

export function getMigrationsDir(): string {
  return path.resolve(process.cwd(), 'server', 'db', 'migrations');
}

export function loadMigrationFiles(dir = getMigrationsDir()): MigrationFile[] {
  if (!fs.existsSync(dir)) return [];
  const files = fs
    .readdirSync(dir)
    .filter((f) => /^\d+_[a-z0-9_-]+\.sql$/i.test(f) && !f.endsWith('.down.sql'))
    .sort();

  return files.map((file) => {
    const match = file.match(/^(\d+)_([a-z0-9_-]+)\.sql$/i)!;
    const version = match[1];
    const name = match[2];
    const upSql = fs.readFileSync(path.resolve(dir, file), 'utf8');
    const downFile = `${version}_${name}.down.sql`;
    const downPath = path.resolve(dir, downFile);
    const downSql = fs.existsSync(downPath) ? fs.readFileSync(downPath, 'utf8') : null;
    const checksum = crypto.createHash('sha256').update(upSql, 'utf8').digest('hex');
    return { version, name, checksum, upSql, downSql };
  });
}

async function ensureSchemaMigrationsTable(executor: SqlExecutor): Promise<void> {
  await executor.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version     TEXT PRIMARY KEY,
      name        TEXT NOT NULL,
      checksum    CHAR(64) NOT NULL,
      applied_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);
}

export interface MigrationRunReport {
  applied: string[];
  skipped: string[];
  dryRun: boolean;
}

export async function runMigrations(
  driver: DatabaseDriver,
  opts: { dryRun?: boolean; migrationsDir?: string } = {}
): Promise<MigrationRunReport> {
  const dryRun = Boolean(opts.dryRun);
  const migrations = loadMigrationFiles(opts.migrationsDir);

  if (!dryRun) {
    await ensureSchemaMigrationsTable(driver);
  }

  let appliedRows: Array<{ version: string; checksum: string }> = [];
  if (!dryRun) {
    const existing = await driver.query<{ version: string; checksum: string }>(
      'SELECT version, checksum FROM schema_migrations ORDER BY version ASC'
    );
    appliedRows = existing.rows;
  }
  const appliedMap = new Map(appliedRows.map((r) => [r.version, r.checksum]));

  const applied: string[] = [];
  const skipped: string[] = [];

  for (const mig of migrations) {
    const existingChecksum = appliedMap.get(mig.version);
    if (existingChecksum) {
      if (existingChecksum !== mig.checksum) {
        throw new Error(
          `Migration checksum mismatch for version ${mig.version} (${mig.name}). Never modify already-applied migration files.`
        );
      }
      skipped.push(mig.version);
      continue;
    }

    if (dryRun) {
      applied.push(mig.version);
      continue;
    }

    await withTransaction(driver, async (tx) => {
      await tx.query(mig.upSql);
      await tx.query('INSERT INTO schema_migrations (version, name, checksum) VALUES ($1, $2, $3)', [
        mig.version,
        mig.name,
        mig.checksum,
      ]);
    });
    applied.push(mig.version);
  }

  return { applied, skipped, dryRun };
}

export async function rollbackMigration(
  driver: DatabaseDriver,
  version: string,
  opts: { confirmed?: boolean; migrationsDir?: string } = {}
): Promise<{ rolledBack: boolean; version: string }> {
  if (opts.confirmed !== true) {
    throw new Error('Explicit administrator confirmation (confirmed: true) is required before rolling back a migration.');
  }
  const migrations = loadMigrationFiles(opts.migrationsDir);
  const target = migrations.find((m) => m.version === version);
  if (!target) {
    throw new Error(`Migration version ${version} not found.`);
  }
  if (!target.downSql) {
    throw new Error(`Migration version ${version} does not have a corresponding .down.sql rollback file.`);
  }

  await ensureSchemaMigrationsTable(driver);
  const check = await driver.query<{ version: string }>(
    'SELECT version FROM schema_migrations WHERE version = $1',
    [version]
  );
  if (check.rowCount === 0) {
    return { rolledBack: false, version };
  }

  await withTransaction(driver, async (tx) => {
    await tx.query(target.downSql!);
    await tx.query('DELETE FROM schema_migrations WHERE version = $1', [version]);
  });

  return { rolledBack: true, version };
}
