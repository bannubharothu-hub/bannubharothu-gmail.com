import dotenv from 'dotenv';
dotenv.config();

import express, { type NextFunction, type Request, type Response } from 'express';
import http from 'http';
import path from 'path';
import { format } from 'date-fns';
import { z } from 'zod';
import { isOriginAllowed, validateRuntimeConfig } from './server/config';
import { getPostgresConnectionStatus } from './server/db/pool';
import { createRequestLoggerMiddleware, logger, type RequestWithId } from './server/logger';
import {
  createRateLimiter,
  dummyVerifyPassword,
  hashPassword,
  requireAuth,
  revokeSessionToken,
  signSessionToken,
  verifyPassword,
  type AuthedRequest,
} from './server/auth';
import {
  analyzeFeedbackWithGemini,
  BUSINESS_PLAN_SECTION_KEYS,
  generateBusinessPlanWithGemini,
  generateMarketingWithGemini,
  isGeminiConfigured,
  runBusinessAssistantWithGemini,
} from './server/gemini';
import { computeBusinessAnalytics } from './server/analytics';
import { seedDemoWorkspace } from './server/demoSeed';
import {
  acquireInstanceLock,
  appendAudit,
  appendNotification,
  createBackup,
  deleteBusinessCompletely,
  exportBusinessSnapshot,
  generateId,
  getIdempotentResponse,
  getStorageHealth,
  getStoreRecoveryNotice,
  listBackupsMeta,
  loadStore,
  nowIso,
  recomputeCustomerStats,
  releaseInstanceLock,
  restoreBusinessSnapshot,
  roundMoney,
  sanitizeUser,
  saveStore,
  setIdempotentResponse,
  validateBackupSnapshot,
  verifyStorageAvailability,
} from './server/store';
import { checkSubscriptionLimit } from './server/platformDefaults';
import { registerPlatformRoutes } from './server/platformRoutes';
import type { Invoice, InvoiceItem, Language } from './src/types';

export const app = express();
const SERVER_STARTED_AT = Date.now();
const runtimeConfig = validateRuntimeConfig();
const PORT = runtimeConfig.port;

app.disable('x-powered-by');
app.set('trust proxy', runtimeConfig.trustProxy);

// Structured request/performance logging with secret redaction
app.use(createRequestLoggerMiddleware());

// Security headers compatible with HTTPS production and AI Studio iframe runtime
app.use((req, res, next) => {
  const isHttps = req.secure || String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() === 'https';
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-DNS-Prefetch-Control', 'off');
  res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  if (runtimeConfig.isProduction) {
    if (isHttps) {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' data: https://fonts.gstatic.com; img-src 'self' data: blob: https:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'"
    );
  }
  next();
});

// Strict CORS enforcement for API routes using configured ALLOWED_ORIGINS / APP_URL and same-origin host
app.use('/api', (req, res, next) => {
  const origin = typeof req.headers.origin === 'string' ? req.headers.origin : undefined;
  const isHttps = req.secure || String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() === 'https';
  const currentConfig = validateRuntimeConfig();
  if (origin) {
    if (!isOriginAllowed(origin, req.get('host'), isHttps, currentConfig.allowedOrigins)) {
      res.status(403).json({ ok: false, error: 'Origin not allowed by CORS policy.' });
      return;
    }
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,DELETE,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Authorization,Content-Type,Idempotency-Key,X-Request-Id');
    res.setHeader('Access-Control-Max-Age', '600');
  }
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  next();
});

app.use(
  express.json({
    limit: '5mb',
    verify: (req, _res, buf) => {
      const url = (req as Request).originalUrl || '';
      if (url.startsWith('/api/payment-gateway/webhooks/')) {
        (req as Request & { rawBody?: string }).rawBody = buf.toString('utf8');
      }
    },
  })
);
app.use(express.urlencoded({ extended: false, limit: '100kb' }));

// Handle malformed or oversized JSON bodies cleanly without leaking internals
app.use((err: Error & { type?: string; status?: number }, _req: Request, res: Response, next: NextFunction) => {
  if (err && err.type === 'entity.too.large') {
    res.status(413).json({ ok: false, error: 'Request payload is too large (maximum 5 MB).' });
    return;
  }
  if (err instanceof SyntaxError && 'status' in err && err.status === 400) {
    res.status(400).json({ ok: false, error: 'Invalid JSON request body.' });
    return;
  }
  next(err);
});

const apiRateLimitMax = Number(process.env.API_RATE_LIMIT_MAX) > 0 ? Number(process.env.API_RATE_LIMIT_MAX) : 120;
const apiLimiter = createRateLimiter(apiRateLimitMax, 60_000, 'api:global');
const authLimiter = createRateLimiter(25, 60_000);
const aiLimiter = createRateLimiter(20, 60_000);
const sensitiveLimiter = createRateLimiter(15, 60_000);

app.use('/api', (req, res, next) => {
  if (req.path === '/health' || req.path === '/ready') {
    next();
    return;
  }
  apiLimiter(req, res, next);
});

const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const dateStringSchema = z.string().trim().refine((val) => {
  if (!ISO_DATE_REGEX.test(val)) return false;
  const [y, m, d] = val.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}, 'Enter a valid date (YYYY-MM-DD).');

function readIdempotencyKey(req: Request): string | undefined {
  const header = req.headers['idempotency-key'];
  if (typeof header === 'string' && header.trim().length > 0) return header.trim().slice(0, 128);
  return undefined;
}

function handleValidationError(res: Response, parsedError: z.ZodError) {
  const first = parsedError.issues[0];
  res.status(400).json({
    ok: false,
    error: first ? `${first.path.join('.') || 'Input'}: ${first.message}` : 'Invalid request payload',
  });
}

// Liveness health check (secret-free)
app.get('/api/health', (_req, res) => {
  const recoveryNotice = getStoreRecoveryNotice();
  const storage = getStorageHealth();
  res.json({
    ok: true,
    data: {
      status: 'ok',
      uptimeSeconds: Math.round((Date.now() - SERVER_STARTED_AT) / 1000),
      aiConfigured: isGeminiConfigured(),
      storageMode: 'local-server',
      singleServerOnly: true,
      storageRecovered: Boolean(recoveryNotice),
      tempStorageWarning: storage.isTempStorage,
    },
  });
});

// Readiness check (verifies storage availability, write permission, lock state, and config validity)
app.get('/api/ready', (_req, res) => {
  const currentConfig = validateRuntimeConfig();
  const storage = getStorageHealth();
  const requireLock = process.env.DISABLE_AUTO_LISTEN !== '1';
  const ready =
    storage.accessible &&
    storage.writable &&
    currentConfig.errors.length === 0 &&
    (!requireLock || storage.lockHeld);

  const payload = {
    ok: ready,
    data: {
      status: ready ? 'ready' : 'not_ready',
      checks: {
        configValid: currentConfig.errors.length === 0,
        storageAccessible: storage.accessible,
        storageWritable: storage.writable,
        singleInstanceLockHeld: storage.lockHeld,
        isTempStorage: storage.isTempStorage,
        backupCount: storage.backupCount,
        aiConfigured: isGeminiConfigured(),
      },
      ...(storage.isTempStorage
        ? { warning: 'Temporary storage detected. Mount a persistent disk and set ONE_VISION_DATA_DIR.' }
        : {}),
    },
  };
  res.status(ready ? 200 : 503).json(payload);
});

// Authenticated, non-sensitive database migration readiness summary
app.get('/api/system/database-status', requireAuth, (_req: AuthedRequest, res) => {
  res.json({
    ok: true,
    data: {
      activeStorageMode: 'local-server',
      postgresql: getPostgresConnectionStatus(),
      singleServerOnly: true,
    },
  });
});

// ========================
// AUTHENTICATION & ACCOUNT
// ========================

const registerSchema = z.object({
  ownerName: z.string().trim().min(2).max(120),
  businessName: z.string().trim().min(2).max(150),
  email: z.string().trim().email().max(180),
  phone: z.string().trim().max(40).optional().default(''),
  password: z.string().min(8).max(128),
  category: z.string().trim().min(2).max(100),
  preferredLanguage: z.enum(['en', 'te', 'hi']).optional().default('en'),
});

app.post('/api/auth/register', authLimiter, (req, res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) return handleValidationError(res, parsed.error);
  const store = loadStore();
  const normalizedEmail = parsed.data.email.toLowerCase();
  if (store.users.some((u) => u.email.toLowerCase() === normalizedEmail)) {
    res.status(409).json({ ok: false, error: 'An account with this email already exists.' });
    return;
  }

  const businessId = generateId('biz');
  const userId = generateId('usr');
  const timestamp = nowIso();

  const business = {
    id: businessId,
    ownerUserId: userId,
    businessName: parsed.data.businessName,
    category: parsed.data.category,
    location: '',
    address: '',
    city: '',
    state: '',
    postalCode: '',
    country: 'India',
    phone: parsed.data.phone,
    email: normalizedEmail,
    currency: 'INR' as const,
    logoDataUrl: '',
    onboardingCompleted: false,
    onboardingStep: 1,
    demoModeActive: false,
    taxSettings: {
      taxEnabled: true,
      taxName: 'GST',
      taxRate: 18,
      gstNumber: '',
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
    createdAt: timestamp,
    updatedAt: timestamp,
  };

  const user = {
    id: userId,
    businessId,
    ownerName: parsed.data.ownerName,
    email: normalizedEmail,
    phone: parsed.data.phone,
    role: 'owner' as const,
    preferredLanguage: parsed.data.preferredLanguage,
    theme: 'dark' as const,
    passwordHash: hashPassword(parsed.data.password),
    tokenVersion: 0,
    createdAt: timestamp,
    updatedAt: timestamp,
  };

  store.businesses.push(business);
  store.users.push(user);
  appendAudit(store, businessId, userId, 'auth.register', 'business', businessId, 'Registered new business workspace');
  appendNotification(
    store,
    businessId,
    'system',
    'Welcome to One Vision. Multiple Innovations.',
    'Complete your business setup to start billing, managing inventory, and running AI tools.',
    '/onboarding'
  );
  saveStore(store);

  const token = signSessionToken(userId, businessId, 0);
  res.status(201).json({
    ok: true,
    data: {
      token,
      user: sanitizeUser(user),
      business,
    },
  });
});

const loginSchema = z.object({
  email: z.string().trim().email().max(180),
  password: z.string().min(1).max(128),
});

app.post('/api/auth/login', authLimiter, (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) return handleValidationError(res, parsed.error);
  const store = loadStore();
  const user = store.users.find((u) => u.email.toLowerCase() === parsed.data.email.toLowerCase());
  if (!user) {
    dummyVerifyPassword(parsed.data.password);
    res.status(401).json({ ok: false, error: 'Invalid email or password.' });
    return;
  }
  if (!verifyPassword(parsed.data.password, user.passwordHash)) {
    res.status(401).json({ ok: false, error: 'Invalid email or password.' });
    return;
  }
  const business = store.businesses.find((b) => b.id === user.businessId);
  if (!business) {
    res.status(404).json({ ok: false, error: 'Workspace not found for this account.' });
    return;
  }
  const token = signSessionToken(user.id, user.businessId, user.tokenVersion ?? 0);
  res.json({
    ok: true,
    data: {
      token,
      user: sanitizeUser(user),
      business,
    },
  });
});

app.post('/api/auth/logout', requireAuth, (req: AuthedRequest, res) => {
  revokeSessionToken(req.auth!.tokenJti, req.auth!.tokenExp);
  res.json({ ok: true, data: { loggedOut: true } });
});

app.post('/api/auth/forgot-password', authLimiter, (req, res) => {
  const parsed = z.object({ email: z.string().trim().email() }).safeParse(req.body);
  if (!parsed.success) return handleValidationError(res, parsed.error);
  // Honest integration status: no email server configured
  res.json({
    ok: true,
    data: {
      message:
        'Password reset emails require an email delivery service (not connected in local-server mode). If you know your current password, you can change it anytime under Settings > Security.',
    },
  });
});

app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
  const store = loadStore();
  const business = store.businesses.find((b) => b.id === req.auth!.businessId);
  if (!business) {
    res.status(404).json({ ok: false, error: 'Workspace not found for this account.' });
    return;
  }
  res.json({
    ok: true,
    data: {
      user: req.auth!.user,
      business,
      aiConfigured: isGeminiConfigured(),
    },
  });
});

const profileUpdateSchema = z.object({
  ownerName: z.string().trim().min(2).max(120).optional(),
  phone: z.string().trim().max(40).optional(),
  preferredLanguage: z.enum(['en', 'te', 'hi']).optional(),
  theme: z.enum(['dark', 'light']).optional(),
});

app.put('/api/auth/profile', requireAuth, (req: AuthedRequest, res) => {
  const parsed = profileUpdateSchema.safeParse(req.body);
  if (!parsed.success) return handleValidationError(res, parsed.error);
  const store = loadStore();
  const user = store.users.find((u) => u.id === req.auth!.user.id && u.businessId === req.auth!.businessId);
  if (!user) return res.status(404).json({ ok: false, error: 'User not found.' });
  Object.assign(user, parsed.data, { updatedAt: nowIso() });
  saveStore(store);
  res.json({ ok: true, data: sanitizeUser(user) });
});

const passwordChangeSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(8).max(128),
});

app.put('/api/auth/password', requireAuth, sensitiveLimiter, (req: AuthedRequest, res) => {
  const parsed = passwordChangeSchema.safeParse(req.body);
  if (!parsed.success) return handleValidationError(res, parsed.error);
  const store = loadStore();
  const user = store.users.find((u) => u.id === req.auth!.user.id && u.businessId === req.auth!.businessId);
  if (!user || !verifyPassword(parsed.data.currentPassword, user.passwordHash)) {
    res.status(400).json({ ok: false, error: 'Current password is incorrect.' });
    return;
  }
  user.passwordHash = hashPassword(parsed.data.newPassword);
  user.tokenVersion = (user.tokenVersion ?? 0) + 1;
  user.updatedAt = nowIso();
  revokeSessionToken(req.auth!.tokenJti, req.auth!.tokenExp);
  appendAudit(store, req.auth!.businessId, user.id, 'auth.password_change', 'user', user.id, 'Updated account password and rotated session');
  saveStore(store);
  const nextToken = signSessionToken(user.id, user.businessId, user.tokenVersion);
  res.json({ ok: true, data: { updated: true, token: nextToken } });
});

// ========================
// BUSINESS & ONBOARDING
// ========================

const businessUpdateSchema = z.object({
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
  onboardingCompleted: z.boolean().optional(),
  onboardingStep: z.number().int().min(1).max(8).optional(),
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
});

app.put('/api/business', requireAuth, (req: AuthedRequest, res) => {
  const parsed = businessUpdateSchema.safeParse(req.body);
  if (!parsed.success) return handleValidationError(res, parsed.error);
  const store = loadStore();
  const business = store.businesses.find((b) => b.id === req.auth!.businessId);
  if (!business) return res.status(404).json({ ok: false, error: 'Business not found.' });

  if (parsed.data.logoDataUrl && parsed.data.logoDataUrl.length > 0) {
    if (!/^data:image\/(png|jpeg|jpg|webp);base64,/i.test(parsed.data.logoDataUrl)) {
      res.status(400).json({ ok: false, error: 'Logo must be a valid PNG, JPEG, or WebP image.' });
      return;
    }
  }

  Object.assign(business, {
    ...parsed.data,
    taxSettings: parsed.data.taxSettings ? { ...business.taxSettings, ...parsed.data.taxSettings } : business.taxSettings,
    notificationPrefs: parsed.data.notificationPrefs
      ? { ...business.notificationPrefs, ...parsed.data.notificationPrefs }
      : business.notificationPrefs,
    updatedAt: nowIso(),
  });
  appendAudit(store, business.id, req.auth!.user.id, 'business.update', 'business', business.id, 'Updated business profile/settings');
  saveStore(store);
  res.json({ ok: true, data: business });
});

app.post('/api/demo/seed', requireAuth, sensitiveLimiter, (req: AuthedRequest, res) => {
  const store = loadStore();
  createBackup('pre-demo-seed');
  const result = seedDemoWorkspace(store, req.auth!.businessId, req.auth!.user.id);
  if (!result.seeded) {
    res.status(400).json({ ok: false, error: result.message });
    return;
  }
  saveStore(store);
  res.json({ ok: true, data: result });
});

app.get('/api/business/export', requireAuth, sensitiveLimiter, (req: AuthedRequest, res) => {
  const store = loadStore();
  const snapshot = exportBusinessSnapshot(store, req.auth!.businessId);
  res.json({ ok: true, data: snapshot });
});

app.get('/api/business/backups', requireAuth, (req: AuthedRequest, res) => {
  const backups = listBackupsMeta();
  const notice = getStoreRecoveryNotice();
  res.json({ ok: true, data: { backups, recoveryNotice: notice } });
});

app.post('/api/business/restore/preview', requireAuth, sensitiveLimiter, (req: AuthedRequest, res) => {
  const check = validateBackupSnapshot(req.body?.snapshot ?? req.body, req.auth!.businessId);
  if (!check.ok) {
    res.status(400).json({ ok: false, error: check.error });
    return;
  }
  res.json({ ok: true, data: check.preview });
});

app.post('/api/business/restore', requireAuth, sensitiveLimiter, (req: AuthedRequest, res) => {
  if (req.body?.confirmed !== true) {
    res.status(400).json({ ok: false, error: 'Explicit confirmation is required before restoring a backup.' });
    return;
  }
  const check = validateBackupSnapshot(req.body?.snapshot, req.auth!.businessId);
  if (!check.ok) {
    res.status(400).json({ ok: false, error: check.error });
    return;
  }
  const store = loadStore();
  const result = restoreBusinessSnapshot(store, req.auth!.businessId, req.auth!.user.id, check.data);
  saveStore(store);
  res.json({ ok: true, data: result });
});

app.delete('/api/business', requireAuth, sensitiveLimiter, (req: AuthedRequest, res) => {
  const parsed = z.object({ confirmation: z.literal('DELETE') }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ ok: false, error: 'Type DELETE to confirm permanent account deletion.' });
    return;
  }
  const store = loadStore();
  createBackup('pre-delete');
  deleteBusinessCompletely(store, req.auth!.businessId);
  revokeSessionToken(req.auth!.tokenJti, req.auth!.tokenExp);
  saveStore(store);
  res.json({ ok: true, data: { deleted: true } });
});

// ========================
// NOTIFICATIONS & AUDIT
// ========================

app.get('/api/notifications', requireAuth, (req: AuthedRequest, res) => {
  const store = loadStore();
  const items = store.notifications.filter((n) => n.businessId === req.auth!.businessId).slice(0, 50);
  res.json({ ok: true, data: items });
});

app.post('/api/notifications/read-all', requireAuth, (req: AuthedRequest, res) => {
  const store = loadStore();
  store.notifications.forEach((n) => {
    if (n.businessId === req.auth!.businessId) n.read = true;
  });
  saveStore(store);
  res.json({ ok: true, data: { updated: true } });
});

app.get('/api/audit-logs', requireAuth, (req: AuthedRequest, res) => {
  const store = loadStore();
  const logs = store.auditLogs.filter((a) => a.businessId === req.auth!.businessId).slice(0, 100);
  res.json({ ok: true, data: logs });
});

// ========================
// ANALYTICS
// ========================

app.get('/api/analytics', requireAuth, (req: AuthedRequest, res) => {
  const store = loadStore();
  const range = String(req.query.range || 'month');
  const start = req.query.start ? String(req.query.start) : undefined;
  const end = req.query.end ? String(req.query.end) : undefined;
  const analytics = computeBusinessAnalytics(store, req.auth!.businessId, range, start, end);
  res.json({ ok: true, data: analytics });
});

// ========================
// CUSTOMERS (CRM)
// ========================

const customerSchema = z.object({
  name: z.string().trim().min(1).max(160),
  email: z.string().trim().max(180).optional().default(''),
  phone: z.string().trim().max(40).optional().default(''),
  address: z.string().trim().max(300).optional().default(''),
  category: z.enum(['retail', 'wholesale', 'vip', 'regular', 'lead']).optional().default('regular'),
  notes: z.string().trim().max(1000).optional().default(''),
  followUpDate: z.string().trim().max(20).optional().default(''),
});

app.get('/api/customers', requireAuth, (req: AuthedRequest, res) => {
  const store = loadStore();
  const list = store.customers
    .filter((c) => c.businessId === req.auth!.businessId)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  res.json({ ok: true, data: list });
});

app.get('/api/customers/:id', requireAuth, (req: AuthedRequest, res) => {
  const store = loadStore();
  const customer = store.customers.find((c) => c.id === req.params.id && c.businessId === req.auth!.businessId);
  if (!customer) return res.status(404).json({ ok: false, error: 'Customer not found.' });
  const invoices = store.invoices.filter((i) => i.businessId === req.auth!.businessId && i.customerId === customer.id);
  const payments = store.payments.filter((p) => p.businessId === req.auth!.businessId && p.customerId === customer.id);
  res.json({ ok: true, data: { customer, invoices, payments } });
});

app.post('/api/customers', requireAuth, (req: AuthedRequest, res) => {
  const parsed = customerSchema.safeParse(req.body);
  if (!parsed.success) return handleValidationError(res, parsed.error);
  const store = loadStore();
  const limit = checkSubscriptionLimit(store, req.auth!.businessId, 'customers');
  if (!limit.allowed) {
    res.status(403).json({ ok: false, error: limit.error });
    return;
  }
  const ts = nowIso();
  const customer = {
    id: generateId('cus'),
    businessId: req.auth!.businessId,
    ...parsed.data,
    totalPurchases: 0,
    totalPayments: 0,
    outstandingAmount: 0,
    invoiceCount: 0,
    createdBy: req.auth!.user.id,
    createdAt: ts,
    updatedAt: ts,
  };
  store.customers.unshift(customer);
  appendAudit(store, req.auth!.businessId, req.auth!.user.id, 'customer.create', 'customer', customer.id, `Added customer ${customer.name}`);
  saveStore(store);
  res.status(201).json({ ok: true, data: customer });
});

app.put('/api/customers/:id', requireAuth, (req: AuthedRequest, res) => {
  const parsed = customerSchema.partial().safeParse(req.body);
  if (!parsed.success) return handleValidationError(res, parsed.error);
  const store = loadStore();
  const customer = store.customers.find((c) => c.id === req.params.id && c.businessId === req.auth!.businessId);
  if (!customer) return res.status(404).json({ ok: false, error: 'Customer not found.' });
  Object.assign(customer, parsed.data, { updatedAt: nowIso() });
  appendAudit(store, req.auth!.businessId, req.auth!.user.id, 'customer.update', 'customer', customer.id, `Updated customer ${customer.name}`);
  saveStore(store);
  res.json({ ok: true, data: customer });
});

app.delete('/api/customers/:id', requireAuth, (req: AuthedRequest, res) => {
  const store = loadStore();
  const customer = store.customers.find((c) => c.id === req.params.id && c.businessId === req.auth!.businessId);
  if (!customer) return res.status(404).json({ ok: false, error: 'Customer not found.' });
  const hasInvoices = store.invoices.some((i) => i.businessId === req.auth!.businessId && i.customerId === customer.id);
  if (hasInvoices) {
    res.status(400).json({ ok: false, error: 'Cannot delete a customer with existing invoices. Keep records for accounting integrity.' });
    return;
  }
  store.customers = store.customers.filter((c) => c.id !== customer.id);
  appendAudit(store, req.auth!.businessId, req.auth!.user.id, 'customer.delete', 'customer', customer.id, `Deleted customer ${customer.name}`);
  saveStore(store);
  res.json({ ok: true, data: { deleted: true } });
});

// ========================
// INVENTORY & PRODUCTS
// ========================

const productSchema = z.object({
  name: z.string().trim().min(1).max(160),
  category: z.string().trim().min(1).max(100),
  sku: z.string().trim().max(80).optional().default(''),
  barcode: z.string().trim().max(80).optional().default(''),
  supplierName: z.string().trim().max(150).optional().default(''),
  supplierContact: z.string().trim().max(100).optional().default(''),
  purchasePrice: z.number().min(0),
  sellingPrice: z.number().min(0),
  stockQuantity: z.number().min(0),
  minStockLevel: z.number().min(0),
  unit: z.string().trim().max(30).optional().default('pcs'),
  imageUrl: z.string().max(1_000_000).optional().default(''),
  description: z.string().trim().max(800).optional().default(''),
});

app.get('/api/products', requireAuth, (req: AuthedRequest, res) => {
  const store = loadStore();
  const products = store.products
    .filter((p) => p.businessId === req.auth!.businessId)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  res.json({ ok: true, data: products });
});

app.get('/api/inventory/transactions', requireAuth, (req: AuthedRequest, res) => {
  const store = loadStore();
  const txs = store.inventoryTransactions
    .filter((t) => t.businessId === req.auth!.businessId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 200);
  res.json({ ok: true, data: txs });
});

app.post('/api/products', requireAuth, (req: AuthedRequest, res) => {
  const parsed = productSchema.safeParse(req.body);
  if (!parsed.success) return handleValidationError(res, parsed.error);
  const store = loadStore();
  const limit = checkSubscriptionLimit(store, req.auth!.businessId, 'products');
  if (!limit.allowed) {
    res.status(403).json({ ok: false, error: limit.error });
    return;
  }
  const ts = nowIso();
  const product = {
    id: generateId('prd'),
    businessId: req.auth!.businessId,
    ...parsed.data,
    sku: parsed.data.sku || `SKU-${Math.floor(10000 + Math.random() * 89999)}`,
    createdBy: req.auth!.user.id,
    createdAt: ts,
    updatedAt: ts,
  };
  store.products.unshift(product);
  if (product.stockQuantity > 0) {
    store.inventoryTransactions.unshift({
      id: generateId('itx'),
      businessId: req.auth!.businessId,
      productId: product.id,
      productName: product.name,
      type: 'stock_in',
      quantity: product.stockQuantity,
      previousStock: 0,
      newStock: product.stockQuantity,
      referenceId: product.id,
      referenceLabel: 'Opening Stock',
      notes: 'Initial stock on product creation',
      createdBy: req.auth!.user.id,
      createdAt: ts,
    });
  }
  appendAudit(store, req.auth!.businessId, req.auth!.user.id, 'product.create', 'product', product.id, `Added product ${product.name}`);
  saveStore(store);
  res.status(201).json({ ok: true, data: product });
});

app.put('/api/products/:id', requireAuth, (req: AuthedRequest, res) => {
  const parsed = productSchema.partial().safeParse(req.body);
  if (!parsed.success) return handleValidationError(res, parsed.error);
  const store = loadStore();
  const product = store.products.find((p) => p.id === req.params.id && p.businessId === req.auth!.businessId);
  if (!product) return res.status(404).json({ ok: false, error: 'Product not found.' });
  const prevStock = product.stockQuantity;
  Object.assign(product, parsed.data, { updatedAt: nowIso() });
  if (typeof parsed.data.stockQuantity === 'number' && parsed.data.stockQuantity !== prevStock) {
    store.inventoryTransactions.unshift({
      id: generateId('itx'),
      businessId: req.auth!.businessId,
      productId: product.id,
      productName: product.name,
      type: 'adjustment',
      quantity: parsed.data.stockQuantity - prevStock,
      previousStock: prevStock,
      newStock: parsed.data.stockQuantity,
      referenceId: product.id,
      referenceLabel: 'Manual Edit',
      notes: 'Stock updated from product form',
      createdBy: req.auth!.user.id,
      createdAt: nowIso(),
    });
  }
  appendAudit(store, req.auth!.businessId, req.auth!.user.id, 'product.update', 'product', product.id, `Updated product ${product.name}`);
  saveStore(store);
  res.json({ ok: true, data: product });
});

app.post('/api/products/:id/stock', requireAuth, (req: AuthedRequest, res) => {
  const idemKey = readIdempotencyKey(req);
  const cached = getIdempotentResponse(req.auth!.businessId, `stock:${req.params.id}`, idemKey);
  if (cached) {
    res.status(cached.status).json(cached.body);
    return;
  }
  const parsed = z
    .object({
      type: z.enum(['stock_in', 'stock_out', 'return', 'adjustment']),
      quantity: z.number().finite().refine((n) => n !== 0, 'Quantity must be non-zero.'),
      notes: z.string().trim().max(300).optional().default(''),
    })
    .safeParse(req.body);
  if (!parsed.success) return handleValidationError(res, parsed.error);
  if (parsed.data.type !== 'adjustment' && parsed.data.quantity <= 0) {
    res.status(400).json({ ok: false, error: 'Quantity must be greater than zero.' });
    return;
  }
  const store = loadStore();
  const business = store.businesses.find((b) => b.id === req.auth!.businessId)!;
  const product = store.products.find((p) => p.id === req.params.id && p.businessId === req.auth!.businessId);
  if (!product) return res.status(404).json({ ok: false, error: 'Product not found.' });

  const prev = product.stockQuantity;
  const delta = parsed.data.type === 'stock_out' ? -parsed.data.quantity : parsed.data.quantity;
  const next = roundMoney(prev + delta);
  if (next < 0 && !business.taxSettings.allowNegativeStock) {
    res.status(400).json({ ok: false, error: `Insufficient stock for ${product.name}. Available: ${prev}.` });
    return;
  }
  product.stockQuantity = next;
  product.updatedAt = nowIso();
  store.inventoryTransactions.unshift({
    id: generateId('itx'),
    businessId: req.auth!.businessId,
    productId: product.id,
    productName: product.name,
    type: parsed.data.type,
    quantity: delta,
    previousStock: prev,
    newStock: next,
    referenceId: product.id,
    referenceLabel:
      parsed.data.type === 'stock_in'
        ? 'Stock In'
        : parsed.data.type === 'stock_out'
          ? 'Stock Out'
          : parsed.data.type === 'return'
            ? 'Customer Return'
            : 'Adjustment',
    notes: parsed.data.notes,
    createdBy: req.auth!.user.id,
    createdAt: nowIso(),
  });
  if (next <= product.minStockLevel) {
    appendNotification(
      store,
      req.auth!.businessId,
      'low_stock',
      'Low stock alert',
      `${product.name} has ${next} ${product.unit} left (minimum: ${product.minStockLevel}).`,
      '/inventory'
    );
  }
  saveStore(store);
  const body = { ok: true, data: product };
  setIdempotentResponse(req.auth!.businessId, `stock:${req.params.id}`, idemKey, 200, body);
  res.json(body);
});

app.delete('/api/products/:id', requireAuth, (req: AuthedRequest, res) => {
  const store = loadStore();
  const product = store.products.find((p) => p.id === req.params.id && p.businessId === req.auth!.businessId);
  if (!product) return res.status(404).json({ ok: false, error: 'Product not found.' });
  store.products = store.products.filter((p) => p.id !== product.id);
  appendAudit(store, req.auth!.businessId, req.auth!.user.id, 'product.delete', 'product', product.id, `Deleted product ${product.name}`);
  saveStore(store);
  res.json({ ok: true, data: { deleted: true } });
});

// ========================
// BILLING & INVOICES
// ========================

const invoiceItemInputSchema = z.object({
  productId: z.string().nullable().optional().default(null),
  name: z.string().trim().min(1).max(160),
  description: z.string().trim().max(300).optional().default(''),
  quantity: z.number().positive(),
  unitPrice: z.number().min(0),
  discountPercent: z.number().min(0).max(100).optional().default(0),
  taxRate: z.number().min(0).max(50).optional().default(0),
});

const invoiceInputSchema = z.object({
  customerId: z.string().min(1),
  invoiceDate: dateStringSchema,
  dueDate: dateStringSchema,
  items: z.array(invoiceItemInputSchema).min(1).max(200),
  notes: z.string().trim().max(1000).optional().default(''),
  terms: z.string().trim().max(1000).optional().default(''),
  finalize: z.boolean().optional().default(false),
});

function calculateInvoiceLines(items: z.infer<typeof invoiceItemInputSchema>[]) {
  const computed: InvoiceItem[] = [];
  let subtotal = 0;
  let discountTotal = 0;
  let taxTotal = 0;

  for (const raw of items) {
    const gross = roundMoney(raw.quantity * raw.unitPrice);
    const discountAmt = roundMoney(gross * (raw.discountPercent / 100));
    const lineSubtotal = roundMoney(gross - discountAmt);
    const lineTax = roundMoney(lineSubtotal * (raw.taxRate / 100));
    const lineTotal = roundMoney(lineSubtotal + lineTax);
    subtotal = roundMoney(subtotal + lineSubtotal);
    discountTotal = roundMoney(discountTotal + discountAmt);
    taxTotal = roundMoney(taxTotal + lineTax);
    computed.push({
      id: generateId('itm'),
      productId: raw.productId || null,
      name: raw.name,
      description: raw.description || '',
      quantity: raw.quantity,
      unitPrice: raw.unitPrice,
      discountPercent: raw.discountPercent,
      taxRate: raw.taxRate,
      lineSubtotal,
      lineTax,
      lineTotal,
    });
  }

  const cgst = roundMoney(taxTotal / 2);
  const sgst = roundMoney(taxTotal - cgst);

  return {
    items: computed,
    subtotal,
    discountTotal,
    taxTotal,
    cgst,
    sgst,
    total: roundMoney(subtotal + taxTotal),
  };
}

function nextInvoiceNumber(store: ReturnType<typeof loadStore>, businessId: string, prefix: string): string {
  const year = new Date().getFullYear();
  const count = store.invoices.filter((i) => i.businessId === businessId).length + 1;
  let candidate = `${prefix}-${year}-${String(count).padStart(4, '0')}`;
  let bump = count;
  while (store.invoices.some((i) => i.businessId === businessId && i.invoiceNumber === candidate)) {
    bump++;
    candidate = `${prefix}-${year}-${String(bump).padStart(4, '0')}`;
  }
  return candidate;
}

function applyStockDeductionDiff(
  store: ReturnType<typeof loadStore>,
  businessId: string,
  actorId: string,
  invoice: Invoice,
  allowNegativeStock: boolean
): { ok: true } | { ok: false; error: string } {
  const prevMap = new Map<string, number>();
  for (const entry of invoice.deductedItems || []) {
    prevMap.set(entry.productId, (prevMap.get(entry.productId) || 0) + entry.quantity);
  }
  const nextMap = new Map<string, number>();
  for (const item of invoice.items) {
    if (item.productId) {
      nextMap.set(item.productId, (nextMap.get(item.productId) || 0) + item.quantity);
    }
  }

  const allProductIds = new Set([...prevMap.keys(), ...nextMap.keys()]);
  // Validate stock availability before mutating (atomic check)
  for (const pid of allProductIds) {
    const deltaOut = (nextMap.get(pid) || 0) - (prevMap.get(pid) || 0);
    if (deltaOut > 0) {
      const product = store.products.find((p) => p.id === pid && p.businessId === businessId);
      if (!product) continue;
      if (product.stockQuantity - deltaOut < 0 && !allowNegativeStock) {
        return {
          ok: false,
          error: `Insufficient stock for "${product.name}". Available: ${product.stockQuantity}, additional needed: ${deltaOut}.`,
        };
      }
    }
  }

  // Commit stock diffs
  const committed: Array<{ productId: string; quantity: number }> = [];
  for (const pid of allProductIds) {
    const newQty = nextMap.get(pid) || 0;
    const oldQty = prevMap.get(pid) || 0;
    const deltaOut = newQty - oldQty;
    if (newQty > 0) committed.push({ productId: pid, quantity: newQty });
    if (deltaOut === 0) continue;
    const product = store.products.find((p) => p.id === pid && p.businessId === businessId);
    if (!product) continue;
    const prevStock = product.stockQuantity;
    const nextStock = roundMoney(prevStock - deltaOut);
    product.stockQuantity = nextStock;
    product.updatedAt = nowIso();
    store.inventoryTransactions.unshift({
      id: generateId('itx'),
      businessId,
      productId: product.id,
      productName: product.name,
      type: deltaOut > 0 ? 'sale' : 'return',
      quantity: -deltaOut,
      previousStock: prevStock,
      newStock: nextStock,
      referenceId: invoice.id,
      referenceLabel: invoice.invoiceNumber,
      notes: deltaOut > 0 ? `Deducted via invoice ${invoice.invoiceNumber}` : `Adjusted/restored from edited invoice ${invoice.invoiceNumber}`,
      createdBy: actorId,
      createdAt: nowIso(),
    });
    if (nextStock <= product.minStockLevel) {
      appendNotification(
        store,
        businessId,
        'low_stock',
        'Low stock alert',
        `${product.name} dropped to ${nextStock} ${product.unit} after invoice ${invoice.invoiceNumber}.`,
        '/inventory'
      );
    }
  }
  invoice.inventoryDeducted = true;
  invoice.deductedItems = committed;
  return { ok: true };
}

function deriveInvoiceStatus(inv: Invoice): Invoice['status'] {
  if (inv.status === 'cancelled') return 'cancelled';
  if (inv.status === 'draft') return 'draft';
  if (inv.balanceDue <= 0.009) return 'paid';
  if (inv.amountPaid > 0) return 'partial';
  const today = format(new Date(), 'yyyy-MM-dd');
  if (inv.dueDate && inv.dueDate < today) return 'overdue';
  return 'sent';
}

function restoreDeductedStockForCancel(
  store: ReturnType<typeof loadStore>,
  businessId: string,
  actorId: string,
  invoice: Invoice,
  reason: string
): void {
  for (const entry of invoice.deductedItems || []) {
    if (!entry.productId || entry.quantity <= 0) continue;
    const product = store.products.find((p) => p.id === entry.productId && p.businessId === businessId);
    if (!product) continue;
    const prevStock = product.stockQuantity;
    const nextStock = roundMoney(prevStock + entry.quantity);
    product.stockQuantity = nextStock;
    product.updatedAt = nowIso();
    store.inventoryTransactions.unshift({
      id: generateId('itx'),
      businessId,
      productId: product.id,
      productName: product.name,
      type: 'return',
      quantity: entry.quantity,
      previousStock: prevStock,
      newStock: nextStock,
      referenceId: invoice.id,
      referenceLabel: invoice.invoiceNumber,
      notes: `Restored stock from cancelled invoice ${invoice.invoiceNumber}${reason ? ` (${reason})` : ''}`,
      createdBy: actorId,
      createdAt: nowIso(),
    });
  }
  invoice.inventoryDeducted = false;
  invoice.deductedItems = [];
}

app.get('/api/invoices', requireAuth, (req: AuthedRequest, res) => {
  const store = loadStore();
  const list = store.invoices
    .filter((i) => i.businessId === req.auth!.businessId)
    .map((i) => ({ ...i, status: deriveInvoiceStatus(i) }))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  res.json({ ok: true, data: list });
});

app.get('/api/invoices/:id', requireAuth, (req: AuthedRequest, res) => {
  const store = loadStore();
  const invoice = store.invoices.find((i) => i.id === req.params.id && i.businessId === req.auth!.businessId);
  if (!invoice) return res.status(404).json({ ok: false, error: 'Invoice not found.' });
  const payments = store.payments.filter((p) => p.businessId === req.auth!.businessId && p.invoiceId === invoice.id);
  res.json({ ok: true, data: { invoice: { ...invoice, status: deriveInvoiceStatus(invoice) }, payments } });
});

app.post('/api/invoices', requireAuth, (req: AuthedRequest, res) => {
  const idemKey = readIdempotencyKey(req);
  const cached = getIdempotentResponse(req.auth!.businessId, 'invoices:create', idemKey);
  if (cached) {
    res.status(cached.status).json(cached.body);
    return;
  }
  const parsed = invoiceInputSchema.safeParse(req.body);
  if (!parsed.success) return handleValidationError(res, parsed.error);
  const store = loadStore();
  const limit = checkSubscriptionLimit(store, req.auth!.businessId, 'invoices');
  if (!limit.allowed) {
    res.status(403).json({ ok: false, error: limit.error });
    return;
  }
  const business = store.businesses.find((b) => b.id === req.auth!.businessId)!;
  const customer = store.customers.find((c) => c.id === parsed.data.customerId && c.businessId === req.auth!.businessId);
  if (!customer) return res.status(404).json({ ok: false, error: 'Selected customer not found.' });

  const totals = calculateInvoiceLines(parsed.data.items);
  const ts = nowIso();
  const invoice: Invoice = {
    id: generateId('inv'),
    businessId: req.auth!.businessId,
    invoiceNumber: nextInvoiceNumber(store, req.auth!.businessId, business.taxSettings.invoicePrefix || 'INV'),
    invoiceDate: parsed.data.invoiceDate,
    dueDate: parsed.data.dueDate,
    customerId: customer.id,
    customerName: customer.name,
    customerEmail: customer.email,
    customerPhone: customer.phone,
    customerAddress: customer.address,
    ...totals,
    amountPaid: 0,
    balanceDue: totals.total,
    status: parsed.data.finalize ? 'sent' : 'draft',
    inventoryDeducted: false,
    deductedItems: [],
    notes: parsed.data.notes,
    terms: parsed.data.terms,
    createdBy: req.auth!.user.id,
    createdAt: ts,
    updatedAt: ts,
  };

  if (parsed.data.finalize) {
    const stockRes = applyStockDeductionDiff(
      store,
      req.auth!.businessId,
      req.auth!.user.id,
      invoice,
      business.taxSettings.allowNegativeStock
    );
    if (!stockRes.ok) {
      res.status(400).json({ ok: false, error: stockRes.error });
      return;
    }
    invoice.status = deriveInvoiceStatus(invoice);
  }

  store.invoices.unshift(invoice);
  recomputeCustomerStats(store, req.auth!.businessId, customer.id);
  appendAudit(
    store,
    req.auth!.businessId,
    req.auth!.user.id,
    parsed.data.finalize ? 'invoice.finalize' : 'invoice.draft',
    'invoice',
    invoice.id,
    `${parsed.data.finalize ? 'Created & finalized' : 'Saved draft'} invoice ${invoice.invoiceNumber}`
  );
  if (parsed.data.finalize) {
    appendNotification(
      store,
      req.auth!.businessId,
      'invoice',
      'Invoice finalized',
      `Invoice ${invoice.invoiceNumber} created for ${customer.name}.`,
      '/billing'
    );
  }
  saveStore(store);
  const body = { ok: true, data: invoice };
  setIdempotentResponse(req.auth!.businessId, 'invoices:create', idemKey, 201, body);
  res.status(201).json(body);
});

app.put('/api/invoices/:id', requireAuth, (req: AuthedRequest, res) => {
  const parsed = invoiceInputSchema.safeParse(req.body);
  if (!parsed.success) return handleValidationError(res, parsed.error);
  const store = loadStore();
  const business = store.businesses.find((b) => b.id === req.auth!.businessId)!;
  const invoice = store.invoices.find((i) => i.id === req.params.id && i.businessId === req.auth!.businessId);
  if (!invoice) return res.status(404).json({ ok: false, error: 'Invoice not found.' });
  if (invoice.status === 'cancelled') {
    res.status(400).json({ ok: false, error: 'Cancelled invoices cannot be edited.' });
    return;
  }
  const customer = store.customers.find((c) => c.id === parsed.data.customerId && c.businessId === req.auth!.businessId);
  if (!customer) return res.status(404).json({ ok: false, error: 'Selected customer not found.' });

  const oldCustomerId = invoice.customerId;
  const totals = calculateInvoiceLines(parsed.data.items);
  if (totals.total + 0.001 < invoice.amountPaid) {
    res.status(400).json({ ok: false, error: 'Invoice total cannot be less than the amount already paid.' });
    return;
  }

  // Validate stock diff on a staged copy BEFORE mutating the live in-memory invoice
  if (parsed.data.finalize || invoice.inventoryDeducted) {
    const staged: Invoice = {
      ...invoice,
      items: totals.items,
      deductedItems: [...(invoice.deductedItems || [])],
    };
    const stockRes = applyStockDeductionDiff(
      store,
      req.auth!.businessId,
      req.auth!.user.id,
      staged,
      business.taxSettings.allowNegativeStock
    );
    if (!stockRes.ok) {
      res.status(400).json({ ok: false, error: stockRes.error });
      return;
    }
    invoice.inventoryDeducted = staged.inventoryDeducted;
    invoice.deductedItems = staged.deductedItems;
    invoice.status = 'sent';
  }

  invoice.customerId = customer.id;
  invoice.customerName = customer.name;
  invoice.customerEmail = customer.email;
  invoice.customerPhone = customer.phone;
  invoice.customerAddress = customer.address;
  invoice.invoiceDate = parsed.data.invoiceDate;
  invoice.dueDate = parsed.data.dueDate;
  invoice.items = totals.items;
  invoice.subtotal = totals.subtotal;
  invoice.discountTotal = totals.discountTotal;
  invoice.taxTotal = totals.taxTotal;
  invoice.cgst = totals.cgst;
  invoice.sgst = totals.sgst;
  invoice.total = totals.total;
  invoice.balanceDue = roundMoney(Math.max(0, totals.total - invoice.amountPaid));
  invoice.notes = parsed.data.notes;
  invoice.terms = parsed.data.terms;
  invoice.updatedAt = nowIso();
  if (parsed.data.finalize || invoice.inventoryDeducted) {
    invoice.status = deriveInvoiceStatus(invoice);
  }

  recomputeCustomerStats(store, req.auth!.businessId, oldCustomerId);
  recomputeCustomerStats(store, req.auth!.businessId, customer.id);
  appendAudit(store, req.auth!.businessId, req.auth!.user.id, 'invoice.update', 'invoice', invoice.id, `Updated invoice ${invoice.invoiceNumber}`);
  saveStore(store);
  res.json({ ok: true, data: invoice });
});

app.post('/api/invoices/:id/cancel', requireAuth, (req: AuthedRequest, res) => {
  const parsed = z.object({ reason: z.string().trim().max(300).optional().default('') }).safeParse(req.body || {});
  if (!parsed.success) return handleValidationError(res, parsed.error);
  const store = loadStore();
  const invoice = store.invoices.find((i) => i.id === req.params.id && i.businessId === req.auth!.businessId);
  if (!invoice) return res.status(404).json({ ok: false, error: 'Invoice not found.' });
  if (invoice.status === 'cancelled') {
    res.status(400).json({ ok: false, error: 'Invoice is already cancelled.' });
    return;
  }
  if (invoice.amountPaid > 0.009) {
    res.status(400).json({
      ok: false,
      error: 'Invoices with recorded payments cannot be cancelled automatically. Reconcile payments first to preserve accounting integrity.',
    });
    return;
  }

  if (invoice.inventoryDeducted && (invoice.deductedItems || []).length > 0) {
    restoreDeductedStockForCancel(store, req.auth!.businessId, req.auth!.user.id, invoice, parsed.data.reason);
  }
  invoice.status = 'cancelled';
  invoice.balanceDue = 0;
  invoice.cancelledAt = nowIso();
  invoice.cancelReason = parsed.data.reason;
  invoice.updatedAt = nowIso();

  recomputeCustomerStats(store, req.auth!.businessId, invoice.customerId);
  appendAudit(
    store,
    req.auth!.businessId,
    req.auth!.user.id,
    'invoice.cancel',
    'invoice',
    invoice.id,
    `Cancelled invoice ${invoice.invoiceNumber}${parsed.data.reason ? `: ${parsed.data.reason}` : ''}`
  );
  appendNotification(
    store,
    req.auth!.businessId,
    'invoice',
    'Invoice cancelled',
    `Invoice ${invoice.invoiceNumber} was cancelled and any deducted stock was restored.`,
    '/billing'
  );
  saveStore(store);
  res.json({ ok: true, data: invoice });
});

app.delete('/api/invoices/:id', requireAuth, (req: AuthedRequest, res) => {
  const store = loadStore();
  const invoice = store.invoices.find((i) => i.id === req.params.id && i.businessId === req.auth!.businessId);
  if (!invoice) return res.status(404).json({ ok: false, error: 'Invoice not found.' });
  if (invoice.status !== 'draft') {
    res.status(400).json({ ok: false, error: 'Only draft invoices can be deleted. Cancel finalized unpaid invoices instead.' });
    return;
  }
  store.invoices = store.invoices.filter((i) => i.id !== invoice.id);
  appendAudit(store, req.auth!.businessId, req.auth!.user.id, 'invoice.delete', 'invoice', invoice.id, `Deleted draft invoice ${invoice.invoiceNumber}`);
  saveStore(store);
  res.json({ ok: true, data: { deleted: true } });
});

app.post('/api/invoices/:id/payments', requireAuth, (req: AuthedRequest, res) => {
  const idemKey = readIdempotencyKey(req);
  const cached = getIdempotentResponse(req.auth!.businessId, `payment:${req.params.id}`, idemKey);
  if (cached) {
    res.status(cached.status).json(cached.body);
    return;
  }
  const parsed = z
    .object({
      amount: z.number().finite().positive(),
      method: z.enum(['cash', 'upi', 'card', 'bank_transfer', 'cheque', 'other']),
      reference: z.string().trim().max(120).optional().default(''),
      notes: z.string().trim().max(500).optional().default(''),
      paymentDate: dateStringSchema,
    })
    .safeParse(req.body);
  if (!parsed.success) return handleValidationError(res, parsed.error);
  const store = loadStore();
  const business = store.businesses.find((b) => b.id === req.auth!.businessId)!;
  const invoice = store.invoices.find((i) => i.id === req.params.id && i.businessId === req.auth!.businessId);
  if (!invoice) return res.status(404).json({ ok: false, error: 'Invoice not found.' });
  if (invoice.status === 'cancelled') {
    res.status(400).json({ ok: false, error: 'Cannot record payment against a cancelled invoice.' });
    return;
  }

  const roundedAmount = roundMoney(parsed.data.amount);
  // Validate payment amount BEFORE finalizing a draft or deducting stock
  if (roundedAmount > invoice.balanceDue + 0.01) {
    res.status(400).json({ ok: false, error: `Payment exceeds balance due (${invoice.balanceDue}).` });
    return;
  }

  if (invoice.status === 'draft') {
    const stockRes = applyStockDeductionDiff(
      store,
      req.auth!.businessId,
      req.auth!.user.id,
      invoice,
      business.taxSettings.allowNegativeStock
    );
    if (!stockRes.ok) {
      res.status(400).json({ ok: false, error: stockRes.error });
      return;
    }
    invoice.status = 'sent';
  }

  const payment = {
    id: generateId('pay'),
    businessId: req.auth!.businessId,
    invoiceId: invoice.id,
    invoiceNumber: invoice.invoiceNumber,
    customerId: invoice.customerId,
    customerName: invoice.customerName,
    amount: roundedAmount,
    method: parsed.data.method,
    reference: parsed.data.reference,
    notes: parsed.data.notes,
    paymentDate: parsed.data.paymentDate,
    createdBy: req.auth!.user.id,
    createdAt: nowIso(),
  };

  store.payments.unshift(payment);
  invoice.amountPaid = roundMoney(invoice.amountPaid + payment.amount);
  invoice.balanceDue = roundMoney(Math.max(0, invoice.total - invoice.amountPaid));
  invoice.status = deriveInvoiceStatus(invoice);
  invoice.updatedAt = nowIso();
  recomputeCustomerStats(store, req.auth!.businessId, invoice.customerId);
  appendAudit(
    store,
    req.auth!.businessId,
    req.auth!.user.id,
    'payment.record',
    'payment',
    payment.id,
    `Recorded payment of ${payment.amount} for ${invoice.invoiceNumber}`
  );
  appendNotification(
    store,
    req.auth!.businessId,
    'payment',
    'Payment recorded',
    `Received payment for ${invoice.invoiceNumber} (${invoice.customerName}).`,
    '/billing'
  );
  saveStore(store);
  const body = { ok: true, data: { payment, invoice } };
  setIdempotentResponse(req.auth!.businessId, `payment:${req.params.id}`, idemKey, 201, body);
  res.status(201).json(body);
});

app.get('/api/payments', requireAuth, (req: AuthedRequest, res) => {
  const store = loadStore();
  const payments = store.payments
    .filter((p) => p.businessId === req.auth!.businessId)
    .sort((a, b) => b.paymentDate.localeCompare(a.paymentDate));
  res.json({ ok: true, data: payments });
});

// ========================
// EXPENSES & INCOME
// ========================

const expenseSchema = z.object({
  recordType: z.enum(['expense', 'income']).optional().default('expense'),
  title: z.string().trim().min(1).max(160),
  category: z.string().trim().min(1).max(100),
  amount: z.number().finite().positive(),
  transactionDate: dateStringSchema,
  paymentMethod: z.enum(['cash', 'upi', 'card', 'bank_transfer', 'cheque', 'other']),
  notes: z.string().trim().max(600).optional().default(''),
  receiptName: z.string().trim().max(180).optional().default(''),
});

app.get('/api/expenses', requireAuth, (req: AuthedRequest, res) => {
  const store = loadStore();
  const list = store.expenses
    .filter((e) => e.businessId === req.auth!.businessId)
    .sort((a, b) => b.transactionDate.localeCompare(a.transactionDate));
  res.json({ ok: true, data: list });
});

app.post('/api/expenses', requireAuth, (req: AuthedRequest, res) => {
  const idemKey = readIdempotencyKey(req);
  const cached = getIdempotentResponse(req.auth!.businessId, 'expenses:create', idemKey);
  if (cached) {
    res.status(cached.status).json(cached.body);
    return;
  }
  const parsed = expenseSchema.safeParse(req.body);
  if (!parsed.success) return handleValidationError(res, parsed.error);
  const store = loadStore();
  const ts = nowIso();
  const record = {
    id: generateId('exp'),
    businessId: req.auth!.businessId,
    ...parsed.data,
    amount: roundMoney(parsed.data.amount),
    createdBy: req.auth!.user.id,
    createdAt: ts,
    updatedAt: ts,
  };
  store.expenses.unshift(record);
  appendAudit(store, req.auth!.businessId, req.auth!.user.id, 'expense.create', 'expense', record.id, `Added ${record.recordType}: ${record.title}`);
  saveStore(store);
  const body = { ok: true, data: record };
  setIdempotentResponse(req.auth!.businessId, 'expenses:create', idemKey, 201, body);
  res.status(201).json(body);
});

app.put('/api/expenses/:id', requireAuth, (req: AuthedRequest, res) => {
  const parsed = expenseSchema.partial().safeParse(req.body);
  if (!parsed.success) return handleValidationError(res, parsed.error);
  const store = loadStore();
  const record = store.expenses.find((e) => e.id === req.params.id && e.businessId === req.auth!.businessId);
  if (!record) return res.status(404).json({ ok: false, error: 'Record not found.' });
  const patch = { ...parsed.data };
  if (typeof patch.amount === 'number') patch.amount = roundMoney(patch.amount);
  Object.assign(record, patch, { updatedAt: nowIso() });
  saveStore(store);
  res.json({ ok: true, data: record });
});

app.delete('/api/expenses/:id', requireAuth, (req: AuthedRequest, res) => {
  const store = loadStore();
  const exists = store.expenses.some((e) => e.id === req.params.id && e.businessId === req.auth!.businessId);
  if (!exists) return res.status(404).json({ ok: false, error: 'Record not found.' });
  store.expenses = store.expenses.filter((e) => e.id !== req.params.id);
  saveStore(store);
  res.json({ ok: true, data: { deleted: true } });
});

// ========================
// FEEDBACK & AI ANALYZER
// ========================

const feedbackSchema = z.object({
  customerName: z.string().trim().max(120).optional().default('Anonymous'),
  productOrService: z.string().trim().max(150).optional().default('General'),
  rating: z.number().int().min(1).max(5).nullable().optional().default(null),
  comment: z.string().trim().min(3).max(2000),
  submittedAt: z.string().max(20).optional(),
  source: z.enum(['manual', 'csv']).optional().default('manual'),
});

app.get('/api/feedback', requireAuth, (req: AuthedRequest, res) => {
  const store = loadStore();
  const items = store.feedback
    .filter((f) => f.businessId === req.auth!.businessId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const analyses = store.feedbackAnalysis
    .filter((a) => a.businessId === req.auth!.businessId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  res.json({ ok: true, data: { items, analyses } });
});

app.post('/api/feedback', requireAuth, (req: AuthedRequest, res) => {
  const parsed = feedbackSchema.safeParse(req.body);
  if (!parsed.success) return handleValidationError(res, parsed.error);
  const store = loadStore();
  const item = {
    id: generateId('fbk'),
    businessId: req.auth!.businessId,
    customerName: parsed.data.customerName || 'Anonymous',
    productOrService: parsed.data.productOrService || 'General',
    rating: parsed.data.rating,
    source: parsed.data.source,
    comment: parsed.data.comment,
    sentiment: null,
    submittedAt: parsed.data.submittedAt || format(new Date(), 'yyyy-MM-dd'),
    createdBy: req.auth!.user.id,
    createdAt: nowIso(),
  };
  store.feedback.unshift(item);
  saveStore(store);
  res.status(201).json({ ok: true, data: item });
});

app.post('/api/feedback/bulk', requireAuth, (req: AuthedRequest, res) => {
  const parsed = z.object({ items: z.array(feedbackSchema).min(1).max(200) }).safeParse(req.body);
  if (!parsed.success) return handleValidationError(res, parsed.error);
  const store = loadStore();
  const created = parsed.data.items.map((raw) => {
    const item = {
      id: generateId('fbk'),
      businessId: req.auth!.businessId,
      customerName: raw.customerName || 'Anonymous',
      productOrService: raw.productOrService || 'General',
      rating: raw.rating,
      source: 'csv' as const,
      comment: raw.comment,
      sentiment: null,
      submittedAt: raw.submittedAt || format(new Date(), 'yyyy-MM-dd'),
      createdBy: req.auth!.user.id,
      createdAt: nowIso(),
    };
    store.feedback.unshift(item);
    return item;
  });
  saveStore(store);
  res.status(201).json({ ok: true, data: created });
});

app.delete('/api/feedback/:id', requireAuth, (req: AuthedRequest, res) => {
  const store = loadStore();
  store.feedback = store.feedback.filter((f) => !(f.id === req.params.id && f.businessId === req.auth!.businessId));
  saveStore(store);
  res.json({ ok: true, data: { deleted: true } });
});

app.post('/api/feedback/analyze', requireAuth, aiLimiter, async (req: AuthedRequest, res) => {
  const parsed = z.object({ language: z.enum(['en', 'te', 'hi']).optional().default('en') }).safeParse(req.body);
  if (!parsed.success) return handleValidationError(res, parsed.error);
  const store = loadStore();
  const business = store.businesses.find((b) => b.id === req.auth!.businessId)!;
  const items = store.feedback.filter((f) => f.businessId === req.auth!.businessId).slice(0, 100);
  if (items.length === 0) {
    res.status(400).json({ ok: false, error: 'Add at least one customer feedback entry before running AI analysis.' });
    return;
  }

  try {
    const result = await analyzeFeedbackWithGemini({
      items: items.map((i) => ({
        id: i.id,
        comment: i.comment,
        productOrService: i.productOrService,
        rating: i.rating,
      })),
      language: parsed.data.language,
      businessName: business.businessName,
    });

    const sentIds = new Set(items.map((i) => i.id));
    const sentimentDistribution = { Positive: 0, Negative: 0, Neutral: 0, Mixed: 0 };
    for (const s of result.itemSentiments) {
      if (!sentIds.has(s.feedbackId)) continue;
      if (s.sentiment in sentimentDistribution) {
        sentimentDistribution[s.sentiment]++;
      }
      const match = store.feedback.find((f) => f.id === s.feedbackId && f.businessId === req.auth!.businessId);
      if (match) match.sentiment = s.sentiment;
    }

    const analysis = {
      id: generateId('fba'),
      businessId: req.auth!.businessId,
      language: parsed.data.language,
      feedbackCount: items.length,
      overallSentiment: result.overallSentiment,
      sentimentDistribution,
      keyPositivePoints: result.keyPositivePoints,
      keyNegativePoints: result.keyNegativePoints,
      commonComplaints: result.commonComplaints,
      frequentlyMentionedTopics: result.frequentlyMentionedTopics,
      improvementIdeas: result.improvementIdeas,
      summary: result.summary,
      itemSentiments: result.itemSentiments,
      createdAt: nowIso(),
    };
    store.feedbackAnalysis.unshift(analysis);
    appendAudit(store, req.auth!.businessId, req.auth!.user.id, 'ai.feedback_analysis', 'feedbackAnalysis', analysis.id, `Analyzed ${items.length} customer reviews`);
    saveStore(store);
    res.json({ ok: true, data: analysis });
  } catch (err) {
    res.status(502).json({ ok: false, error: err instanceof Error ? err.message : 'Failed to analyze feedback.' });
  }
});

// ========================
// AI BUSINESS PLAN GENERATOR
// ========================

const businessPlanInputSchema = z.object({
  businessName: z.string().trim().min(2).max(160),
  category: z.string().trim().min(2).max(100),
  idea: z.string().trim().min(10).max(2000),
  location: z.string().trim().min(2).max(180),
  targetAudience: z.string().trim().min(2).max(500),
  startupBudget: z.number().min(0),
  goals: z.string().trim().min(4).max(1000),
  productsOrServices: z.string().trim().min(2).max(1000),
  language: z.enum(['en', 'te', 'hi']).optional().default('en'),
});

app.get('/api/business-plans', requireAuth, (req: AuthedRequest, res) => {
  const store = loadStore();
  const plans = store.businessPlans
    .filter((p) => p.businessId === req.auth!.businessId)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  res.json({ ok: true, data: plans });
});

app.post('/api/business-plans/generate', requireAuth, aiLimiter, async (req: AuthedRequest, res) => {
  const parsed = businessPlanInputSchema.safeParse(req.body);
  if (!parsed.success) return handleValidationError(res, parsed.error);
  const store = loadStore();
  const business = store.businesses.find((b) => b.id === req.auth!.businessId)!;

  try {
    const generated = await generateBusinessPlanWithGemini({
      ...parsed.data,
      currency: business.currency,
    });
    const ts = nowIso();
    const plan = {
      id: generateId('bpl'),
      businessId: req.auth!.businessId,
      ...parsed.data,
      sections: generated.sections,
      assumptionsNote: generated.assumptionsNote,
      createdBy: req.auth!.user.id,
      createdAt: ts,
      updatedAt: ts,
    };
    store.businessPlans.unshift(plan);
    appendAudit(store, req.auth!.businessId, req.auth!.user.id, 'ai.business_plan', 'businessPlan', plan.id, `Generated business plan for ${plan.businessName}`);
    saveStore(store);
    res.status(201).json({ ok: true, data: plan });
  } catch (err) {
    res.status(502).json({ ok: false, error: err instanceof Error ? err.message : 'Failed to generate business plan.' });
  }
});

app.put('/api/business-plans/:id', requireAuth, (req: AuthedRequest, res) => {
  const parsed = z
    .object({
      sections: z.array(
        z.object({
          key: z.string(),
          title: z.string(),
          content: z.string(),
          isAssumption: z.boolean(),
        })
      ),
    })
    .safeParse(req.body);
  if (!parsed.success) return handleValidationError(res, parsed.error);
  const store = loadStore();
  const plan = store.businessPlans.find((p) => p.id === req.params.id && p.businessId === req.auth!.businessId);
  if (!plan) return res.status(404).json({ ok: false, error: 'Business plan not found.' });
  plan.sections = parsed.data.sections;
  plan.updatedAt = nowIso();
  saveStore(store);
  res.json({ ok: true, data: plan });
});

app.post('/api/business-plans/:id/regenerate-section', requireAuth, aiLimiter, async (req: AuthedRequest, res) => {
  const parsed = z.object({ sectionKey: z.enum(BUSINESS_PLAN_SECTION_KEYS) }).safeParse(req.body);
  if (!parsed.success) return handleValidationError(res, parsed.error);
  const store = loadStore();
  const business = store.businesses.find((b) => b.id === req.auth!.businessId)!;
  const plan = store.businessPlans.find((p) => p.id === req.params.id && p.businessId === req.auth!.businessId);
  if (!plan) return res.status(404).json({ ok: false, error: 'Business plan not found.' });

  try {
    const generated = await generateBusinessPlanWithGemini({
      businessName: plan.businessName,
      category: plan.category,
      idea: plan.idea,
      location: plan.location,
      targetAudience: plan.targetAudience,
      startupBudget: plan.startupBudget,
      currency: business.currency,
      goals: plan.goals,
      productsOrServices: plan.productsOrServices,
      language: plan.language,
      singleSectionKey: parsed.data.sectionKey,
    });
    const newSec = generated.sections[0];
    if (newSec) {
      const idx = plan.sections.findIndex((s) => s.key === parsed.data.sectionKey);
      if (idx >= 0) plan.sections[idx] = { ...newSec, key: parsed.data.sectionKey };
      else plan.sections.push(newSec);
      plan.updatedAt = nowIso();
      saveStore(store);
    }
    res.json({ ok: true, data: plan });
  } catch (err) {
    res.status(502).json({ ok: false, error: err instanceof Error ? err.message : 'Failed to regenerate section.' });
  }
});

app.delete('/api/business-plans/:id', requireAuth, (req: AuthedRequest, res) => {
  const store = loadStore();
  store.businessPlans = store.businessPlans.filter((p) => !(p.id === req.params.id && p.businessId === req.auth!.businessId));
  saveStore(store);
  res.json({ ok: true, data: { deleted: true } });
});

// ========================
// AI MARKETING GENERATOR
// ========================

const marketingSchema = z.object({
  productName: z.string().trim().min(1).max(160),
  productDescription: z.string().trim().min(5).max(1500),
  targetAudience: z.string().trim().min(2).max(400),
  objective: z.string().trim().min(2).max(300),
  platform: z.enum(['Instagram', 'Facebook', 'WhatsApp', 'General Ads', 'Product Description']),
  language: z.enum(['en', 'te', 'hi']).optional().default('en'),
  offerDetails: z.string().trim().max(400).optional().default(''),
  tone: z.string().trim().max(100).optional().default('Warm & persuasive'),
  contentType: z.string().trim().max(120).optional().default('Social Media Caption'),
});

app.get('/api/marketing', requireAuth, (req: AuthedRequest, res) => {
  const store = loadStore();
  const list = store.marketingContent
    .filter((m) => m.businessId === req.auth!.businessId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  res.json({ ok: true, data: list });
});

app.post('/api/marketing/generate', requireAuth, aiLimiter, async (req: AuthedRequest, res) => {
  const parsed = marketingSchema.safeParse(req.body);
  if (!parsed.success) return handleValidationError(res, parsed.error);
  const store = loadStore();
  const business = store.businesses.find((b) => b.id === req.auth!.businessId)!;

  try {
    const generated = await generateMarketingWithGemini({
      businessName: business.businessName,
      ...parsed.data,
    });
    const ts = nowIso();
    const record = {
      id: generateId('mkt'),
      businessId: req.auth!.businessId,
      ...parsed.data,
      variations: generated.variations.map((v) => ({ ...v, id: generateId('var') })),
      campaignIdeas: generated.campaignIdeas,
      promoScript: generated.promoScript,
      createdBy: req.auth!.user.id,
      createdAt: ts,
      updatedAt: ts,
    };
    store.marketingContent.unshift(record);
    appendAudit(store, req.auth!.businessId, req.auth!.user.id, 'ai.marketing', 'marketingContent', record.id, `Generated marketing content for ${record.productName}`);
    saveStore(store);
    res.status(201).json({ ok: true, data: record });
  } catch (err) {
    res.status(502).json({ ok: false, error: err instanceof Error ? err.message : 'Failed to generate marketing content.' });
  }
});

app.put('/api/marketing/:id', requireAuth, (req: AuthedRequest, res) => {
  const parsed = z
    .object({
      variations: z.array(
        z.object({
          id: z.string(),
          label: z.string(),
          headline: z.string(),
          body: z.string(),
          callToAction: z.string(),
          hashtags: z.array(z.string()),
        })
      ),
      promoScript: z.string().optional(),
    })
    .safeParse(req.body);
  if (!parsed.success) return handleValidationError(res, parsed.error);
  const store = loadStore();
  const record = store.marketingContent.find((m) => m.id === req.params.id && m.businessId === req.auth!.businessId);
  if (!record) return res.status(404).json({ ok: false, error: 'Content not found.' });
  record.variations = parsed.data.variations;
  if (typeof parsed.data.promoScript === 'string') record.promoScript = parsed.data.promoScript;
  record.updatedAt = nowIso();
  saveStore(store);
  res.json({ ok: true, data: record });
});

app.delete('/api/marketing/:id', requireAuth, (req: AuthedRequest, res) => {
  const store = loadStore();
  store.marketingContent = store.marketingContent.filter((m) => !(m.id === req.params.id && m.businessId === req.auth!.businessId));
  saveStore(store);
  res.json({ ok: true, data: { deleted: true } });
});

// ========================
// AI BUSINESS ASSISTANT
// ========================

app.get('/api/assistant/conversations', requireAuth, (req: AuthedRequest, res) => {
  const store = loadStore();
  const convs = store.aiConversations
    .filter((c) => c.businessId === req.auth!.businessId)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  res.json({ ok: true, data: convs });
});

app.post('/api/assistant/chat', requireAuth, aiLimiter, async (req: AuthedRequest, res) => {
  const parsed = z
    .object({
      conversationId: z.string().optional(),
      message: z.string().trim().min(1).max(2000),
      language: z.enum(['en', 'te', 'hi']).optional().default('en'),
    })
    .safeParse(req.body);
  if (!parsed.success) return handleValidationError(res, parsed.error);

  const store = loadStore();
  const business = store.businesses.find((b) => b.id === req.auth!.businessId)!;

  let existingConversation = parsed.data.conversationId
    ? store.aiConversations.find((c) => c.id === parsed.data.conversationId && c.businessId === req.auth!.businessId)
    : undefined;

  if (parsed.data.conversationId && !existingConversation) {
    res.status(404).json({ ok: false, error: 'Conversation not found.' });
    return;
  }

  // Strictly authorized, privacy-minimal context from THIS business only
  const monthAnalytics = computeBusinessAnalytics(store, req.auth!.businessId, 'month');
  const allAnalytics = computeBusinessAnalytics(store, req.auth!.businessId, 'all');
  const unpaidInvoices = store.invoices
    .filter((i) => i.businessId === req.auth!.businessId && i.status !== 'draft' && i.status !== 'cancelled' && i.balanceDue > 0)
    .slice(0, 15)
    .map((i) => ({
      invoiceNumber: i.invoiceNumber,
      customerName: i.customerName,
      balanceDue: i.balanceDue,
      dueDate: i.dueDate,
      status: deriveInvoiceStatus(i),
    }));

  const businessContext = {
    businessName: business.businessName,
    category: business.category,
    currency: business.currency,
    demoModeActive: business.demoModeActive,
    currentMonth: monthAnalytics.kpis,
    allTime: allAnalytics.kpis,
    topProductsAllTime: allAnalytics.topProducts.slice(0, 5),
    lowStockProducts: allAnalytics.lowStockItems.slice(0, 8).map((p) => ({
      name: p.name,
      stockQuantity: p.stockQuantity,
      minStockLevel: p.minStockLevel,
    })),
    expenseBreakdownThisMonth: monthAnalytics.expenseByCategory,
    unpaidInvoices,
  };

  try {
    const reply = await runBusinessAssistantWithGemini({
      message: parsed.data.message,
      history: existingConversation ? existingConversation.messages.map((m) => ({ role: m.role, content: m.content })) : [],
      language: parsed.data.language as Language,
      businessContext,
    });

    if (!existingConversation) {
      const ts = nowIso();
      existingConversation = {
        id: generateId('aic'),
        businessId: req.auth!.businessId,
        title: parsed.data.message.slice(0, 48),
        language: parsed.data.language,
        messages: [],
        createdBy: req.auth!.user.id,
        createdAt: ts,
        updatedAt: ts,
      };
      store.aiConversations.unshift(existingConversation);
    }

    const userMsg = {
      id: generateId('msg'),
      role: 'user' as const,
      content: parsed.data.message,
      createdAt: nowIso(),
    };
    const aiMsg = {
      id: generateId('msg'),
      role: 'assistant' as const,
      content: reply,
      createdAt: nowIso(),
      dataReferenced: ['Current month KPIs', 'Top products', 'Expense categories', 'Unpaid invoices'],
    };
    existingConversation.messages.push(userMsg, aiMsg);
    existingConversation.updatedAt = nowIso();
    saveStore(store);
    res.json({ ok: true, data: existingConversation });
  } catch (err) {
    res.status(502).json({ ok: false, error: err instanceof Error ? err.message : 'Assistant request failed.' });
  }
});

app.delete('/api/assistant/conversations/:id', requireAuth, (req: AuthedRequest, res) => {
  const store = loadStore();
  store.aiConversations = store.aiConversations.filter((c) => !(c.id === req.params.id && c.businessId === req.auth!.businessId));
  saveStore(store);
  res.json({ ok: true, data: { deleted: true } });
});

// ========================
// PAYMENT REMINDERS
// ========================

app.get('/api/reminders', requireAuth, (req: AuthedRequest, res) => {
  const store = loadStore();
  const reminders = store.reminders
    .filter((r) => r.businessId === req.auth!.businessId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const pendingInvoices = store.invoices
    .filter((i) => i.businessId === req.auth!.businessId && i.status !== 'draft' && i.status !== 'cancelled')
    .map((i) => ({ ...i, status: deriveInvoiceStatus(i) }))
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  res.json({ ok: true, data: { reminders, invoices: pendingInvoices } });
});

app.post('/api/reminders', requireAuth, (req: AuthedRequest, res) => {
  const parsed = z
    .object({
      invoiceId: z.string().min(1),
      channel: z.enum(['manual', 'email_draft', 'whatsapp_draft']),
      language: z.enum(['en', 'te', 'hi']).optional().default('en'),
      message: z.string().trim().min(5).max(1500),
      approveNow: z.boolean().optional().default(true),
    })
    .safeParse(req.body);
  if (!parsed.success) return handleValidationError(res, parsed.error);
  const store = loadStore();
  const invoice = store.invoices.find((i) => i.id === parsed.data.invoiceId && i.businessId === req.auth!.businessId);
  if (!invoice) return res.status(404).json({ ok: false, error: 'Invoice not found.' });
  if (invoice.status === 'draft' || invoice.status === 'cancelled') {
    res.status(400).json({ ok: false, error: 'Cannot create a reminder for a draft or cancelled invoice.' });
    return;
  }
  if (invoice.balanceDue <= 0.009) {
    res.status(400).json({ ok: false, error: 'This invoice is already paid in full.' });
    return;
  }

  const ts = nowIso();
  const deliveryNote =
    parsed.data.channel === 'manual'
      ? 'Approved and logged as a manual follow-up reminder.'
      : parsed.data.channel === 'email_draft'
        ? 'Approved and saved as email draft. No external email service is connected.'
        : 'Approved and saved as WhatsApp draft. No WhatsApp Business API is connected.';

  const reminder = {
    id: generateId('rem'),
    businessId: req.auth!.businessId,
    invoiceId: invoice.id,
    invoiceNumber: invoice.invoiceNumber,
    customerId: invoice.customerId,
    customerName: invoice.customerName,
    customerEmail: invoice.customerEmail,
    customerPhone: invoice.customerPhone,
    amountDue: invoice.balanceDue,
    dueDate: invoice.dueDate,
    channel: parsed.data.channel,
    language: parsed.data.language,
    message: parsed.data.message,
    status: parsed.data.approveNow ? ('logged' as const) : ('draft' as const),
    deliveryNote,
    createdBy: req.auth!.user.id,
    createdAt: ts,
    updatedAt: ts,
  };
  store.reminders.unshift(reminder);
  appendAudit(store, req.auth!.businessId, req.auth!.user.id, 'reminder.create', 'reminder', reminder.id, `Logged payment reminder for ${invoice.invoiceNumber}`);
  saveStore(store);
  res.status(201).json({ ok: true, data: reminder });
});

app.put('/api/reminders/:id', requireAuth, (req: AuthedRequest, res) => {
  const parsed = z.object({ status: z.enum(['draft', 'approved', 'logged', 'cancelled']) }).safeParse(req.body);
  if (!parsed.success) return handleValidationError(res, parsed.error);
  const store = loadStore();
  const reminder = store.reminders.find((r) => r.id === req.params.id && r.businessId === req.auth!.businessId);
  if (!reminder) return res.status(404).json({ ok: false, error: 'Reminder not found.' });
  reminder.status = parsed.data.status;
  reminder.updatedAt = nowIso();
  saveStore(store);
  res.json({ ok: true, data: reminder });
});

// ========================
// PHASES 5–14 PLATFORM APIS
// ========================
registerPlatformRoutes(app, {
  deriveInvoiceStatus,
  readIdempotencyKey,
  handleValidationError,
  aiLimiter,
  sensitiveLimiter,
});

// ========================
// GLOBAL ERROR HANDLER
// ========================

app.use((err: Error, req: RequestWithId, res: Response, _next: NextFunction) => {
  logger.error('server.unhandled_error', {
    requestId: req.requestId,
    method: req.method,
    path: (req.originalUrl || req.path || '').split('?')[0],
    error: err.message,
  });
  res.status(500).json({
    ok: false,
    error: 'An unexpected server error occurred.',
    ...(req.requestId ? { requestId: req.requestId } : {}),
  });
});

// ========================
// VITE / STATIC SERVING
// ========================

async function startServer() {
  const config = validateRuntimeConfig();
  for (const warning of config.warnings) {
    logger.warn('config.warning', { message: warning });
  }
  if (config.errors.length > 0) {
    for (const errMsg of config.errors) {
      logger.error('config.invalid', { message: errMsg });
    }
    throw new Error(`Startup configuration validation failed (${config.errors.length} issue(s)). Fix environment variables and retry.`);
  }

  const storageStatus = verifyStorageAvailability();
  if (!storageStatus.accessible || !storageStatus.writable) {
    logger.error('storage.unavailable', { message: storageStatus.error || 'Storage directory is not writable.' });
    throw new Error(storageStatus.error || 'Storage directory is not writable.');
  }
  if (storageStatus.isTempStorage) {
    logger.warn('storage.temporary_location_warning', {
      message: 'Storage is inside a temporary directory. Mount a persistent disk and set ONE_VISION_DATA_DIR for production.',
    });
  }

  const lockResult = acquireInstanceLock();
  if (!lockResult.ok) {
    logger.error('storage.lock_failed', { message: lockResult.error });
    throw new Error(lockResult.error);
  }

  // Warm up and validate store on boot without overwriting corrupt files
  loadStore();

  if (!config.isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath, { maxAge: '1d', index: false }));
    app.get('*', (req, res) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ ok: false, error: 'API endpoint not found.' });
        return;
      }
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.resolve(distPath, 'index.html'));
    });
  }

  const server = http.createServer(app);
  server.keepAliveTimeout = 65_000;
  server.headersTimeout = 66_000;

  let shuttingDown = false;
  const gracefulShutdown = (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info('server.shutdown_started', { signal });

    const forceTimer = setTimeout(() => {
      logger.error('server.shutdown_timeout', { message: 'Forcing exit after timeout waiting for connections to drain.' });
      releaseInstanceLock();
      process.exit(1);
    }, 10_000);
    forceTimer.unref();

    server.close((err) => {
      clearTimeout(forceTimer);
      releaseInstanceLock();
      if (err) {
        logger.error('server.shutdown_error', { error: err.message });
        process.exit(1);
      }
      logger.info('server.shutdown_complete', { signal });
      process.exit(0);
    });
  };

  process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
  process.on('SIGINT', () => gracefulShutdown('SIGINT'));
  process.on('uncaughtException', (err) => {
    logger.error('process.uncaught_exception', { error: err.message });
    gracefulShutdown('uncaughtException');
  });
  process.on('unhandledRejection', (reason) => {
    logger.error('process.unhandled_rejection', {
      error: reason instanceof Error ? reason.message : String(reason),
    });
  });

  server.listen(PORT, '0.0.0.0', () => {
    logger.info('server.started', {
      port: PORT,
      nodeEnv: config.nodeEnv,
      aiConfigured: config.aiConfigured,
      sessionSecretConfigured: config.sessionSecretConfigured,
      corsOriginsCount: config.allowedOrigins.length,
      storageMode: 'local-server',
      singleServerOnly: true,
      isTempStorage: storageStatus.isTempStorage,
    });
  });
}

if (process.env.DISABLE_AUTO_LISTEN !== '1') {
  startServer().catch((err) => {
    releaseInstanceLock();
    logger.error('server.startup_failed', { error: err instanceof Error ? err.message : String(err) });
    process.exit(1);
  });
}
