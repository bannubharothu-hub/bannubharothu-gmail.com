export interface SqlQueryResult<Row = Record<string, unknown>> {
  rows: Row[];
  rowCount: number;
}

export interface SqlExecutor {
  query<Row = Record<string, unknown>>(text: string, params?: unknown[]): Promise<SqlQueryResult<Row>>;
}

export interface SqlTransactionClient extends SqlExecutor {
  release(): void;
}

export interface DatabaseDriver extends SqlExecutor {
  connect(): Promise<SqlTransactionClient>;
  end(): Promise<void>;
}

export interface PostgresConfig {
  configured: boolean;
  host: string;
  port: number;
  database: string;
  user: string;
  passwordSet: boolean;
  ssl: boolean;
  maxPoolSize: number;
  idleTimeoutMs: number;
  connectionTimeoutMs: number;
}

export interface MigrationFile {
  version: string;
  name: string;
  checksum: string;
  upSql: string;
  downSql: string | null;
}

export function assertTenantBusinessId(businessId: string | undefined | null): string {
  if (typeof businessId !== 'string' || businessId.trim().length < 3) {
    throw new Error('Authenticated server-derived businessId is required for tenant-scoped database access.');
  }
  return businessId.trim();
}

export async function withTransaction<T>(
  driver: DatabaseDriver,
  fn: (tx: SqlExecutor) => Promise<T>
): Promise<T> {
  const client = await driver.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch {
      // Preserve original error
    }
    throw err;
  } finally {
    client.release();
  }
}
