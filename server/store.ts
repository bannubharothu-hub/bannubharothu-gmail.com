import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { z } from 'zod';
import { isTempStoragePath } from './config';
import { logger } from './logger';
import type {
  AiConversation,
  AuditLog,
  BackupPreview,
  BusinessPlan,
  BusinessProfile,
  Customer,
  ExpenseRecord,
  FeedbackAnalysis,
  FeedbackItem,
  InventoryTransaction,
  Invoice,
  MarketingContent,
  NotificationItem,
  Payment,
  Product,
  Reminder,
  UserPublic,
} from '../src/types';
import type {
  AiInsightReport,
  AutomationRule,
  AutomationRunLog,
  BranchRecord,
  BusinessSubscription,
  CommPreferences,
  CommProviderConfig,
  EmployeeRecord,
  GatewayOrder,
  IntegrationConfig,
  InvoiceAdjustmentNote,
  NotificationDelivery,
  PaymentGatewayConfig,
  PrivacySettings,
  PublicContactSubmission,
  PurchaseOrder,
  RecurringInvoiceRule,
  SubscriptionPlanDef,
  SupplierRecord,
  SupportTicket,
  WebhookEventRecord,
} from '../src/platformTypes';

export interface StoredUser extends UserPublic {
  passwordHash: string;
  tokenVersion?: number;
}

export interface StoreSchema {
  users: StoredUser[];
  businesses: BusinessProfile[];
  customers: Customer[];
  products: Product[];
  invoices: Invoice[];
  payments: Payment[];
  expenses: ExpenseRecord[];
  inventoryTransactions: InventoryTransaction[];
  feedback: FeedbackItem[];
  feedbackAnalysis: FeedbackAnalysis[];
  businessPlans: BusinessPlan[];
  marketingContent: MarketingContent[];
  reminders: Reminder[];
  notifications: NotificationItem[];
  aiConversations: AiConversation[];
  auditLogs: AuditLog[];
  // Phases 5–14 collections (backward-compatible)
  paymentGatewayConfigs: PaymentGatewayConfig[];
  gatewayOrders: GatewayOrder[];
  webhookEvents: WebhookEventRecord[];
  commProviderConfigs: CommProviderConfig[];
  commPreferences: CommPreferences[];
  notificationDeliveries: NotificationDelivery[];
  planCatalog: SubscriptionPlanDef[];
  subscriptions: BusinessSubscription[];
  aiInsightsReports: AiInsightReport[];
  branches: BranchRecord[];
  employees: EmployeeRecord[];
  suppliers: SupplierRecord[];
  purchases: PurchaseOrder[];
  recurringInvoices: RecurringInvoiceRule[];
  invoiceNotes: InvoiceAdjustmentNote[];
  integrations: IntegrationConfig[];
  automationRules: AutomationRule[];
  automationRuns: AutomationRunLog[];
  privacySettings: PrivacySettings[];
  supportTickets: SupportTicket[];
  publicContacts: PublicContactSubmission[];
}

function getDataDir(): string {
  const override = process.env.ONE_VISION_DATA_DIR?.trim();
  return override ? path.resolve(override) : path.resolve(process.cwd(), '.data');
}

function getStorePath(): string {
  return path.resolve(getDataDir(), 'store.json');
}

function getBackupsDir(): string {
  return path.resolve(getDataDir(), 'backups');
}

const MAX_BACKUPS = 15;

function createEmptyStore(): StoreSchema {
  return {
    users: [],
    businesses: [],
    customers: [],
    products: [],
    invoices: [],
    payments: [],
    expenses: [],
    inventoryTransactions: [],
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

let memoryStore: StoreSchema | null = null;
let loadedFromPath: string | null = null;
let storageRecoveryNotice: string | null = null;
let activeLockPath: string | null = null;

function getLockPath(): string {
  return path.resolve(getDataDir(), '.instance.lock');
}

function isPidAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err: any) {
    // EPERM means the process exists but belongs to another user
    return err?.code === 'EPERM';
  }
}

export function acquireInstanceLock(): { ok: true } | { ok: false; error: string } {
  ensureDataDir();
  const lockPath = getLockPath();
  if (activeLockPath === lockPath) return { ok: true };

  const writeLock = () => {
    const fd = fs.openSync(lockPath, 'wx', 0o600);
    try {
      const payload = JSON.stringify({
        pid: process.pid,
        hostname: os.hostname(),
        startedAt: new Date().toISOString(),
      });
      fs.writeFileSync(fd, payload, 'utf8');
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
    activeLockPath = lockPath;
  };

  try {
    writeLock();
    return { ok: true };
  } catch (err: any) {
    if (err?.code !== 'EEXIST') {
      return { ok: false, error: 'Unable to create storage instance lock.' };
    }
    try {
      const raw = fs.readFileSync(lockPath, 'utf8');
      const existing = JSON.parse(raw) as { pid?: number; hostname?: string };
      if (existing.pid === process.pid) {
        activeLockPath = lockPath;
        return { ok: true };
      }
      if (existing.pid && isPidAlive(existing.pid)) {
        return {
          ok: false,
          error:
            'Another server instance is already using this JSON storage directory. Stop the other instance before starting this one.',
        };
      }
      logger.warn('storage.stale_lock_removed', { stalePid: existing.pid ?? null });
    } catch {
      logger.warn('storage.corrupt_lock_removed');
    }
    try {
      fs.unlinkSync(lockPath);
      writeLock();
      return { ok: true };
    } catch {
      return {
        ok: false,
        error: 'Unable to acquire storage instance lock after removing stale lock.',
      };
    }
  }
}

export function releaseInstanceLock(): void {
  if (!activeLockPath) return;
  const target = activeLockPath;
  activeLockPath = null;
  try {
    if (fs.existsSync(target)) {
      const raw = fs.readFileSync(target, 'utf8');
      const parsed = JSON.parse(raw) as { pid?: number };
      if (!parsed.pid || parsed.pid === process.pid) {
        fs.unlinkSync(target);
      }
    }
  } catch {
    // Best-effort cleanup during shutdown
  }
}

export function verifyStorageAvailability(): {
  accessible: boolean;
  writable: boolean;
  isTempStorage: boolean;
  error?: string;
} {
  const dataDir = getDataDir();
  const tempStorage = isTempStoragePath(dataDir);
  try {
    ensureDataDir();
    ensureBackupsDir();
    fs.accessSync(dataDir, fs.constants.R_OK | fs.constants.W_OK);
    fs.accessSync(getBackupsDir(), fs.constants.R_OK | fs.constants.W_OK);
    const probePath = path.resolve(dataDir, `.probe.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`);
    const fd = fs.openSync(probePath, 'w', 0o600);
    fs.writeFileSync(fd, 'ok', 'utf8');
    fs.fsyncSync(fd);
    fs.closeSync(fd);
    fs.unlinkSync(probePath);
    return { accessible: true, writable: true, isTempStorage: tempStorage };
  } catch {
    return {
      accessible: false,
      writable: false,
      isTempStorage: tempStorage,
      error: 'Storage directory is missing or not writable.',
    };
  }
}

export function getStorageHealth() {
  const avail = verifyStorageAvailability();
  const backups = listBackupsMeta();
  const lockHeld = Boolean(activeLockPath && fs.existsSync(activeLockPath));
  return {
    storageMode: 'local-server' as const,
    singleServerOnly: true,
    accessible: avail.accessible,
    writable: avail.writable,
    isTempStorage: avail.isTempStorage,
    lockHeld,
    backupCount: backups.length,
    recoveryActive: Boolean(storageRecoveryNotice),
    ...(avail.isTempStorage
      ? { warning: 'Temporary storage detected. Configure ONE_VISION_DATA_DIR on a persistent disk.' }
      : {}),
  };
}

export function getStoreRecoveryNotice(): string | null {
  return storageRecoveryNotice;
}

export function resetStoreCache(): void {
  memoryStore = null;
  loadedFromPath = null;
  storageRecoveryNotice = null;
}

function ensureDataDir(): void {
  const dir = getDataDir();
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

function ensureBackupsDir(): void {
  const dir = getBackupsDir();
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

function atomicWriteJson(filePath: string, data: unknown): void {
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const tempPath = `${filePath}.${process.pid}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  const payload = JSON.stringify(data, null, 2);
  let fd: number | null = null;
  try {
    fd = fs.openSync(tempPath, 'w', 0o600);
    fs.writeFileSync(fd, payload, 'utf8');
    fs.fsyncSync(fd);
    fs.closeSync(fd);
    fd = null;
    fs.renameSync(tempPath, filePath);
  } catch (err) {
    if (fd !== null) {
      try {
        fs.closeSync(fd);
      } catch {
        // Ignore close error
      }
    }
    try {
      if (fs.existsSync(tempPath)) fs.unlinkSync(tempPath);
    } catch {
      // Ignore cleanup error
    }
    throw err;
  }
}

function normalizeStore(parsed: unknown): StoreSchema {
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Store root must be a JSON object.');
  }
  const obj = parsed as Partial<StoreSchema>;
  const empty = createEmptyStore();
  return {
    users: Array.isArray(obj.users) ? obj.users : empty.users,
    businesses: Array.isArray(obj.businesses) ? obj.businesses : empty.businesses,
    customers: Array.isArray(obj.customers) ? obj.customers : empty.customers,
    products: Array.isArray(obj.products) ? obj.products : empty.products,
    invoices: Array.isArray(obj.invoices) ? obj.invoices : empty.invoices,
    payments: Array.isArray(obj.payments) ? obj.payments : empty.payments,
    expenses: Array.isArray(obj.expenses) ? obj.expenses : empty.expenses,
    inventoryTransactions: Array.isArray(obj.inventoryTransactions) ? obj.inventoryTransactions : empty.inventoryTransactions,
    feedback: Array.isArray(obj.feedback) ? obj.feedback : empty.feedback,
    feedbackAnalysis: Array.isArray(obj.feedbackAnalysis) ? obj.feedbackAnalysis : empty.feedbackAnalysis,
    businessPlans: Array.isArray(obj.businessPlans) ? obj.businessPlans : empty.businessPlans,
    marketingContent: Array.isArray(obj.marketingContent) ? obj.marketingContent : empty.marketingContent,
    reminders: Array.isArray(obj.reminders) ? obj.reminders : empty.reminders,
    notifications: Array.isArray(obj.notifications) ? obj.notifications : empty.notifications,
    aiConversations: Array.isArray(obj.aiConversations) ? obj.aiConversations : empty.aiConversations,
    auditLogs: Array.isArray(obj.auditLogs) ? obj.auditLogs : empty.auditLogs,
    paymentGatewayConfigs: Array.isArray(obj.paymentGatewayConfigs) ? obj.paymentGatewayConfigs : empty.paymentGatewayConfigs,
    gatewayOrders: Array.isArray(obj.gatewayOrders) ? obj.gatewayOrders : empty.gatewayOrders,
    webhookEvents: Array.isArray(obj.webhookEvents) ? obj.webhookEvents : empty.webhookEvents,
    commProviderConfigs: Array.isArray(obj.commProviderConfigs) ? obj.commProviderConfigs : empty.commProviderConfigs,
    commPreferences: Array.isArray(obj.commPreferences) ? obj.commPreferences : empty.commPreferences,
    notificationDeliveries: Array.isArray(obj.notificationDeliveries) ? obj.notificationDeliveries : empty.notificationDeliveries,
    planCatalog: Array.isArray(obj.planCatalog) ? obj.planCatalog : empty.planCatalog,
    subscriptions: Array.isArray(obj.subscriptions) ? obj.subscriptions : empty.subscriptions,
    aiInsightsReports: Array.isArray(obj.aiInsightsReports) ? obj.aiInsightsReports : empty.aiInsightsReports,
    branches: Array.isArray(obj.branches) ? obj.branches : empty.branches,
    employees: Array.isArray(obj.employees) ? obj.employees : empty.employees,
    suppliers: Array.isArray(obj.suppliers) ? obj.suppliers : empty.suppliers,
    purchases: Array.isArray(obj.purchases) ? obj.purchases : empty.purchases,
    recurringInvoices: Array.isArray(obj.recurringInvoices) ? obj.recurringInvoices : empty.recurringInvoices,
    invoiceNotes: Array.isArray(obj.invoiceNotes) ? obj.invoiceNotes : empty.invoiceNotes,
    integrations: Array.isArray(obj.integrations) ? obj.integrations : empty.integrations,
    automationRules: Array.isArray(obj.automationRules) ? obj.automationRules : empty.automationRules,
    automationRuns: Array.isArray(obj.automationRuns) ? obj.automationRuns : empty.automationRuns,
    privacySettings: Array.isArray(obj.privacySettings) ? obj.privacySettings : empty.privacySettings,
    supportTickets: Array.isArray(obj.supportTickets) ? obj.supportTickets : empty.supportTickets,
    publicContacts: Array.isArray(obj.publicContacts) ? obj.publicContacts : empty.publicContacts,
  };
}

export function createBackup(reason: string): { id: string; createdAt: string; reason: string; sizeBytes: number } | null {
  const storePath = getStorePath();
  if (!fs.existsSync(storePath)) return null;
  try {
    ensureBackupsDir();
    const safeReason = reason.replace(/[^a-z0-9_-]/gi, '').slice(0, 24) || 'auto';
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const filename = `store-${stamp}-${safeReason}.json`;
    const dest = path.resolve(getBackupsDir(), filename);
    const content = fs.readFileSync(storePath, 'utf8');
    // Verify current store is valid JSON before backing it up
    JSON.parse(content);
    const tempPath = `${dest}.${crypto.randomBytes(4).toString('hex')}.tmp`;
    const fd = fs.openSync(tempPath, 'w', 0o600);
    fs.writeFileSync(fd, content, 'utf8');
    fs.fsyncSync(fd);
    fs.closeSync(fd);
    fs.renameSync(tempPath, dest);

    // Rotate old backups
    const files = fs
      .readdirSync(getBackupsDir())
      .filter((f) => f.startsWith('store-') && f.endsWith('.json'))
      .sort()
      .reverse();
    for (const oldFile of files.slice(MAX_BACKUPS)) {
      try {
        fs.unlinkSync(path.resolve(getBackupsDir(), oldFile));
      } catch {
        // Ignore cleanup failure
      }
    }

    return {
      id: filename,
      createdAt: new Date().toISOString(),
      reason: safeReason,
      sizeBytes: Buffer.byteLength(content, 'utf8'),
    };
  } catch {
    return null;
  }
}

export function listBackupsMeta(): Array<{ createdAt: string; reason: string; sizeBytes: number }> {
  const dir = getBackupsDir();
  if (!fs.existsSync(dir)) return [];
  try {
    return fs
      .readdirSync(dir)
      .filter((f) => f.startsWith('store-') && f.endsWith('.json'))
      .sort()
      .reverse()
      .slice(0, MAX_BACKUPS)
      .map((filename) => {
        const stat = fs.statSync(path.resolve(dir, filename));
        const match = filename.match(/^store-\d{4}-\d{2}-\d{2}T[\d-]+Z-([a-z0-9_-]+)\.json$/i);
        return {
          createdAt: stat.mtime.toISOString(),
          reason: match ? match[1] : 'auto',
          sizeBytes: stat.size,
        };
      });
  } catch {
    return [];
  }
}

function tryLoadLatestValidBackup(): StoreSchema | null {
  const dir = getBackupsDir();
  if (!fs.existsSync(dir)) return null;
  const files = fs
    .readdirSync(dir)
    .filter((f) => f.startsWith('store-') && f.endsWith('.json'))
    .sort()
    .reverse();
  for (const file of files) {
    try {
      const raw = fs.readFileSync(path.resolve(dir, file), 'utf8');
      return normalizeStore(JSON.parse(raw));
    } catch {
      continue;
    }
  }
  return null;
}

export function loadStore(): StoreSchema {
  const storePath = getStorePath();
  if (memoryStore && loadedFromPath === storePath) return memoryStore;
  ensureDataDir();
  if (!fs.existsSync(storePath)) {
    const empty = createEmptyStore();
    atomicWriteJson(storePath, empty);
    memoryStore = empty;
    loadedFromPath = storePath;
    return empty;
  }
  try {
    const raw = fs.readFileSync(storePath, 'utf8');
    const parsed = JSON.parse(raw);
    memoryStore = normalizeStore(parsed);
    loadedFromPath = storePath;
    storageRecoveryNotice = null;
    return memoryStore;
  } catch {
    // Quarantine corrupt file so existing data is NEVER silently destroyed
    const quarantineName = `store.corrupt.${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
    const quarantinePath = path.resolve(getDataDir(), quarantineName);
    try {
      fs.copyFileSync(storePath, quarantinePath);
    } catch {
      // Best-effort quarantine
    }
    const recovered = tryLoadLatestValidBackup();
    if (recovered) {
      atomicWriteJson(storePath, recovered);
      memoryStore = recovered;
      loadedFromPath = storePath;
      storageRecoveryNotice = `Recovered store from backup after preserving invalid data file as ${quarantineName}.`;
      logger.error('storage.recovered_from_backup', { quarantineName });
      return memoryStore;
    }
    const empty = createEmptyStore();
    memoryStore = empty;
    loadedFromPath = storePath;
    storageRecoveryNotice = `Store file was unreadable. Original file preserved as ${quarantineName}.`;
    logger.error('storage.unreadable_quarantined', { quarantineName });
    // Do NOT overwrite storePath here; wait until an explicit mutation saves new state
    return empty;
  }
}

export function saveStore(store: StoreSchema): void {
  ensureDataDir();
  const storePath = getStorePath();
  atomicWriteJson(storePath, store);
  memoryStore = store;
  loadedFromPath = storePath;
}

// Bounded in-memory idempotency cache (prevents duplicate submissions on double-click/retry)
interface IdemEntry {
  status: number;
  body: unknown;
  expiresAt: number;
}
const IDEM_TTL_MS = 1000 * 60 * 10;
const IDEM_MAX_ENTRIES = 1000;
const idempotencyCache = new Map<string, IdemEntry>();

export function getIdempotentResponse(businessId: string, scope: string, rawKey: string | undefined): IdemEntry | null {
  if (!rawKey) return null;
  const key = rawKey.trim();
  if (!key || key.length > 128) return null;
  const mapKey = `${businessId}:${scope}:${key}`;
  const entry = idempotencyCache.get(mapKey);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    idempotencyCache.delete(mapKey);
    return null;
  }
  return entry;
}

export function setIdempotentResponse(
  businessId: string,
  scope: string,
  rawKey: string | undefined,
  status: number,
  body: unknown
): void {
  if (!rawKey) return;
  const key = rawKey.trim();
  if (!key || key.length > 128) return;
  const now = Date.now();
  if (idempotencyCache.size >= IDEM_MAX_ENTRIES) {
    for (const [k, v] of idempotencyCache.entries()) {
      if (now > v.expiresAt) idempotencyCache.delete(k);
    }
    if (idempotencyCache.size >= IDEM_MAX_ENTRIES) {
      const oldestKey = idempotencyCache.keys().next().value;
      if (oldestKey) idempotencyCache.delete(oldestKey);
    }
  }
  idempotencyCache.set(`${businessId}:${scope}:${key}`, {
    status,
    body,
    expiresAt: now + IDEM_TTL_MS,
  });
}

export function generateId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
}

export function nowIso(): string {
  return new Date().toISOString();
}

export function sanitizeUser(user: StoredUser): UserPublic {
  const { passwordHash: _removed, tokenVersion: _tv, ...pub } = user;
  return pub;
}

export function appendAudit(
  store: StoreSchema,
  businessId: string,
  actorId: string,
  action: string,
  entityType: string,
  entityId: string,
  summary: string
): void {
  store.auditLogs.unshift({
    id: generateId('aud'),
    businessId,
    actorId,
    action,
    entityType,
    entityId,
    summary,
    createdAt: nowIso(),
  });
  if (store.auditLogs.length > 5000) {
    store.auditLogs = store.auditLogs.slice(0, 5000);
  }
}

export function appendNotification(
  store: StoreSchema,
  businessId: string,
  type: NotificationItem['type'],
  title: string,
  message: string,
  linkTo: string
): void {
  store.notifications.unshift({
    id: generateId('ntf'),
    businessId,
    type,
    title,
    message,
    read: false,
    linkTo,
    createdAt: nowIso(),
  });
  const businessNotifs = store.notifications.filter((n) => n.businessId === businessId);
  if (businessNotifs.length > 100) {
    const keepIds = new Set(businessNotifs.slice(0, 100).map((n) => n.id));
    store.notifications = store.notifications.filter((n) => n.businessId !== businessId || keepIds.has(n.id));
  }
}

export function recomputeCustomerStats(store: StoreSchema, businessId: string, customerId: string): void {
  const customer = store.customers.find((c) => c.id === customerId && c.businessId === businessId);
  if (!customer) return;
  const customerInvoices = store.invoices.filter(
    (inv) =>
      inv.businessId === businessId &&
      inv.customerId === customerId &&
      inv.status !== 'draft' &&
      inv.status !== 'cancelled'
  );
  const validInvoiceIds = new Set(customerInvoices.map((i) => i.id));
  const customerPayments = store.payments.filter(
    (pay) => pay.businessId === businessId && pay.customerId === customerId && validInvoiceIds.has(pay.invoiceId)
  );
  const totalPurchases = roundMoney(customerInvoices.reduce((acc, inv) => acc + inv.total, 0));
  const totalPayments = roundMoney(customerPayments.reduce((acc, pay) => acc + pay.amount, 0));
  const outstandingAmount = roundMoney(Math.max(0, totalPurchases - totalPayments));
  customer.totalPurchases = totalPurchases;
  customer.totalPayments = totalPayments;
  customer.outstandingAmount = outstandingAmount;
  customer.invoiceCount = customerInvoices.length;
  customer.updatedAt = nowIso();
}

export function roundMoney(val: number): number {
  return Math.round((Number.isFinite(val) ? val : 0) * 100) / 100;
}

export function exportBusinessSnapshot(store: StoreSchema, businessId: string) {
  const business = store.businesses.find((b) => b.id === businessId) || null;
  const users = store.users.filter((u) => u.businessId === businessId).map(sanitizeUser);
  return {
    backupVersion: 1,
    exportedAt: nowIso(),
    business,
    users,
    customers: store.customers.filter((x) => x.businessId === businessId),
    products: store.products.filter((x) => x.businessId === businessId),
    invoices: store.invoices.filter((x) => x.businessId === businessId),
    payments: store.payments.filter((x) => x.businessId === businessId),
    expenses: store.expenses.filter((x) => x.businessId === businessId),
    inventoryTransactions: store.inventoryTransactions.filter((x) => x.businessId === businessId),
    feedback: store.feedback.filter((x) => x.businessId === businessId),
    feedbackAnalysis: store.feedbackAnalysis.filter((x) => x.businessId === businessId),
    businessPlans: store.businessPlans.filter((x) => x.businessId === businessId),
    marketingContent: store.marketingContent.filter((x) => x.businessId === businessId),
    reminders: store.reminders.filter((x) => x.businessId === businessId),
    notifications: store.notifications.filter((x) => x.businessId === businessId),
    aiConversations: store.aiConversations.filter((x) => x.businessId === businessId),
    auditLogs: store.auditLogs.filter((x) => x.businessId === businessId),
  };
}

// Strict backup validation schema for safe single-tenant restoration
const backupRecordBase = z.object({ id: z.string().min(1).max(100) }).passthrough();

const backupSnapshotSchema = z.object({
  exportedAt: z.string().optional(),
  business: z
    .object({
      businessName: z.string().trim().min(2).max(150).optional(),
      category: z.string().trim().max(100).optional(),
      location: z.string().trim().max(200).optional(),
      address: z.string().trim().max(300).optional(),
      city: z.string().trim().max(100).optional(),
      state: z.string().trim().max(100).optional(),
      postalCode: z.string().trim().max(20).optional(),
      country: z.string().trim().max(100).optional(),
      phone: z.string().trim().max(40).optional(),
      email: z.string().trim().max(180).optional(),
      currency: z.enum(['INR', 'USD', 'EUR', 'GBP', 'AED']).optional(),
      logoDataUrl: z.string().max(1_500_000).optional(),
      taxSettings: z
        .object({
          taxEnabled: z.boolean(),
          taxName: z.string().trim().max(30),
          taxRate: z.number().min(0).max(50),
          gstNumber: z.string().trim().max(40),
          includeTaxInPrice: z.boolean(),
          allowNegativeStock: z.boolean(),
          invoicePrefix: z.string().trim().min(1).max(12),
        })
        .optional(),
      notificationPrefs: z
        .object({
          lowStock: z.boolean(),
          paymentReminders: z.boolean(),
          invoiceActivity: z.boolean(),
          aiUpdates: z.boolean(),
        })
        .optional(),
    })
    .nullable()
    .optional(),
  customers: z.array(backupRecordBase.extend({ name: z.string().min(1) })).max(5000).optional().default([]),
  products: z
    .array(
      backupRecordBase.extend({
        name: z.string().min(1),
        purchasePrice: z.number().finite().min(0),
        sellingPrice: z.number().finite().min(0),
        stockQuantity: z.number().finite(),
        minStockLevel: z.number().finite().min(0),
      })
    )
    .max(5000)
    .optional()
    .default([]),
  invoices: z
    .array(
      backupRecordBase.extend({
        invoiceNumber: z.string().min(1),
        customerId: z.string().min(1),
        items: z.array(z.object({ name: z.string().min(1), quantity: z.number().finite().positive(), unitPrice: z.number().finite().min(0), lineTotal: z.number().finite() }).passthrough()),
        total: z.number().finite().min(0),
        amountPaid: z.number().finite().min(0),
        balanceDue: z.number().finite().min(0),
        status: z.enum(['draft', 'sent', 'partial', 'paid', 'overdue', 'cancelled']),
      })
    )
    .max(10000)
    .optional()
    .default([]),
  payments: z
    .array(
      backupRecordBase.extend({
        invoiceId: z.string().min(1),
        amount: z.number().finite().positive(),
        paymentDate: z.string().min(8),
      })
    )
    .max(20000)
    .optional()
    .default([]),
  expenses: z
    .array(
      backupRecordBase.extend({
        title: z.string().min(1),
        amount: z.number().finite().positive(),
        recordType: z.enum(['expense', 'income']),
        transactionDate: z.string().min(8),
      })
    )
    .max(20000)
    .optional()
    .default([]),
  inventoryTransactions: z.array(backupRecordBase).max(20000).optional().default([]),
  feedback: z.array(backupRecordBase.extend({ comment: z.string().min(1) })).max(5000).optional().default([]),
  feedbackAnalysis: z.array(backupRecordBase).max(500).optional().default([]),
  businessPlans: z.array(backupRecordBase).max(500).optional().default([]),
  marketingContent: z.array(backupRecordBase).max(1000).optional().default([]),
  reminders: z.array(backupRecordBase).max(5000).optional().default([]),
  notifications: z.array(backupRecordBase).max(500).optional().default([]),
  aiConversations: z.array(backupRecordBase).max(500).optional().default([]),
  auditLogs: z.array(backupRecordBase).max(5000).optional().default([]),
});

export type ValidatedBackupSnapshot = z.infer<typeof backupSnapshotSchema>;

export function validateBackupSnapshot(
  raw: unknown,
  targetBusinessId: string
): { ok: true; data: ValidatedBackupSnapshot; preview: BackupPreview } | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'Backup file must be a valid JSON object.' };
  }
  const parsed = backupSnapshotSchema.safeParse(raw);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return {
      ok: false,
      error: `Invalid backup format${issue ? ` (${issue.path.join('.') || 'root'}: ${issue.message})` : ''}.`,
    };
  }
  const data = parsed.data;
  const rawObj = raw as Record<string, unknown>;
  const warnings: string[] = [];

  if (data.business && typeof (rawObj.business as Record<string, unknown>)?.id === 'string') {
    const srcBizId = (rawObj.business as Record<string, unknown>).id as string;
    if (srcBizId !== targetBusinessId) {
      warnings.push('This backup originated from a different workspace ID. All records will be securely re-scoped to your current workspace and will never affect other businesses.');
    }
  }
  if (Array.isArray(rawObj.users) && rawObj.users.length > 0) {
    warnings.push('User accounts and passwords in backup files are ignored for security; your current sign-in credentials remain unchanged.');
  }
  if (data.business?.logoDataUrl && !/^data:image\/(png|jpeg|jpg|webp);base64,/i.test(data.business.logoDataUrl)) {
    return { ok: false, error: 'Backup business logo is not a valid PNG, JPEG, or WebP data URI.' };
  }

  return {
    ok: true,
    data,
    preview: {
      exportedAt: data.exportedAt || '',
      businessName: data.business?.businessName || '',
      counts: {
        customers: data.customers.length,
        products: data.products.length,
        invoices: data.invoices.length,
        payments: data.payments.length,
        expenses: data.expenses.length,
        inventoryTransactions: data.inventoryTransactions.length,
        feedback: data.feedback.length,
        businessPlans: data.businessPlans.length,
        marketingContent: data.marketingContent.length,
        reminders: data.reminders.length,
        aiConversations: data.aiConversations.length,
      },
      warnings,
    },
  };
}

export function restoreBusinessSnapshot(
  store: StoreSchema,
  targetBusinessId: string,
  actorId: string,
  snapshot: ValidatedBackupSnapshot
): { restoredCounts: BackupPreview['counts']; backupCreated: boolean } {
  const backup = createBackup('pre-restore');
  const biz = store.businesses.find((b) => b.id === targetBusinessId);
  if (!biz) {
    throw new Error('Target business workspace not found.');
  }

  const scopeRecord = <T extends { id: string }>(arr: T[]) => {
    const idMap = new Map<string, string>();
    // Ensure restored IDs never collide with OTHER businesses' record IDs
    const scoped = arr.map((item) => {
      const cloned = { ...item, businessId: targetBusinessId } as T & { businessId: string };
      idMap.set(item.id, item.id);
      return cloned;
    });
    return { scoped, idMap };
  };

  // Check for cross-tenant ID collisions before mutating anything
  const ensureUniqueIds = <T extends { id: string }>(existingOther: Array<{ id: string }>, incoming: T[]) => {
    const taken = new Set(existingOther.map((x) => x.id));
    const remap = new Map<string, string>();
    for (const item of incoming) {
      if (taken.has(item.id)) {
        const prefix = item.id.split('_')[0] || 'rec';
        remap.set(item.id, generateId(prefix));
      } else {
        remap.set(item.id, item.id);
      }
    }
    return remap;
  };

  const otherCustomers = store.customers.filter((x) => x.businessId !== targetBusinessId);
  const otherProducts = store.products.filter((x) => x.businessId !== targetBusinessId);
  const otherInvoices = store.invoices.filter((x) => x.businessId !== targetBusinessId);
  const otherPayments = store.payments.filter((x) => x.businessId !== targetBusinessId);
  const otherExpenses = store.expenses.filter((x) => x.businessId !== targetBusinessId);
  const otherInvTx = store.inventoryTransactions.filter((x) => x.businessId !== targetBusinessId);
  const otherFeedback = store.feedback.filter((x) => x.businessId !== targetBusinessId);
  const otherFeedbackAnalysis = store.feedbackAnalysis.filter((x) => x.businessId !== targetBusinessId);
  const otherPlans = store.businessPlans.filter((x) => x.businessId !== targetBusinessId);
  const otherMarketing = store.marketingContent.filter((x) => x.businessId !== targetBusinessId);
  const otherReminders = store.reminders.filter((x) => x.businessId !== targetBusinessId);
  const otherNotifs = store.notifications.filter((x) => x.businessId !== targetBusinessId);
  const otherChats = store.aiConversations.filter((x) => x.businessId !== targetBusinessId);
  const otherAudits = store.auditLogs.filter((x) => x.businessId !== targetBusinessId);

  const custMap = ensureUniqueIds(otherCustomers, snapshot.customers);
  const prodMap = ensureUniqueIds(otherProducts, snapshot.products);
  const invMap = ensureUniqueIds(otherInvoices, snapshot.invoices);
  const payMap = ensureUniqueIds(otherPayments, snapshot.payments);
  const expMap = ensureUniqueIds(otherExpenses, snapshot.expenses);
  const txMap = ensureUniqueIds(otherInvTx, snapshot.inventoryTransactions);
  const fbkMap = ensureUniqueIds(otherFeedback, snapshot.feedback);
  const fbaMap = ensureUniqueIds(otherFeedbackAnalysis, snapshot.feedbackAnalysis);
  const bplMap = ensureUniqueIds(otherPlans, snapshot.businessPlans);
  const mktMap = ensureUniqueIds(otherMarketing, snapshot.marketingContent);
  const remMap = ensureUniqueIds(otherReminders, snapshot.reminders);
  const ntfMap = ensureUniqueIds(otherNotifs, snapshot.notifications);
  const aicMap = ensureUniqueIds(otherChats, snapshot.aiConversations);
  const audMap = ensureUniqueIds(otherAudits, snapshot.auditLogs);

  const applyId = <T extends { id: string }>(item: T, map: Map<string, string>) => ({
    ...item,
    id: map.get(item.id) || item.id,
    businessId: targetBusinessId,
  });

  if (snapshot.business) {
    Object.assign(biz, {
      ...(snapshot.business.businessName ? { businessName: snapshot.business.businessName } : {}),
      ...(snapshot.business.category !== undefined ? { category: snapshot.business.category } : {}),
      ...(snapshot.business.location !== undefined ? { location: snapshot.business.location } : {}),
      ...(snapshot.business.address !== undefined ? { address: snapshot.business.address } : {}),
      ...(snapshot.business.city !== undefined ? { city: snapshot.business.city } : {}),
      ...(snapshot.business.state !== undefined ? { state: snapshot.business.state } : {}),
      ...(snapshot.business.postalCode !== undefined ? { postalCode: snapshot.business.postalCode } : {}),
      ...(snapshot.business.country !== undefined ? { country: snapshot.business.country } : {}),
      ...(snapshot.business.phone !== undefined ? { phone: snapshot.business.phone } : {}),
      ...(snapshot.business.email !== undefined ? { email: snapshot.business.email } : {}),
      ...(snapshot.business.currency ? { currency: snapshot.business.currency } : {}),
      ...(snapshot.business.logoDataUrl !== undefined ? { logoDataUrl: snapshot.business.logoDataUrl } : {}),
      ...(snapshot.business.taxSettings ? { taxSettings: { ...biz.taxSettings, ...snapshot.business.taxSettings } } : {}),
      ...(snapshot.business.notificationPrefs
        ? { notificationPrefs: { ...biz.notificationPrefs, ...snapshot.business.notificationPrefs } }
        : {}),
      updatedAt: nowIso(),
    });
  }

  const nextCustomers = snapshot.customers.map((c) => applyId(c, custMap)) as unknown as Customer[];
  const nextProducts = snapshot.products.map((p) => applyId(p, prodMap)) as unknown as Product[];
  const nextInvoices = snapshot.invoices.map((inv) => {
    const mapped = applyId(inv, invMap) as unknown as Invoice;
    mapped.customerId = custMap.get(mapped.customerId) || mapped.customerId;
    mapped.items = (mapped.items || []).map((it) => ({
      ...it,
      productId: it.productId ? prodMap.get(it.productId) || it.productId : null,
    }));
    mapped.deductedItems = (mapped.deductedItems || []).map((di) => ({
      ...di,
      productId: prodMap.get(di.productId) || di.productId,
    }));
    return mapped;
  });
  const nextPayments = snapshot.payments.map((p) => {
    const mapped = applyId(p, payMap) as unknown as Payment;
    mapped.invoiceId = invMap.get(mapped.invoiceId) || mapped.invoiceId;
    if (mapped.customerId) mapped.customerId = custMap.get(mapped.customerId) || mapped.customerId;
    return mapped;
  });
  const nextExpenses = snapshot.expenses.map((e) => applyId(e, expMap)) as unknown as ExpenseRecord[];
  const nextInvTx = snapshot.inventoryTransactions.map((t) => {
    const mapped = applyId(t, txMap) as unknown as InventoryTransaction;
    if (mapped.productId) mapped.productId = prodMap.get(mapped.productId) || mapped.productId;
    return mapped;
  });
  const nextFeedback = snapshot.feedback.map((f) => applyId(f, fbkMap)) as unknown as FeedbackItem[];
  const nextFeedbackAnalysis = snapshot.feedbackAnalysis.map((a) => applyId(a, fbaMap)) as unknown as FeedbackAnalysis[];
  const nextPlans = snapshot.businessPlans.map((p) => applyId(p, bplMap)) as unknown as BusinessPlan[];
  const nextMarketing = snapshot.marketingContent.map((m) => applyId(m, mktMap)) as unknown as MarketingContent[];
  const nextReminders = snapshot.reminders.map((r) => {
    const mapped = applyId(r, remMap) as unknown as Reminder;
    if (mapped.invoiceId) mapped.invoiceId = invMap.get(mapped.invoiceId) || mapped.invoiceId;
    if (mapped.customerId) mapped.customerId = custMap.get(mapped.customerId) || mapped.customerId;
    return mapped;
  });
  const nextNotifs = snapshot.notifications.map((n) => applyId(n, ntfMap)) as unknown as NotificationItem[];
  const nextChats = snapshot.aiConversations.map((c) => applyId(c, aicMap)) as unknown as AiConversation[];
  const nextAudits = scopeRecord(snapshot.auditLogs).scoped.map((a) => applyId(a, audMap)) as unknown as AuditLog[];

  store.customers = [...otherCustomers, ...nextCustomers];
  store.products = [...otherProducts, ...nextProducts];
  store.invoices = [...otherInvoices, ...nextInvoices];
  store.payments = [...otherPayments, ...nextPayments];
  store.expenses = [...otherExpenses, ...nextExpenses];
  store.inventoryTransactions = [...otherInvTx, ...nextInvTx];
  store.feedback = [...otherFeedback, ...nextFeedback];
  store.feedbackAnalysis = [...otherFeedbackAnalysis, ...nextFeedbackAnalysis];
  store.businessPlans = [...otherPlans, ...nextPlans];
  store.marketingContent = [...otherMarketing, ...nextMarketing];
  store.reminders = [...otherReminders, ...nextReminders];
  store.notifications = [...otherNotifs, ...nextNotifs];
  store.aiConversations = [...otherChats, ...nextChats];
  store.auditLogs = [...otherAudits, ...nextAudits];

  for (const c of nextCustomers) {
    recomputeCustomerStats(store, targetBusinessId, c.id);
  }

  appendAudit(
    store,
    targetBusinessId,
    actorId,
    'business.restore',
    'business',
    targetBusinessId,
    `Restored workspace backup (${nextInvoices.length} invoices, ${nextProducts.length} products, ${nextCustomers.length} customers)`
  );

  return {
    backupCreated: Boolean(backup),
    restoredCounts: {
      customers: nextCustomers.length,
      products: nextProducts.length,
      invoices: nextInvoices.length,
      payments: nextPayments.length,
      expenses: nextExpenses.length,
      inventoryTransactions: nextInvTx.length,
      feedback: nextFeedback.length,
      businessPlans: nextPlans.length,
      marketingContent: nextMarketing.length,
      reminders: nextReminders.length,
      aiConversations: nextChats.length,
    },
  };
}

export function deleteBusinessCompletely(store: StoreSchema, businessId: string): void {
  store.users = store.users.filter((x) => x.businessId !== businessId);
  store.businesses = store.businesses.filter((x) => x.id !== businessId);
  store.customers = store.customers.filter((x) => x.businessId !== businessId);
  store.products = store.products.filter((x) => x.businessId !== businessId);
  store.invoices = store.invoices.filter((x) => x.businessId !== businessId);
  store.payments = store.payments.filter((x) => x.businessId !== businessId);
  store.expenses = store.expenses.filter((x) => x.businessId !== businessId);
  store.inventoryTransactions = store.inventoryTransactions.filter((x) => x.businessId !== businessId);
  store.feedback = store.feedback.filter((x) => x.businessId !== businessId);
  store.feedbackAnalysis = store.feedbackAnalysis.filter((x) => x.businessId !== businessId);
  store.businessPlans = store.businessPlans.filter((x) => x.businessId !== businessId);
  store.marketingContent = store.marketingContent.filter((x) => x.businessId !== businessId);
  store.reminders = store.reminders.filter((x) => x.businessId !== businessId);
  store.notifications = store.notifications.filter((x) => x.businessId !== businessId);
  store.aiConversations = store.aiConversations.filter((x) => x.businessId !== businessId);
  store.auditLogs = store.auditLogs.filter((x) => x.businessId !== businessId);
  store.paymentGatewayConfigs = store.paymentGatewayConfigs.filter((x) => x.businessId !== businessId);
  store.gatewayOrders = store.gatewayOrders.filter((x) => x.businessId !== businessId);
  store.webhookEvents = store.webhookEvents.filter((x) => x.businessId !== businessId);
  store.commProviderConfigs = store.commProviderConfigs.filter((x) => x.businessId !== businessId);
  store.commPreferences = store.commPreferences.filter((x) => x.businessId !== businessId);
  store.notificationDeliveries = store.notificationDeliveries.filter((x) => x.businessId !== businessId);
  store.subscriptions = store.subscriptions.filter((x) => x.businessId !== businessId);
  store.aiInsightsReports = store.aiInsightsReports.filter((x) => x.businessId !== businessId);
  store.branches = store.branches.filter((x) => x.businessId !== businessId);
  store.employees = store.employees.filter((x) => x.businessId !== businessId);
  store.suppliers = store.suppliers.filter((x) => x.businessId !== businessId);
  store.purchases = store.purchases.filter((x) => x.businessId !== businessId);
  store.recurringInvoices = store.recurringInvoices.filter((x) => x.businessId !== businessId);
  store.invoiceNotes = store.invoiceNotes.filter((x) => x.businessId !== businessId);
  store.integrations = store.integrations.filter((x) => x.businessId !== businessId);
  store.automationRules = store.automationRules.filter((x) => x.businessId !== businessId);
  store.automationRuns = store.automationRuns.filter((x) => x.businessId !== businessId);
  store.privacySettings = store.privacySettings.filter((x) => x.businessId !== businessId);
  store.supportTickets = store.supportTickets.filter((x) => x.businessId !== businessId);
}
