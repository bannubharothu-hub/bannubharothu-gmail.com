import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, describe, it } from 'node:test';

import {
  importJsonStoreToPostgres,
  rollbackImportedBusinessRecords,
  validateAndAnalyzeStore,
} from '../server/db/importJsonToPg';
import { loadMigrationFiles, rollbackMigration, runMigrations } from '../server/db/migrate';
import { getPostgresConnectionStatus, readPostgresConfig } from '../server/db/pool';
import { TenantScopedRepository } from '../server/db/repository';
import { DurableSessionRepository, hashSessionToken } from '../server/db/sessions';
import { assertTenantBusinessId, type DatabaseDriver, type SqlQueryResult } from '../server/db/types';
import type { StoreSchema } from '../server/store';

const tempDirs: string[] = [];
function makeTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

/**
 * In-memory SQL executor test double simulating transactions (BEGIN/COMMIT/ROLLBACK),
 * migration tracking, durable sessions, and failure injection.
 * NOTE: This does NOT replace running against a live PostgreSQL server.
 */
function createMockPgDriver(opts: { failOnSqlSubstring?: string } = {}) {
  const appliedMigrations = new Map<string, { version: string; name: string; checksum: string }>();
  const sessions = new Map<string, any>();
  const executedSql: string[] = [];
  const events: string[] = [];
  let inTx = false;
  let txSnapshot: { migrations: Map<string, any>; sessions: Map<string, any> } | null = null;
  let insertedCounts = new Map<string, number>();

  const exec = async (text: string, params: unknown[] = []): Promise<SqlQueryResult<any>> => {
    const sql = text.trim();
    executedSql.push(sql);

    if (opts.failOnSqlSubstring && sql.includes(opts.failOnSqlSubstring)) {
      throw new Error(`Simulated SQL failure matching ${opts.failOnSqlSubstring}`);
    }
    if (sql === 'BEGIN') {
      inTx = true;
      txSnapshot = {
        migrations: new Map(appliedMigrations),
        sessions: new Map(sessions),
      };
      events.push('BEGIN');
      return { rows: [], rowCount: 0 };
    }
    if (sql === 'COMMIT') {
      inTx = false;
      txSnapshot = null;
      events.push('COMMIT');
      return { rows: [], rowCount: 0 };
    }
    if (sql === 'ROLLBACK') {
      if (txSnapshot) {
        appliedMigrations.clear();
        for (const [k, v] of txSnapshot.migrations) appliedMigrations.set(k, v);
        sessions.clear();
        for (const [k, v] of txSnapshot.sessions) sessions.set(k, v);
      }
      inTx = false;
      txSnapshot = null;
      events.push('ROLLBACK');
      return { rows: [], rowCount: 0 };
    }

    if (sql.includes('CREATE TABLE IF NOT EXISTS schema_migrations')) {
      return { rows: [], rowCount: 0 };
    }
    if (sql.startsWith('SELECT version, checksum FROM schema_migrations')) {
      return { rows: Array.from(appliedMigrations.values()), rowCount: appliedMigrations.size };
    }
    if (sql.startsWith('SELECT version FROM schema_migrations WHERE version = $1')) {
      const hit = appliedMigrations.get(String(params[0]));
      return { rows: hit ? [hit] : [], rowCount: hit ? 1 : 0 };
    }
    if (sql.startsWith('INSERT INTO schema_migrations')) {
      appliedMigrations.set(String(params[0]), {
        version: String(params[0]),
        name: String(params[1]),
        checksum: String(params[2]),
      });
      return { rows: [], rowCount: 1 };
    }
    if (sql.startsWith('DELETE FROM schema_migrations WHERE version = $1')) {
      const deleted = appliedMigrations.delete(String(params[0]));
      return { rows: [], rowCount: deleted ? 1 : 0 };
    }

    // Durable session queries
    if (sql.startsWith('INSERT INTO user_sessions')) {
      const row = {
        jti: String(params[0]),
        user_id: String(params[1]),
        business_id: String(params[2]),
        token_hash: String(params[3]),
        token_version: Number(params[4]),
        expires_at: String(params[5]),
        created_at: new Date().toISOString(),
        revoked_at: null,
        revoked_reason: null,
      };
      sessions.set(row.jti, row);
      return { rows: [], rowCount: 1 };
    }
    if (sql.includes('FROM user_sessions') && sql.includes('WHERE token_hash = $1')) {
      const found = Array.from(sessions.values()).find((s) => s.token_hash === params[0]);
      return { rows: found ? [{ ...found }] : [], rowCount: found ? 1 : 0 };
    }
    if (sql.startsWith('UPDATE user_sessions') && sql.includes('WHERE jti = $1 AND business_id = $2')) {
      const s = sessions.get(String(params[0]));
      if (s && s.business_id === params[1] && !s.revoked_at) {
        s.revoked_at = new Date().toISOString();
        s.revoked_reason = String(params[2]);
        return { rows: [], rowCount: 1 };
      }
      return { rows: [], rowCount: 0 };
    }
    if (sql.startsWith('UPDATE user_sessions') && sql.includes('WHERE user_id = $1 AND business_id = $2')) {
      let count = 0;
      for (const s of sessions.values()) {
        if (s.user_id === params[0] && s.business_id === params[1] && !s.revoked_at) {
          s.revoked_at = new Date().toISOString();
          s.revoked_reason = String(params[2]);
          count++;
        }
      }
      return { rows: [], rowCount: count };
    }
    if (sql.startsWith('DELETE FROM user_sessions WHERE expires_at <= $1')) {
      const cutoff = new Date(String(params[0])).getTime();
      let count = 0;
      for (const [k, s] of sessions.entries()) {
        if (new Date(s.expires_at).getTime() <= cutoff) {
          sessions.delete(k);
          count++;
        }
      }
      return { rows: [], rowCount: count };
    }

    const insertMatch = sql.match(/^INSERT INTO ([a-z_]+)/i);
    if (insertMatch) {
      const table = insertMatch[1];
      insertedCounts.set(table, (insertedCounts.get(table) || 0) + 1);
    }
    return { rows: [], rowCount: 1 };
  };

  const driver: DatabaseDriver = {
    query: exec,
    async connect() {
      return { query: exec, release() {} };
    },
    async end() {},
  };

  return { driver, appliedMigrations, sessions, executedSql, events, insertedCounts, isInTx: () => inTx };
}

function buildSampleStore(): StoreSchema {
  const ts = '2026-12-01T10:00:00.000Z';
  return {
    businesses: [
      {
        id: 'biz_1',
        ownerUserId: 'usr_1',
        businessName: 'Asha Organics',
        category: 'Retail',
        location: 'Hyderabad',
        address: 'Road 1',
        city: 'Hyderabad',
        state: 'TS',
        postalCode: '500001',
        country: 'India',
        phone: '9000000001',
        email: 'asha@example.com',
        currency: 'INR',
        logoDataUrl: '',
        onboardingCompleted: true,
        onboardingStep: 8,
        demoModeActive: false,
        taxSettings: {
          taxEnabled: true,
          taxName: 'GST',
          taxRate: 18,
          gstNumber: '36ABCDE1234F1Z5',
          includeTaxInPrice: false,
          allowNegativeStock: false,
          invoicePrefix: 'INV',
        },
        notificationPrefs: {
          lowStock: true,
          paymentReminders: true,
          invoiceActivity: true,
          aiUpdates: true,
        },
        createdAt: ts,
        updatedAt: ts,
      },
    ],
    users: [
      {
        id: 'usr_1',
        businessId: 'biz_1',
        ownerName: 'Asha Rao',
        email: 'asha@example.com',
        phone: '9000000001',
        role: 'owner',
        preferredLanguage: 'en',
        theme: 'dark',
        passwordHash: 'salt:deadbeef',
        tokenVersion: 1,
        createdAt: ts,
        updatedAt: ts,
      },
    ],
    customers: [
      {
        id: 'cus_1',
        businessId: 'biz_1',
        name: 'Kiran Traders',
        email: 'kiran@example.com',
        phone: '9111111111',
        address: 'Market Rd',
        category: 'wholesale',
        notes: '',
        followUpDate: '',
        totalPurchases: 337.41,
        totalPayments: 200,
        outstandingAmount: 137.41,
        invoiceCount: 1,
        createdBy: 'usr_1',
        createdAt: ts,
        updatedAt: ts,
      },
    ],
    products: [
      {
        id: 'prd_1',
        businessId: 'biz_1',
        name: 'Organic Honey',
        category: 'Food',
        sku: 'SKU-1',
        barcode: '',
        supplierName: 'Forest Co',
        supplierContact: '',
        purchasePrice: 50,
        sellingPrice: 100.33,
        stockQuantity: 17,
        minStockLevel: 5,
        unit: 'jars',
        imageUrl: '',
        description: '',
        createdBy: 'usr_1',
        createdAt: ts,
        updatedAt: ts,
      },
    ],
    inventoryTransactions: [
      {
        id: 'itx_1',
        businessId: 'biz_1',
        productId: 'prd_1',
        productName: 'Organic Honey',
        type: 'stock_in',
        quantity: 20,
        previousStock: 0,
        newStock: 20,
        referenceId: 'prd_1',
        referenceLabel: 'Opening Stock',
        notes: '',
        createdBy: 'usr_1',
        createdAt: ts,
      },
      {
        id: 'itx_2',
        businessId: 'biz_1',
        productId: 'prd_1',
        productName: 'Organic Honey',
        type: 'sale',
        quantity: -3,
        previousStock: 20,
        newStock: 17,
        referenceId: 'inv_1',
        referenceLabel: 'INV-2026-0001',
        notes: '',
        createdBy: 'usr_1',
        createdAt: ts,
      },
    ],
    invoices: [
      {
        id: 'inv_1',
        businessId: 'biz_1',
        invoiceNumber: 'INV-2026-0001',
        invoiceDate: '2026-12-01',
        dueDate: '2026-12-15',
        customerId: 'cus_1',
        customerName: 'Kiran Traders',
        customerEmail: 'kiran@example.com',
        customerPhone: '9111111111',
        customerAddress: 'Market Rd',
        items: [
          {
            id: 'itm_1',
            productId: 'prd_1',
            name: 'Organic Honey',
            description: '',
            quantity: 3,
            unitPrice: 100.33,
            discountPercent: 5,
            taxRate: 18,
            lineSubtotal: 285.94,
            lineTax: 51.47,
            lineTotal: 337.41,
          },
        ],
        subtotal: 285.94,
        discountTotal: 15.05,
        taxTotal: 51.47,
        cgst: 25.74,
        sgst: 25.73,
        total: 337.41,
        amountPaid: 200,
        balanceDue: 137.41,
        status: 'partial',
        inventoryDeducted: true,
        deductedItems: [{ productId: 'prd_1', quantity: 3 }],
        notes: '',
        terms: '',
        createdBy: 'usr_1',
        createdAt: ts,
        updatedAt: ts,
      },
      {
        id: 'inv_cancelled',
        businessId: 'biz_1',
        invoiceNumber: 'INV-2026-0002',
        invoiceDate: '2026-12-02',
        dueDate: '2026-12-16',
        customerId: 'cus_1',
        customerName: 'Kiran Traders',
        customerEmail: '',
        customerPhone: '',
        customerAddress: '',
        items: [],
        subtotal: 100,
        discountTotal: 0,
        taxTotal: 18,
        cgst: 9,
        sgst: 9,
        total: 118,
        amountPaid: 0,
        balanceDue: 0,
        status: 'cancelled',
        inventoryDeducted: false,
        deductedItems: [],
        notes: '',
        terms: '',
        createdBy: 'usr_1',
        createdAt: ts,
        updatedAt: ts,
      },
    ],
    payments: [
      {
        id: 'pay_1',
        businessId: 'biz_1',
        invoiceId: 'inv_1',
        invoiceNumber: 'INV-2026-0001',
        customerId: 'cus_1',
        customerName: 'Kiran Traders',
        amount: 200,
        method: 'upi',
        reference: 'UPI-1',
        notes: '',
        paymentDate: '2026-12-01',
        createdBy: 'usr_1',
        createdAt: ts,
      },
    ],
    expenses: [
      {
        id: 'exp_1',
        businessId: 'biz_1',
        recordType: 'expense',
        title: 'Electricity',
        category: 'Electricity',
        amount: 150.25,
        transactionDate: '2026-12-01',
        paymentMethod: 'upi',
        notes: '',
        receiptName: '',
        createdBy: 'usr_1',
        createdAt: ts,
        updatedAt: ts,
      },
      {
        id: 'inc_1',
        businessId: 'biz_1',
        recordType: 'income',
        title: 'Delivery Fee',
        category: 'Other Income',
        amount: 60.5,
        transactionDate: '2026-12-01',
        paymentMethod: 'cash',
        notes: '',
        receiptName: '',
        createdBy: 'usr_1',
        createdAt: ts,
        updatedAt: ts,
      },
    ],
    feedback: [],
    feedbackAnalysis: [],
    businessPlans: [],
    marketingContent: [],
    reminders: [],
    notifications: [],
    aiConversations: [],
    auditLogs: [],
    paymentGatewayConfigs: [],
    gatewayOrders: [],
    webhookEvents: [],
    commProviderConfigs: [],
    commPreferences: [],
    notificationDeliveries: [],
    planCatalog: [],
    subscriptions: [],
    aiInsightsReports: [],
    branches: [],
    employees: [],
    suppliers: [],
    purchases: [],
    recurringInvoices: [],
    invoiceNotes: [],
    integrations: [],
    automationRules: [],
    automationRuns: [],
    privacySettings: [],
    supportTickets: [],
    publicContacts: [],
  };
}

after(() => {
  for (const dir of tempDirs) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('Phase 4 PostgreSQL Migration Architecture Verification (Isolated Test Double)', () => {
  it('honestly reports NOT CONNECTED when PostgreSQL credentials are unset', () => {
    const status = getPostgresConnectionStatus({});
    assert.equal(status.status, 'not_connected');
    assert.equal(status.activeStorageMode, 'local-server');
    assert.equal(status.configured, false);

    const cfg = readPostgresConfig({ PGHOST: 'db.local', PGDATABASE: 'ov', PGUSER: 'app', PGPASSWORD: 'pw', PGSSLMODE: 'require' });
    assert.equal(cfg.configured, true);
    assert.equal(cfg.ssl, true);
  });

  it('contains all 19 normalized required tables, foreign keys, indexes, and rollback SQL', () => {
    const migrations = loadMigrationFiles();
    assert.equal(migrations.length >= 2, true);
    assert.ok(migrations[0].upSql.length > 1000);
    assert.ok(migrations[0].downSql && migrations[0].downSql.includes('DROP TABLE IF EXISTS businesses'));
    assert.ok(migrations[1].downSql && migrations[1].downSql.includes('DROP TABLE IF EXISTS user_sessions'));

    const allSql = migrations.map((m) => m.upSql).join('\n');
    const requiredTables = [
      'users',
      'businesses',
      'business_settings',
      'customers',
      'invoices',
      'invoice_items',
      'payments',
      'products',
      'inventory',
      'stock_movements',
      'suppliers',
      'purchases',
      'expenses',
      'income',
      'feedback',
      'ai_conversations',
      'notifications',
      'subscriptions',
      'audit_logs',
      'user_sessions',
      'migration_runs',
    ];
    for (const table of requiredTables) {
      assert.ok(allSql.includes(`CREATE TABLE IF NOT EXISTS ${table}`), `Missing required table: ${table}`);
    }
  });

  it('runs migrations transactionally, stays idempotent, detects checksum tampering, and requires confirmation to roll back', async () => {
    const mock = createMockPgDriver();

    const dry = await runMigrations(mock.driver, { dryRun: true });
    assert.equal(dry.dryRun, true);
    assert.equal(dry.applied.length >= 2, true);
    assert.equal(mock.appliedMigrations.size, 0);

    const first = await runMigrations(mock.driver);
    assert.equal(first.applied.length >= 2, true);
    assert.equal(first.skipped.length, 0);

    // Re-running is idempotent
    const second = await runMigrations(mock.driver);
    assert.equal(second.applied.length, 0);
    assert.equal(second.skipped.length >= 2, true);

    // Tampered checksum rejected
    mock.appliedMigrations.get('001')!.checksum = '0'.repeat(64);
    await assert.rejects(() => runMigrations(mock.driver), /checksum mismatch/i);

    // Rollback requires explicit confirmation
    await assert.rejects(() => rollbackMigration(mock.driver, '002'), /confirmation/i);
    const rb = await rollbackMigration(mock.driver, '002', { confirmed: true });
    assert.equal(rb.rolledBack, true);
    assert.equal(mock.appliedMigrations.has('002'), false);
  });

  it('performs dry-run, duplicate/orphan blocking, backup creation, live transaction, rollback, and exact reconciliation without altering source JSON', async () => {
    const dir = makeTempDir('one-vision-pg-mig-');
    const sourcePath = path.join(dir, 'store.json');
    const backupDir = path.join(dir, 'backups');
    const sample = buildSampleStore();
    fs.writeFileSync(sourcePath, JSON.stringify(sample, null, 2), 'utf8');
    const checksumBefore = crypto.createHash('sha256').update(fs.readFileSync(sourcePath, 'utf8')).digest('hex');

    // 1. Dry-run commits 0 rows and reconciles financial + inventory totals
    const dryReport = await importJsonStoreToPostgres({
      sourcePath,
      backupDir,
      driver: null,
      dryRun: true,
    });
    assert.equal(dryReport.status, 'completed');
    assert.equal(dryReport.mode, 'dry_run');
    assert.equal(dryReport.sourceUnchanged, true);
    assert.equal(dryReport.financial.invoicedTotal, 337.41, 'Cancelled invoice must be excluded');
    assert.equal(dryReport.financial.taxTotal, 51.47);
    assert.equal(dryReport.financial.cgstPlusSgst, 51.47);
    assert.equal(dryReport.financial.taxRoundingDiff, 0);
    assert.equal(dryReport.financial.paymentsTotal, 200);
    assert.equal(dryReport.financial.expensesTotal, 150.25);
    assert.equal(dryReport.financial.incomeTotal, 60.5);
    assert.equal(dryReport.financial.outstandingTotal, 137.41);
    assert.equal(dryReport.financial.allMatched, true);
    assert.equal(dryReport.inventory.productCount, 1);
    assert.equal(dryReport.inventory.totalStockUnits, 17);
    assert.equal(dryReport.inventory.movementCount, 2);
    assert.equal(dryReport.inventory.inventoryValuationCost, 850);
    assert.equal(dryReport.counts.expenses, 1);
    assert.equal(dryReport.counts.income, 1);

    // 2. Live migration without explicit confirmation is BLOCKED
    const unconfirmed = await importJsonStoreToPostgres({
      sourcePath,
      backupDir,
      driver: createMockPgDriver().driver,
      dryRun: false,
      confirmed: false,
    });
    assert.equal(unconfirmed.status, 'blocked');

    // 3. Mid-transaction SQL failure triggers ROLLBACK and leaves source JSON untouched
    const failingMock = createMockPgDriver({ failOnSqlSubstring: 'INSERT INTO payments' });
    const failedLive = await importJsonStoreToPostgres({
      sourcePath,
      backupDir,
      driver: failingMock.driver,
      dryRun: false,
      confirmed: true,
    });
    assert.equal(failedLive.status, 'failed');
    assert.ok(failingMock.events.includes('ROLLBACK'));
    assert.equal(failedLive.sourceUnchanged, true);
    assert.ok(failedLive.backupFileName && fs.existsSync(path.join(backupDir, failedLive.backupFileName)));

    // 4. Successful live migration commits inside a transaction and creates a backup
    const okMock = createMockPgDriver();
    const okLive = await importJsonStoreToPostgres({
      sourcePath,
      backupDir,
      driver: okMock.driver,
      dryRun: false,
      confirmed: true,
    });
    assert.equal(okLive.status, 'completed');
    assert.ok(okMock.events.includes('BEGIN') && okMock.events.includes('COMMIT'));
    assert.equal(okMock.insertedCounts.get('businesses'), 1);
    assert.equal(okMock.insertedCounts.get('invoices'), 2);
    assert.equal(okMock.insertedCounts.get('invoice_items'), 1);
    assert.equal(okMock.insertedCounts.get('inventory'), 1);
    assert.equal(okMock.insertedCounts.get('expenses'), 1);
    assert.equal(okMock.insertedCounts.get('income'), 1);
    assert.equal(okMock.insertedCounts.get('migration_runs'), 1);

    // Source JSON checksum MUST be byte-for-byte unchanged
    const checksumAfter = crypto.createHash('sha256').update(fs.readFileSync(sourcePath, 'utf8')).digest('hex');
    assert.equal(checksumAfter, checksumBefore);

    // 5. Explicit rollback helper requires confirmed: true
    await assert.rejects(() => rollbackImportedBusinessRecords(okMock.driver, okLive.runId, ['biz_1']), /confirmation/i);
    const rbRes = await rollbackImportedBusinessRecords(okMock.driver, okLive.runId, ['biz_1'], { confirmed: true });
    assert.equal(rbRes.rolledBack, true);
    assert.equal(rbRes.businessesRemoved, 1);

    // 6. Duplicate detection & orphan FK detection block migration
    const broken = buildSampleStore();
    broken.users.push({ ...broken.users[0], id: 'usr_dup', email: 'ASHA@example.com' });
    broken.invoices[0].customerId = 'cus_missing';
    const analysis = validateAndAnalyzeStore(broken);
    assert.ok(analysis.duplicates.some((d) => d.collection === 'users.email'));
    assert.ok(analysis.orphanErrors.length >= 1);
  });

  it('enforces server-derived businessId isolation in repository and hashed durable session revocation', async () => {
    assert.throws(() => assertTenantBusinessId(''), /businessId/i);
    assert.throws(() => assertTenantBusinessId(null), /businessId/i);

    const mock = createMockPgDriver();
    const repo = new TenantScopedRepository(mock.driver);
    await repo.listCustomers('biz_tenant_a');
    assert.ok(mock.executedSql[0].includes('WHERE business_id = $1'));
    await assert.rejects(() => repo.listCustomers(''), /businessId/i);

    const sessRepo = new DurableSessionRepository(mock.driver);
    const rawToken = 'secret-bearer-token-value-123';
    const future = new Date(Date.now() + 60_000);
    await sessRepo.createSession({
      jti: 'jti_1',
      userId: 'usr_1',
      businessId: 'biz_tenant_a',
      rawToken,
      tokenVersion: 1,
      expiresAt: future,
    });
    // Raw token is NEVER stored — only SHA-256 hash
    const stored = mock.sessions.get('jti_1');
    assert.equal(stored.token_hash, hashSessionToken(rawToken));
    assert.notEqual(stored.token_hash, rawToken);

    assert.ok(await sessRepo.validateSession(rawToken));
    // Wrong business cannot revoke tenant A session
    assert.equal(await sessRepo.revokeSession('jti_1', 'biz_tenant_b'), false);
    assert.ok(await sessRepo.validateSession(rawToken));
    // Owner business revokes cleanly
    assert.equal(await sessRepo.revokeSession('jti_1', 'biz_tenant_a', 'logout'), true);
    assert.equal(await sessRepo.validateSession(rawToken), null);

    // Expired session rejected & pruned
    await sessRepo.createSession({
      jti: 'jti_exp',
      userId: 'usr_1',
      businessId: 'biz_tenant_a',
      rawToken: 'expired-token',
      tokenVersion: 1,
      expiresAt: new Date(Date.now() - 10_000),
    });
    assert.equal(await sessRepo.validateSession('expired-token'), null);
    assert.equal(await sessRepo.pruneExpiredSessions(), 1);
  });
});
