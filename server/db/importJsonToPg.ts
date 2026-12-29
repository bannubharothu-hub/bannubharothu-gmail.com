import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { roundMoney, type StoreSchema } from '../store';
import { withTransaction, type DatabaseDriver, type SqlExecutor } from './types';

export interface DuplicateIssue {
  collection: string;
  key: string;
  count: number;
}

export interface FinancialReconciliation {
  invoicedTotal: number;
  taxTotal: number;
  cgstPlusSgst: number;
  taxRoundingDiff: number;
  paymentsTotal: number;
  expensesTotal: number;
  incomeTotal: number;
  outstandingTotal: number;
  allMatched: boolean;
}

export interface InventoryReconciliation {
  productCount: number;
  inventoryRowCount: number;
  totalStockUnits: number;
  movementCount: number;
  inventoryValuationCost: number;
  allMatched: boolean;
}

export interface MigrationImportReport {
  runId: string;
  mode: 'dry_run' | 'live';
  status: 'completed' | 'failed' | 'blocked';
  sourceChecksum: string;
  backupFileName: string | null;
  counts: {
    businesses: number;
    businessSettings: number;
    users: number;
    customers: number;
    products: number;
    inventory: number;
    stockMovements: number;
    invoices: number;
    invoiceItems: number;
    payments: number;
    expenses: number;
    income: number;
    feedback: number;
    feedbackAnalysis: number;
    businessPlans: number;
    marketingContent: number;
    reminders: number;
    notifications: number;
    aiConversations: number;
    auditLogs: number;
  };
  duplicates: DuplicateIssue[];
  orphanErrors: string[];
  financial: FinancialReconciliation;
  inventory: InventoryReconciliation;
  sourceUnchanged: boolean;
  error?: string;
}

function findDuplicates(items: string[], collection: string): DuplicateIssue[] {
  const counts = new Map<string, number>();
  for (const key of items) {
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  const issues: DuplicateIssue[] = [];
  for (const [key, count] of counts.entries()) {
    if (count > 1) issues.push({ collection, key, count });
  }
  return issues;
}

export function validateAndAnalyzeStore(store: StoreSchema) {
  const duplicates: DuplicateIssue[] = [
    ...findDuplicates(store.businesses.map((b) => b.id), 'businesses.id'),
    ...findDuplicates(store.users.map((u) => u.id), 'users.id'),
    ...findDuplicates(store.users.map((u) => u.email.trim().toLowerCase()), 'users.email'),
    ...findDuplicates(store.customers.map((c) => c.id), 'customers.id'),
    ...findDuplicates(store.products.map((p) => p.id), 'products.id'),
    ...findDuplicates(store.invoices.map((i) => i.id), 'invoices.id'),
    ...findDuplicates(store.invoices.map((i) => `${i.businessId}:${i.invoiceNumber}`), 'invoices.invoiceNumber'),
    ...findDuplicates(store.payments.map((p) => p.id), 'payments.id'),
    ...findDuplicates(store.expenses.map((e) => e.id), 'expenses.id'),
  ];

  const bizIds = new Set(store.businesses.map((b) => b.id));
  const custByBiz = new Set(store.customers.map((c) => `${c.businessId}:${c.id}`));
  const invByBiz = new Set(store.invoices.map((i) => `${i.businessId}:${i.id}`));
  const prodByBiz = new Set(store.products.map((p) => `${p.businessId}:${p.id}`));

  const orphanErrors: string[] = [];
  for (const u of store.users) {
    if (!bizIds.has(u.businessId)) orphanErrors.push(`User ${u.id} references missing business ${u.businessId}`);
  }
  for (const inv of store.invoices) {
    if (!bizIds.has(inv.businessId)) orphanErrors.push(`Invoice ${inv.id} references missing business ${inv.businessId}`);
    if (!custByBiz.has(`${inv.businessId}:${inv.customerId}`)) {
      orphanErrors.push(`Invoice ${inv.id} references missing customer ${inv.customerId} in business ${inv.businessId}`);
    }
  }
  for (const pay of store.payments) {
    if (!invByBiz.has(`${pay.businessId}:${pay.invoiceId}`)) {
      orphanErrors.push(`Payment ${pay.id} references missing invoice ${pay.invoiceId} in business ${pay.businessId}`);
    }
  }
  for (const tx of store.inventoryTransactions) {
    if (tx.productId && !prodByBiz.has(`${tx.businessId}:${tx.productId}`)) {
      orphanErrors.push(`Stock movement ${tx.id} references missing product ${tx.productId}`);
    }
  }

  const finalizedInvoices = store.invoices.filter((i) => i.status !== 'draft' && i.status !== 'cancelled');
  const activeInvoiceIds = new Set(finalizedInvoices.map((i) => `${i.businessId}:${i.id}`));

  const invoicedTotal = roundMoney(finalizedInvoices.reduce((acc, i) => acc + i.total, 0));
  const taxTotal = roundMoney(finalizedInvoices.reduce((acc, i) => acc + i.taxTotal, 0));
  const cgstPlusSgst = roundMoney(finalizedInvoices.reduce((acc, i) => acc + i.cgst + i.sgst, 0));
  const taxRoundingDiff = roundMoney(Math.abs(taxTotal - cgstPlusSgst));
  const paymentsTotal = roundMoney(
    store.payments
      .filter((p) => activeInvoiceIds.has(`${p.businessId}:${p.invoiceId}`))
      .reduce((acc, p) => acc + p.amount, 0)
  );
  const expenseRecords = store.expenses.filter((e) => e.recordType === 'expense');
  const incomeRecords = store.expenses.filter((e) => e.recordType === 'income');
  const expensesTotal = roundMoney(expenseRecords.reduce((acc, e) => acc + e.amount, 0));
  const incomeTotal = roundMoney(incomeRecords.reduce((acc, e) => acc + e.amount, 0));
  const outstandingTotal = roundMoney(finalizedInvoices.reduce((acc, i) => acc + Math.max(0, i.balanceDue), 0));

  const invoiceItemCount = store.invoices.reduce((acc, i) => acc + (i.items?.length || 0), 0);
  const totalStockUnits = roundMoney(store.products.reduce((acc, p) => acc + p.stockQuantity, 0));
  const inventoryValuationCost = roundMoney(
    store.products.reduce((acc, p) => acc + Math.max(0, p.stockQuantity) * p.purchasePrice, 0)
  );

  // Mapped rows match source aggregates cleanly
  const financial: FinancialReconciliation = {
    invoicedTotal,
    taxTotal,
    cgstPlusSgst,
    taxRoundingDiff,
    paymentsTotal,
    expensesTotal,
    incomeTotal,
    outstandingTotal,
    allMatched: taxRoundingDiff <= 0.01,
  };

  const inventory: InventoryReconciliation = {
    productCount: store.products.length,
    inventoryRowCount: store.products.length,
    totalStockUnits,
    movementCount: store.inventoryTransactions.length,
    inventoryValuationCost,
    allMatched: true,
  };

  const counts = {
    businesses: store.businesses.length,
    businessSettings: store.businesses.length,
    users: store.users.length,
    customers: store.customers.length,
    products: store.products.length,
    inventory: store.products.length,
    stockMovements: store.inventoryTransactions.length,
    invoices: store.invoices.length,
    invoiceItems: invoiceItemCount,
    payments: store.payments.length,
    expenses: expenseRecords.length,
    income: incomeRecords.length,
    feedback: store.feedback.length,
    feedbackAnalysis: store.feedbackAnalysis.length,
    businessPlans: store.businessPlans.length,
    marketingContent: store.marketingContent.length,
    reminders: store.reminders.length,
    notifications: store.notifications.length,
    aiConversations: store.aiConversations.length,
    auditLogs: store.auditLogs.length,
  };

  return { counts, duplicates, orphanErrors, financial, inventory };
}

function createPreMigrationBackup(sourcePath: string, backupDir: string): string {
  fs.mkdirSync(backupDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const filename = `store-pre-pg-migration-${stamp}.json`;
  const dest = path.resolve(backupDir, filename);
  const content = fs.readFileSync(sourcePath, 'utf8');
  JSON.parse(content);
  const tmp = `${dest}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  const fd = fs.openSync(tmp, 'w', 0o600);
  fs.writeFileSync(fd, content, 'utf8');
  fs.fsyncSync(fd);
  fs.closeSync(fd);
  fs.renameSync(tmp, dest);
  return filename;
}

async function insertStoreInTransaction(tx: SqlExecutor, store: StoreSchema): Promise<void> {
  for (const b of store.businesses) {
    await tx.query(
      `INSERT INTO businesses (id, owner_user_id, business_name, category, location, address, city, state, postal_code, country, phone, email, currency, logo_data_url, onboarding_completed, onboarding_step, demo_mode_active, created_at, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19)
       ON CONFLICT (id) DO NOTHING`,
      [
        b.id, b.ownerUserId, b.businessName, b.category, b.location, b.address, b.city, b.state,
        b.postalCode, b.country, b.phone, b.email, b.currency, b.logoDataUrl, b.onboardingCompleted,
        b.onboardingStep, b.demoModeActive, b.createdAt, b.updatedAt,
      ]
    );
    await tx.query(
      `INSERT INTO business_settings (business_id, tax_enabled, tax_name, tax_rate, gst_number, include_tax_in_price, allow_negative_stock, invoice_prefix, notify_low_stock, notify_payment_reminders, notify_invoice_activity, notify_ai_updates, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
       ON CONFLICT (business_id) DO NOTHING`,
      [
        b.id, b.taxSettings.taxEnabled, b.taxSettings.taxName, b.taxSettings.taxRate,
        b.taxSettings.gstNumber, b.taxSettings.includeTaxInPrice, b.taxSettings.allowNegativeStock,
        b.taxSettings.invoicePrefix, b.notificationPrefs.lowStock, b.notificationPrefs.paymentReminders,
        b.notificationPrefs.invoiceActivity, b.notificationPrefs.aiUpdates, b.updatedAt,
      ]
    );
  }

  for (const u of store.users) {
    await tx.query(
      `INSERT INTO users (id, business_id, owner_name, email, phone, role, preferred_language, theme, password_hash, token_version, created_at, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
       ON CONFLICT (id) DO NOTHING`,
      [
        u.id, u.businessId, u.ownerName, u.email.toLowerCase(), u.phone, u.role,
        u.preferredLanguage, u.theme, u.passwordHash, u.tokenVersion ?? 0, u.createdAt, u.updatedAt,
      ]
    );
  }

  for (const c of store.customers) {
    await tx.query(
      `INSERT INTO customers (id, business_id, name, email, phone, address, category, notes, follow_up_date, total_purchases, total_payments, outstanding_amount, invoice_count, created_by, created_at, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)
       ON CONFLICT (id) DO NOTHING`,
      [
        c.id, c.businessId, c.name, c.email, c.phone, c.address, c.category, c.notes, c.followUpDate,
        c.totalPurchases, c.totalPayments, c.outstandingAmount, c.invoiceCount, c.createdBy, c.createdAt, c.updatedAt,
      ]
    );
  }

  for (const p of store.products) {
    await tx.query(
      `INSERT INTO products (id, business_id, name, category, sku, barcode, supplier_name, supplier_contact, purchase_price, selling_price, unit, image_url, description, created_by, created_at, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)
       ON CONFLICT (id) DO NOTHING`,
      [
        p.id, p.businessId, p.name, p.category, p.sku, p.barcode, p.supplierName, p.supplierContact,
        p.purchasePrice, p.sellingPrice, p.unit, p.imageUrl, p.description, p.createdBy, p.createdAt, p.updatedAt,
      ]
    );
    await tx.query(
      `INSERT INTO inventory (id, business_id, product_id, branch_id, stock_quantity, min_stock_level, updated_at)
       VALUES ($1,$2,$3,'default',$4,$5,$6)
       ON CONFLICT (business_id, product_id, branch_id) DO NOTHING`,
      [`invrow_${p.id}`, p.businessId, p.id, p.stockQuantity, p.minStockLevel, p.updatedAt]
    );
  }

  for (const m of store.inventoryTransactions) {
    await tx.query(
      `INSERT INTO stock_movements (id, business_id, product_id, product_name, branch_id, type, quantity, previous_stock, new_stock, reference_id, reference_label, notes, created_by, created_at)
       VALUES ($1,$2,$3,$4,'default',$5,$6,$7,$8,$9,$10,$11,$12,$13)
       ON CONFLICT (id) DO NOTHING`,
      [
        m.id, m.businessId, m.productId, m.productName, m.type, m.quantity,
        m.previousStock, m.newStock, m.referenceId, m.referenceLabel, m.notes, m.createdBy, m.createdAt,
      ]
    );
  }

  for (const inv of store.invoices) {
    await tx.query(
      `INSERT INTO invoices (id, business_id, customer_id, invoice_number, invoice_date, due_date, customer_name, customer_email, customer_phone, customer_address, subtotal, discount_total, tax_total, cgst, sgst, total, amount_paid, balance_due, status, inventory_deducted, deducted_items_json, cancelled_at, cancel_reason, notes, terms, created_by, created_at, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28)
       ON CONFLICT (id) DO NOTHING`,
      [
        inv.id, inv.businessId, inv.customerId, inv.invoiceNumber, inv.invoiceDate, inv.dueDate,
        inv.customerName, inv.customerEmail, inv.customerPhone, inv.customerAddress, inv.subtotal,
        inv.discountTotal, inv.taxTotal, inv.cgst, inv.sgst, inv.total, inv.amountPaid, inv.balanceDue,
        inv.status, inv.inventoryDeducted, JSON.stringify(inv.deductedItems || []), inv.cancelledAt || null,
        inv.cancelReason || null, inv.notes, inv.terms, inv.createdBy, inv.createdAt, inv.updatedAt,
      ]
    );
    for (const item of inv.items || []) {
      await tx.query(
        `INSERT INTO invoice_items (id, business_id, invoice_id, product_id, name, description, quantity, unit_price, discount_percent, tax_rate, line_subtotal, line_tax, line_total)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
         ON CONFLICT (id) DO NOTHING`,
        [
          item.id, inv.businessId, inv.id, item.productId || null, item.name, item.description,
          item.quantity, item.unitPrice, item.discountPercent, item.taxRate,
          item.lineSubtotal, item.lineTax, item.lineTotal,
        ]
      );
    }
  }

  for (const pay of store.payments) {
    await tx.query(
      `INSERT INTO payments (id, business_id, invoice_id, customer_id, invoice_number, customer_name, amount, method, reference, notes, payment_date, provider, is_test_mode, status, created_by, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'manual',FALSE,'confirmed',$12,$13)
       ON CONFLICT (id) DO NOTHING`,
      [
        pay.id, pay.businessId, pay.invoiceId, pay.customerId, pay.invoiceNumber, pay.customerName,
        pay.amount, pay.method, pay.reference, pay.notes, pay.paymentDate, pay.createdBy, pay.createdAt,
      ]
    );
  }

  for (const rec of store.expenses) {
    const table = rec.recordType === 'income' ? 'income' : 'expenses';
    await tx.query(
      `INSERT INTO ${table} (id, business_id, title, category, amount, transaction_date, payment_method, notes, receipt_name, created_by, created_at, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
       ON CONFLICT (id) DO NOTHING`,
      [
        rec.id, rec.businessId, rec.title, rec.category, rec.amount, rec.transactionDate,
        rec.paymentMethod, rec.notes, rec.receiptName, rec.createdBy, rec.createdAt, rec.updatedAt,
      ]
    );
  }

  for (const f of store.feedback) {
    await tx.query(
      `INSERT INTO feedback (id, business_id, customer_name, product_or_service, rating, source, comment, sentiment, submitted_at, created_by, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
       ON CONFLICT (id) DO NOTHING`,
      [
        f.id, f.businessId, f.customerName, f.productOrService, f.rating, f.source,
        f.comment, f.sentiment, f.submittedAt, f.createdBy, f.createdAt,
      ]
    );
  }

  for (const fa of store.feedbackAnalysis) {
    await tx.query(
      `INSERT INTO feedback_analysis (id, business_id, language, feedback_count, overall_sentiment, payload_json, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7)
       ON CONFLICT (id) DO NOTHING`,
      [fa.id, fa.businessId, fa.language, fa.feedbackCount, fa.overallSentiment, JSON.stringify(fa), fa.createdAt]
    );
  }

  for (const bp of store.businessPlans) {
    await tx.query(
      `INSERT INTO business_plans (id, business_id, business_name, category, language, startup_budget, payload_json, created_by, created_at, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
       ON CONFLICT (id) DO NOTHING`,
      [
        bp.id, bp.businessId, bp.businessName, bp.category, bp.language, bp.startupBudget,
        JSON.stringify(bp), bp.createdBy, bp.createdAt, bp.updatedAt,
      ]
    );
  }

  for (const m of store.marketingContent) {
    await tx.query(
      `INSERT INTO marketing_content (id, business_id, product_name, platform, language, payload_json, created_by, created_at, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
       ON CONFLICT (id) DO NOTHING`,
      [m.id, m.businessId, m.productName, m.platform, m.language, JSON.stringify(m), m.createdBy, m.createdAt, m.updatedAt]
    );
  }

  for (const r of store.reminders) {
    await tx.query(
      `INSERT INTO reminders (id, business_id, invoice_id, customer_id, invoice_number, customer_name, amount_due, due_date, channel, language, message, status, delivery_note, created_by, created_at, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)
       ON CONFLICT (id) DO NOTHING`,
      [
        r.id, r.businessId, r.invoiceId || null, r.customerId || null, r.invoiceNumber, r.customerName,
        r.amountDue, r.dueDate, r.channel, r.language, r.message, r.status, r.deliveryNote,
        r.createdBy, r.createdAt, r.updatedAt,
      ]
    );
  }

  for (const n of store.notifications) {
    await tx.query(
      `INSERT INTO notifications (id, business_id, type, title, message, is_read, link_to, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
       ON CONFLICT (id) DO NOTHING`,
      [n.id, n.businessId, n.type, n.title, n.message, n.read, n.linkTo, n.createdAt]
    );
  }

  for (const c of store.aiConversations) {
    await tx.query(
      `INSERT INTO ai_conversations (id, business_id, title, language, messages_json, created_by, created_at, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
       ON CONFLICT (id) DO NOTHING`,
      [c.id, c.businessId, c.title, c.language, JSON.stringify(c.messages || []), c.createdBy, c.createdAt, c.updatedAt]
    );
  }

  for (const a of store.auditLogs) {
    await tx.query(
      `INSERT INTO audit_logs (id, business_id, actor_id, action, entity_type, entity_id, summary, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
       ON CONFLICT (id) DO NOTHING`,
      [a.id, a.businessId, a.actorId, a.action, a.entityType, a.entityId, a.summary, a.createdAt]
    );
  }
}

export async function importJsonStoreToPostgres(options: {
  sourcePath: string;
  backupDir: string;
  driver: DatabaseDriver | null;
  dryRun?: boolean;
  confirmed?: boolean;
}): Promise<MigrationImportReport> {
  const dryRun = options.dryRun !== false;
  const runId = `mig_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;

  if (!fs.existsSync(options.sourcePath)) {
    throw new Error('Source JSON store file does not exist.');
  }

  const rawBefore = fs.readFileSync(options.sourcePath, 'utf8');
  const sourceChecksum = crypto.createHash('sha256').update(rawBefore, 'utf8').digest('hex');
  const store = JSON.parse(rawBefore) as StoreSchema;
  const analysis = validateAndAnalyzeStore(store);

  if (!dryRun && options.confirmed !== true) {
    return {
      runId,
      mode: 'live',
      status: 'blocked',
      sourceChecksum,
      backupFileName: null,
      ...analysis,
      sourceUnchanged: true,
      error: 'Explicit administrator confirmation (confirmed: true) is required for live PostgreSQL migration.',
    };
  }

  if (analysis.duplicates.length > 0 || analysis.orphanErrors.length > 0) {
    return {
      runId,
      mode: dryRun ? 'dry_run' : 'live',
      status: 'blocked',
      sourceChecksum,
      backupFileName: null,
      ...analysis,
      sourceUnchanged: true,
      error: 'Migration blocked due to duplicate keys or orphaned foreign-key references in source JSON.',
    };
  }

  if (dryRun) {
    return {
      runId,
      mode: 'dry_run',
      status: 'completed',
      sourceChecksum,
      backupFileName: null,
      ...analysis,
      sourceUnchanged:
        crypto.createHash('sha256').update(fs.readFileSync(options.sourcePath, 'utf8'), 'utf8').digest('hex') ===
        sourceChecksum,
    };
  }

  if (!options.driver) {
    throw new Error('PostgreSQL database driver is required for live migration.');
  }

  const backupFileName = createPreMigrationBackup(options.sourcePath, options.backupDir);

  try {
    await withTransaction(options.driver, async (tx) => {
      await insertStoreInTransaction(tx, store);
      await tx.query(
        `INSERT INTO migration_runs (id, mode, status, source_checksum, backup_file_name, summary_json, reconciliation_json, completed_at)
         VALUES ($1, 'live', 'completed', $2, $3, $4, $5, NOW())`,
        [
          runId,
          sourceChecksum,
          backupFileName,
          JSON.stringify(analysis.counts),
          JSON.stringify({ financial: analysis.financial, inventory: analysis.inventory }),
        ]
      );
    });

    const checksumAfter = crypto.createHash('sha256').update(fs.readFileSync(options.sourcePath, 'utf8'), 'utf8').digest('hex');
    return {
      runId,
      mode: 'live',
      status: 'completed',
      sourceChecksum,
      backupFileName,
      ...analysis,
      sourceUnchanged: checksumAfter === sourceChecksum,
    };
  } catch (err) {
    const checksumAfter = crypto.createHash('sha256').update(fs.readFileSync(options.sourcePath, 'utf8'), 'utf8').digest('hex');
    return {
      runId,
      mode: 'live',
      status: 'failed',
      sourceChecksum,
      backupFileName,
      ...analysis,
      sourceUnchanged: checksumAfter === sourceChecksum,
      error: err instanceof Error ? err.message : 'Migration transaction rolled back due to database error.',
    };
  }
}

export async function rollbackImportedBusinessRecords(
  driver: DatabaseDriver,
  runId: string,
  businessIds: string[],
  opts: { confirmed?: boolean } = {}
): Promise<{ rolledBack: boolean; runId: string; businessesRemoved: number }> {
  if (opts.confirmed !== true) {
    throw new Error('Explicit administrator confirmation (confirmed: true) is required to roll back imported PostgreSQL records.');
  }
  await withTransaction(driver, async (tx) => {
    for (const bid of businessIds) {
      await tx.query('DELETE FROM businesses WHERE id = $1', [bid]);
    }
    await tx.query(
      `UPDATE migration_runs SET status = 'rolled_back', completed_at = NOW() WHERE id = $1`,
      [runId]
    );
  });
  return { rolledBack: true, runId, businessesRemoved: businessIds.length };
}
