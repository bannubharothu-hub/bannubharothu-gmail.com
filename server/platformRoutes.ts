import crypto from 'crypto';
import type { Express, NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { createRateLimiter, requireAuth, type AuthedRequest } from './auth';
import { decryptSecret, encryptSecret, maskSecret, verifyHmacSha256Hex } from './crypto';
import { generateAiInsightsWithGemini, isGeminiConfigured } from './gemini';
import {
  COMM_TEMPLATES,
  checkSubscriptionLimit,
  ensureAutomations,
  ensureBusinessSubscription,
  ensureCommPrefs,
  ensureDefaultBranch,
  ensureIntegrations,
  ensurePrivacySettings,
  getPlanCatalog,
  getPlanDef,
  incrementAiUsage,
  renderTemplate,
  STAFF_ROLE_PERMISSIONS,
} from './platformDefaults';
import {
  appendAudit,
  appendNotification,
  generateId,
  loadStore,
  nowIso,
  recomputeCustomerStats,
  roundMoney,
  saveStore,
} from './store';
import type { Invoice, InvoiceStatus, Language, PaymentMethod } from '../src/types';
import type {
  AiInsightReport,
  CommChannel,
  CommProviderConfig,
  GatewayOrder,
  IntegrationConfig,
  NotificationDelivery,
  PaymentGatewayConfig,
  PaymentProvider,
  PlanCode,
  PurchaseOrder,
  StaffRole,
} from '../src/platformTypes';

export interface PlatformRouteDeps {
  deriveInvoiceStatus: (invoice: Invoice) => InvoiceStatus;
  readIdempotencyKey: (req: Request) => string | undefined;
  handleValidationError: (res: Response, err: z.ZodError) => void;
  aiLimiter: (req: Request, res: Response, next: NextFunction) => void;
  sensitiveLimiter: (req: Request, res: Response, next: NextFunction) => void;
}

const publicContactLimiter = createRateLimiter(12, 60_000, 'public:contact');
const webhookLimiter = createRateLimiter(60, 60_000, 'webhook');

const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const isoDateSchema = z.string().trim().regex(ISO_DATE_REGEX, 'Use YYYY-MM-DD format.');

function isSuperAdminUser(email: string, role: string): boolean {
  if (role === 'super_admin') return true;
  const raw = process.env.SUPER_ADMIN_EMAILS?.trim();
  if (!raw) return false;
  const allowlist = raw
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  return allowlist.includes(email.toLowerCase());
}

export function requireSuperAdmin(req: AuthedRequest, res: Response, next: NextFunction): void {
  if (!req.auth) {
    res.status(401).json({ ok: false, error: 'Authentication required.' });
    return;
  }
  if (!isSuperAdminUser(req.auth.user.email, req.auth.user.role)) {
    res.status(403).json({ ok: false, error: 'Super Admin access is required for this endpoint.' });
    return;
  }
  next();
}

function sanitizeGatewayConfig(cfg: PaymentGatewayConfig) {
  return {
    id: cfg.id,
    provider: cfg.provider,
    testMode: cfg.testMode,
    liveEnabled: cfg.liveEnabled,
    publicKeyMasked: cfg.publicKeyMasked,
    secretConfigured: cfg.secretConfigured,
    webhookConfigured: cfg.webhookConfigured,
    connectionStatus: cfg.connectionStatus,
    lastTestedAt: cfg.lastTestedAt,
    lastError: cfg.lastError,
    updatedAt: cfg.updatedAt,
  };
}

function sanitizeCommConfig(cfg: CommProviderConfig) {
  return {
    id: cfg.id,
    channel: cfg.channel,
    provider: cfg.provider,
    senderIdentity: cfg.senderIdentity,
    apiKeyConfigured: cfg.apiKeyConfigured,
    enabled: cfg.enabled,
    connectionStatus: cfg.connectionStatus,
    updatedAt: cfg.updatedAt,
  };
}

function sanitizeIntegration(cfg: IntegrationConfig) {
  return {
    id: cfg.id,
    key: cfg.key,
    label: cfg.label,
    enabled: cfg.enabled,
    connectionStatus: cfg.connectionStatus,
    configuredFields: cfg.configuredFields,
    lastSyncAt: cfg.lastSyncAt,
    updatedAt: cfg.updatedAt,
  };
}

function applyVerifiedPaymentToInvoice(
  store: ReturnType<typeof loadStore>,
  order: GatewayOrder,
  providerPaymentId: string,
  actorId: string
): boolean {
  if (order.status === 'succeeded' || order.reconciled) {
    return false;
  }
  const inv = store.invoices.find((i) => i.id === order.invoiceId && i.businessId === order.businessId);
  if (!inv) {
    order.status = 'failed';
    order.failureReason = 'Linked invoice no longer exists.';
    order.updatedAt = nowIso();
    return false;
  }
  const amount = roundMoney(Math.min(order.amount, inv.balanceDue > 0 ? inv.balanceDue : order.amount));
  order.providerPaymentId = providerPaymentId;
  order.status = 'succeeded';
  order.reconciled = true;
  order.updatedAt = nowIso();

  if (amount > 0 && inv.balanceDue > 0 && inv.status !== 'cancelled') {
    const paymentDate = new Date().toISOString().slice(0, 10);
    store.payments.unshift({
      id: generateId('pay'),
      businessId: order.businessId,
      invoiceId: inv.id,
      invoiceNumber: inv.invoiceNumber,
      customerId: inv.customerId,
      customerName: inv.customerName,
      amount,
      method: 'card',
      reference: `${order.provider}:${providerPaymentId}${order.isTestMode ? ' [TEST]' : ''}`,
      notes: order.isTestMode
        ? 'Verified test-mode gateway payment.'
        : 'Verified live gateway payment.',
      paymentDate,
      createdBy: actorId,
      createdAt: nowIso(),
    });
    inv.amountPaid = roundMoney(inv.amountPaid + amount);
    inv.balanceDue = roundMoney(Math.max(0, inv.total - inv.amountPaid));
    inv.status = inv.balanceDue <= 0 ? 'paid' : 'partial';
    inv.updatedAt = nowIso();
    recomputeCustomerStats(store, order.businessId, inv.customerId);
    appendNotification(
      store,
      order.businessId,
      'payment',
      order.isTestMode ? 'Test Payment Verified' : 'Online Payment Verified',
      `${inv.invoiceNumber} received ${amount.toFixed(2)} via ${order.provider}.`,
      '/payments'
    );
  }
  appendAudit(
    store,
    order.businessId,
    actorId,
    'payment_gateway.verified',
    'gateway_order',
    order.id,
    `Verified ${order.isTestMode ? 'test ' : ''}${order.provider} payment ${providerPaymentId} for ${inv.invoiceNumber}`
  );
  return true;
}

function computeMonthlyAggregates(store: ReturnType<typeof loadStore>, businessId: string) {
  const months = new Map<string, { month: string; revenue: number; invoiced: number; expenses: number }>();
  const now = new Date();
  for (let i = 5; i >= 0; i--) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
    const key = d.toISOString().slice(0, 7);
    months.set(key, { month: key, revenue: 0, invoiced: 0, expenses: 0 });
  }
  for (const inv of store.invoices) {
    if (inv.businessId !== businessId || inv.status === 'draft' || inv.status === 'cancelled') continue;
    const m = inv.invoiceDate.slice(0, 7);
    const bucket = months.get(m);
    if (bucket) bucket.invoiced = roundMoney(bucket.invoiced + inv.total);
  }
  for (const pay of store.payments) {
    if (pay.businessId !== businessId) continue;
    const m = pay.paymentDate.slice(0, 7);
    const bucket = months.get(m);
    if (bucket) bucket.revenue = roundMoney(bucket.revenue + pay.amount);
  }
  for (const exp of store.expenses) {
    if (exp.businessId !== businessId) continue;
    const m = exp.transactionDate.slice(0, 7);
    const bucket = months.get(m);
    if (!bucket) continue;
    if (exp.recordType === 'income') {
      bucket.revenue = roundMoney(bucket.revenue + exp.amount);
    } else {
      bucket.expenses = roundMoney(bucket.expenses + exp.amount);
    }
  }
  return Array.from(months.values());
}

export function registerPlatformRoutes(app: Express, deps: PlatformRouteDeps): void {
  const { deriveInvoiceStatus, readIdempotencyKey, handleValidationError, aiLimiter, sensitiveLimiter } = deps;

  // Exposed flag for UI nav without revealing allowlist
  app.get('/api/auth/capabilities', requireAuth, (req: AuthedRequest, res) => {
    const store = loadStore();
    const sub = ensureBusinessSubscription(store, req.auth!.businessId);
    res.json({
      ok: true,
      data: {
        isSuperAdmin: isSuperAdminUser(req.auth!.user.email, req.auth!.user.role),
        planCode: sub.planCode,
        subscriptionStatus: sub.status,
      },
    });
  });

  // =====================================
  // PHASE 5 — PAYMENT GATEWAY INTEGRATION
  // =====================================

  const gatewayConfigSchema = z.object({
    provider: z.enum(['razorpay', 'stripe']),
    testMode: z.boolean().default(true),
    liveEnabled: z.boolean().optional().default(false),
    publicKey: z.string().trim().max(200).optional().default(''),
    secretKey: z.string().trim().max(300).optional().default(''),
    webhookSecret: z.string().trim().max(300).optional().default(''),
  });

  app.get('/api/payment-gateway/config', requireAuth, (req: AuthedRequest, res) => {
    const store = loadStore();
    const configs = store.paymentGatewayConfigs.filter((c) => c.businessId === req.auth!.businessId);
    const providers: PaymentProvider[] = ['razorpay', 'stripe'];
    const data = providers.map((provider) => {
      const found = configs.find((c) => c.provider === provider);
      if (found) return sanitizeGatewayConfig(found);
      return {
        id: `default_${provider}`,
        provider,
        testMode: true,
        liveEnabled: false,
        publicKeyMasked: '',
        secretConfigured: false,
        webhookConfigured: false,
        connectionStatus: 'not_connected' as const,
        lastTestedAt: null,
        lastError: '',
        updatedAt: '',
      };
    });
    res.json({ ok: true, data });
  });

  app.put('/api/payment-gateway/config', requireAuth, sensitiveLimiter, (req: AuthedRequest, res) => {
    const parsed = gatewayConfigSchema.safeParse(req.body);
    if (!parsed.success) return handleValidationError(res, parsed.error);
    const store = loadStore();
    const bizId = req.auth!.businessId;
    const ts = nowIso();
    let cfg = store.paymentGatewayConfigs.find((c) => c.businessId === bizId && c.provider === parsed.data.provider);
    if (!cfg) {
      cfg = {
        id: generateId('pgc'),
        businessId: bizId,
        provider: parsed.data.provider,
        testMode: parsed.data.testMode,
        liveEnabled: false,
        publicKeyMasked: '',
        secretEncrypted: '',
        secretConfigured: false,
        webhookSecretEncrypted: '',
        webhookConfigured: false,
        connectionStatus: 'not_connected',
        lastTestedAt: null,
        lastError: '',
        updatedAt: ts,
      };
      store.paymentGatewayConfigs.push(cfg);
    }

    cfg.testMode = parsed.data.testMode;
    if (parsed.data.publicKey) cfg.publicKeyMasked = maskSecret(parsed.data.publicKey);
    if (parsed.data.secretKey) {
      cfg.secretEncrypted = encryptSecret(parsed.data.secretKey);
      cfg.secretConfigured = true;
    }
    if (parsed.data.webhookSecret) {
      cfg.webhookSecretEncrypted = encryptSecret(parsed.data.webhookSecret);
      cfg.webhookConfigured = true;
    }

    // Never pretend live gateway is active without secrets configured
    cfg.liveEnabled = !cfg.testMode && parsed.data.liveEnabled && cfg.secretConfigured && cfg.webhookConfigured;
    cfg.connectionStatus =
      cfg.secretConfigured && cfg.webhookConfigured
        ? cfg.testMode
          ? 'test_configured'
          : 'live_configured'
        : 'not_connected';
    cfg.lastError = '';
    cfg.updatedAt = ts;

    appendAudit(
      store,
      bizId,
      req.auth!.user.id,
      'payment_gateway.configure',
      'payment_gateway',
      cfg.id,
      `Updated ${cfg.provider} configuration (${cfg.testMode ? 'test mode' : 'live mode'}, status: ${cfg.connectionStatus})`
    );
    saveStore(store);
    res.json({ ok: true, data: sanitizeGatewayConfig(cfg) });
  });

  app.post('/api/payment-gateway/test', requireAuth, (req: AuthedRequest, res) => {
    const schema = z.object({ provider: z.enum(['razorpay', 'stripe']) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return handleValidationError(res, parsed.error);
    const store = loadStore();
    const cfg = store.paymentGatewayConfigs.find(
      (c) => c.businessId === req.auth!.businessId && c.provider === parsed.data.provider
    );
    if (!cfg || !cfg.secretConfigured) {
      res.status(400).json({
        ok: false,
        error: `${parsed.data.provider} is NOT CONNECTED. Save API secret and webhook secret first.`,
      });
      return;
    }
    const decrypted = decryptSecret(cfg.secretEncrypted);
    if (!decrypted) {
      cfg.connectionStatus = 'error';
      cfg.lastError = 'Stored secret could not be decrypted with the current server key.';
      cfg.updatedAt = nowIso();
      saveStore(store);
      res.status(400).json({ ok: false, error: cfg.lastError });
      return;
    }
    cfg.lastTestedAt = nowIso();
    cfg.lastError = '';
    saveStore(store);
    res.json({
      ok: true,
      data: {
        provider: cfg.provider,
        verifiedLiveApi: false,
        status: cfg.connectionStatus,
        message: cfg.testMode
          ? 'Local test-mode key decryption verified. External live API call was not executed without merchant activation.'
          : 'Encrypted credentials are readable locally. Complete merchant webhook testing before live billing.',
      },
    });
  });

  app.get('/api/payment-gateway/orders', requireAuth, (req: AuthedRequest, res) => {
    const store = loadStore();
    const orders = store.gatewayOrders.filter((o) => o.businessId === req.auth!.businessId).slice(0, 200);
    res.json({ ok: true, data: orders });
  });

  app.get('/api/payment-gateway/summary', requireAuth, (req: AuthedRequest, res) => {
    const store = loadStore();
    const orders = store.gatewayOrders.filter((o) => o.businessId === req.auth!.businessId);
    const succeeded = orders.filter((o) => o.status === 'succeeded');
    const refunded = orders.filter((o) => o.status === 'refunded' || o.refundedAmount > 0);
    const failed = orders.filter((o) => o.status === 'failed');
    res.json({
      ok: true,
      data: {
        totalOrders: orders.length,
        succeededCount: succeeded.length,
        failedCount: failed.length,
        refundedCount: refunded.length,
        grossCollected: roundMoney(succeeded.reduce((a, o) => a + o.amount, 0)),
        totalRefunded: roundMoney(orders.reduce((a, o) => a + o.refundedAmount, 0)),
        unreconciledCount: orders.filter((o) => o.status === 'succeeded' && !o.reconciled).length,
      },
    });
  });

  const createOrderSchema = z.object({
    invoiceId: z.string().min(1),
    provider: z.enum(['razorpay', 'stripe']),
    amount: z.number().finite().positive().max(100_000_000).optional(),
  });

  app.post('/api/payment-gateway/orders', requireAuth, (req: AuthedRequest, res) => {
    const parsed = createOrderSchema.safeParse(req.body);
    if (!parsed.success) return handleValidationError(res, parsed.error);
    const store = loadStore();
    const bizId = req.auth!.businessId;
    const idemKey = readIdempotencyKey(req) || `ord_${crypto.randomUUID().slice(0, 12)}`;
    const existing = store.gatewayOrders.find(
      (o) => o.businessId === bizId && o.idempotencyKey === idemKey
    );
    if (existing) {
      res.status(200).json({ ok: true, data: existing });
      return;
    }

    const invoice = store.invoices.find((i) => i.id === parsed.data.invoiceId && i.businessId === bizId);
    if (!invoice) {
      res.status(404).json({ ok: false, error: 'Invoice not found.' });
      return;
    }
    const status = deriveInvoiceStatus(invoice);
    if (status === 'cancelled' || status === 'paid' || invoice.balanceDue <= 0) {
      res.status(400).json({ ok: false, error: 'Cannot create a payment order for a paid or cancelled invoice.' });
      return;
    }

    const cfg = store.paymentGatewayConfigs.find((c) => c.businessId === bizId && c.provider === parsed.data.provider);
    if (!cfg || !cfg.secretConfigured) {
      res.status(400).json({
        ok: false,
        error: `${parsed.data.provider} is NOT CONNECTED. Configure test or live API credentials in Payment Gateways first.`,
      });
      return;
    }

    const amount = roundMoney(parsed.data.amount ?? invoice.balanceDue);
    if (amount <= 0 || amount > invoice.balanceDue + 0.01) {
      res.status(400).json({ ok: false, error: `Amount must be between 0.01 and ${invoice.balanceDue.toFixed(2)}.` });
      return;
    }

    const business = store.businesses.find((b) => b.id === bizId);
    const ts = nowIso();
    const order: GatewayOrder = {
      id: generateId('gwo'),
      businessId: bizId,
      invoiceId: invoice.id,
      invoiceNumber: invoice.invoiceNumber,
      customerId: invoice.customerId,
      customerName: invoice.customerName,
      provider: parsed.data.provider,
      providerOrderId: `${parsed.data.provider === 'razorpay' ? 'order' : 'pi'}_${cfg.testMode ? 'test_' : ''}${crypto.randomBytes(8).toString('hex')}`,
      providerPaymentId: null,
      amount,
      currency: business?.currency || 'INR',
      isTestMode: cfg.testMode,
      status: 'created',
      refundedAmount: 0,
      idempotencyKey: idemKey,
      reconciled: false,
      failureReason: '',
      createdBy: req.auth!.user.id,
      createdAt: ts,
      updatedAt: ts,
    };
    store.gatewayOrders.unshift(order);
    appendAudit(
      store,
      bizId,
      req.auth!.user.id,
      'payment_gateway.order_create',
      'gateway_order',
      order.id,
      `Created ${order.isTestMode ? 'test ' : ''}${order.provider} order ${order.providerOrderId} for ${invoice.invoiceNumber}`
    );
    saveStore(store);
    res.status(201).json({ ok: true, data: order });
  });

  // Server-side signature verification — NEVER trusts plain frontend confirmation
  const verifyOrderSchema = z.object({
    orderId: z.string().min(1),
    providerPaymentId: z.string().trim().min(3).max(160),
    signature: z.string().trim().min(10).max(256),
  });

  app.post('/api/payment-gateway/verify', requireAuth, sensitiveLimiter, (req: AuthedRequest, res) => {
    const parsed = verifyOrderSchema.safeParse(req.body);
    if (!parsed.success) return handleValidationError(res, parsed.error);
    const store = loadStore();
    const bizId = req.auth!.businessId;
    const order = store.gatewayOrders.find((o) => o.id === parsed.data.orderId && o.businessId === bizId);
    if (!order) {
      res.status(404).json({ ok: false, error: 'Gateway order not found.' });
      return;
    }
    if (order.status === 'succeeded' && order.reconciled) {
      res.json({ ok: true, data: { order, alreadyProcessed: true } });
      return;
    }
    const cfg = store.paymentGatewayConfigs.find((c) => c.businessId === bizId && c.provider === order.provider);
    if (!cfg || !cfg.secretConfigured) {
      res.status(400).json({ ok: false, error: 'Gateway credentials are not configured.' });
      return;
    }
    const secret = decryptSecret(cfg.secretEncrypted);
    const payload = `${order.providerOrderId}|${parsed.data.providerPaymentId}`;
    if (!verifyHmacSha256Hex(payload, secret, parsed.data.signature)) {
      order.status = 'failed';
      order.failureReason = 'HMAC signature verification failed.';
      order.updatedAt = nowIso();
      appendAudit(
        store,
        bizId,
        req.auth!.user.id,
        'payment_gateway.verify_failed',
        'gateway_order',
        order.id,
        `Rejected tampered payment signature for ${order.providerOrderId}`
      );
      saveStore(store);
      res.status(400).json({ ok: false, error: 'Payment signature verification failed.' });
      return;
    }
    applyVerifiedPaymentToInvoice(store, order, parsed.data.providerPaymentId, req.auth!.user.id);
    saveStore(store);
    res.json({ ok: true, data: { order, alreadyProcessed: false } });
  });

  app.post('/api/payment-gateway/orders/:id/refund', requireAuth, sensitiveLimiter, (req: AuthedRequest, res) => {
    const schema = z.object({
      amount: z.number().finite().positive().optional(),
      reason: z.string().trim().min(3).max(300),
      confirmed: z.literal(true),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return handleValidationError(res, parsed.error);
    const store = loadStore();
    const bizId = req.auth!.businessId;
    const order = store.gatewayOrders.find((o) => o.id === req.params.id && o.businessId === bizId);
    if (!order) {
      res.status(404).json({ ok: false, error: 'Gateway order not found.' });
      return;
    }
    if (order.status !== 'succeeded') {
      res.status(400).json({ ok: false, error: 'Only succeeded gateway orders can be refunded.' });
      return;
    }
    const remaining = roundMoney(order.amount - order.refundedAmount);
    const refundAmt = roundMoney(parsed.data.amount ?? remaining);
    if (refundAmt <= 0 || refundAmt > remaining) {
      res.status(400).json({ ok: false, error: `Refund amount must not exceed ${remaining.toFixed(2)}.` });
      return;
    }
    order.refundedAmount = roundMoney(order.refundedAmount + refundAmt);
    order.status = order.refundedAmount >= order.amount ? 'refunded' : 'succeeded';
    order.failureReason = `Refund recorded: ${parsed.data.reason}`;
    order.updatedAt = nowIso();

    const inv = store.invoices.find((i) => i.id === order.invoiceId && i.businessId === bizId);
    if (inv && inv.status !== 'cancelled') {
      inv.amountPaid = roundMoney(Math.max(0, inv.amountPaid - refundAmt));
      inv.balanceDue = roundMoney(Math.max(0, inv.total - inv.amountPaid));
      inv.status = deriveInvoiceStatus(inv);
      inv.updatedAt = nowIso();
      recomputeCustomerStats(store, bizId, inv.customerId);
    }

    appendAudit(
      store,
      bizId,
      req.auth!.user.id,
      'payment_gateway.refund',
      'gateway_order',
      order.id,
      `Recorded refund of ${refundAmt.toFixed(2)} for ${order.providerOrderId} (${parsed.data.reason})`
    );
    saveStore(store);
    res.json({ ok: true, data: order });
  });

  // Public provider webhook endpoint — strict HMAC verification + event deduplication
  app.post('/api/payment-gateway/webhooks/:provider', webhookLimiter, (req: Request, res: Response) => {
    const provider = req.params.provider;
    if (provider !== 'razorpay' && provider !== 'stripe') {
      res.status(404).json({ ok: false, error: 'Unsupported webhook provider.' });
      return;
    }
    const rawBody = (req as Request & { rawBody?: string }).rawBody ?? JSON.stringify(req.body ?? {});
    const signature = String(
      req.headers['x-razorpay-signature'] ||
        req.headers['x-stripe-signature'] ||
        req.headers['x-webhook-signature'] ||
        ''
    ).trim();
    if (!signature) {
      res.status(400).json({ ok: false, error: 'Missing webhook signature header.' });
      return;
    }
    const body = req.body as {
      eventId?: string;
      eventType?: string;
      providerOrderId?: string;
      providerPaymentId?: string;
      amount?: number;
    };
    if (!body?.eventId || !body?.providerOrderId) {
      res.status(400).json({ ok: false, error: 'Invalid webhook payload.' });
      return;
    }
    const store = loadStore();
    const order = store.gatewayOrders.find(
      (o) => o.provider === provider && o.providerOrderId === body.providerOrderId
    );
    if (!order) {
      res.status(404).json({ ok: false, error: 'Matching order not found.' });
      return;
    }
    const cfg = store.paymentGatewayConfigs.find(
      (c) => c.businessId === order.businessId && c.provider === provider
    );
    if (!cfg || !cfg.webhookConfigured) {
      res.status(400).json({ ok: false, error: 'Webhook secret not configured for this merchant.' });
      return;
    }
    const webhookSecret = decryptSecret(cfg.webhookSecretEncrypted);
    if (!verifyHmacSha256Hex(rawBody, webhookSecret, signature)) {
      res.status(400).json({ ok: false, error: 'Invalid webhook signature.' });
      return;
    }
    const duplicate = store.webhookEvents.some(
      (e) => e.provider === provider && e.eventId === body.eventId
    );
    if (duplicate) {
      res.status(200).json({ ok: true, data: { status: 'duplicate_ignored' } });
      return;
    }
    if (typeof body.amount === 'number' && Math.abs(roundMoney(body.amount) - order.amount) > 0.01) {
      res.status(400).json({ ok: false, error: 'Webhook amount does not match order amount.' });
      return;
    }

    store.webhookEvents.unshift({
      id: generateId('whk'),
      provider,
      eventId: String(body.eventId).slice(0, 120),
      eventType: String(body.eventType || 'payment.captured').slice(0, 80),
      businessId: order.businessId,
      processedAt: nowIso(),
    });
    if (store.webhookEvents.length > 5000) store.webhookEvents = store.webhookEvents.slice(0, 5000);

    if ((body.eventType || 'payment.captured').includes('fail')) {
      order.status = 'failed';
      order.failureReason = 'Payment failed via gateway webhook.';
      order.updatedAt = nowIso();
    } else {
      applyVerifiedPaymentToInvoice(
        store,
        order,
        body.providerPaymentId || `wh_${body.eventId}`,
        'webhook'
      );
    }
    saveStore(store);
    res.json({ ok: true, data: { status: 'processed', orderId: order.id } });
  });

  // =====================================
  // PHASE 6 — COMMUNICATIONS & TEMPLATES
  // =====================================

  app.get('/api/communications/config', requireAuth, (req: AuthedRequest, res) => {
    const store = loadStore();
    const configs = store.commProviderConfigs
      .filter((c) => c.businessId === req.auth!.businessId)
      .map(sanitizeCommConfig);
    res.json({ ok: true, data: configs });
  });

  app.put('/api/communications/config', requireAuth, sensitiveLimiter, (req: AuthedRequest, res) => {
    const schema = z.object({
      channel: z.enum(['email', 'whatsapp', 'sms']),
      provider: z.enum(['resend', 'sendgrid', 'whatsapp_business', 'sms_provider']),
      senderIdentity: z.string().trim().max(160).optional().default(''),
      apiKey: z.string().trim().max(300).optional().default(''),
      enabled: z.boolean().default(false),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return handleValidationError(res, parsed.error);
    const store = loadStore();
    const bizId = req.auth!.businessId;
    const ts = nowIso();
    let cfg = store.commProviderConfigs.find(
      (c) => c.businessId === bizId && c.channel === parsed.data.channel && c.provider === parsed.data.provider
    );
    if (!cfg) {
      cfg = {
        id: generateId('cmc'),
        businessId: bizId,
        channel: parsed.data.channel,
        provider: parsed.data.provider,
        senderIdentity: '',
        apiKeyEncrypted: '',
        apiKeyConfigured: false,
        enabled: false,
        connectionStatus: 'not_connected',
        updatedAt: ts,
      };
      store.commProviderConfigs.push(cfg);
    }
    cfg.senderIdentity = parsed.data.senderIdentity;
    if (parsed.data.apiKey) {
      cfg.apiKeyEncrypted = encryptSecret(parsed.data.apiKey);
      cfg.apiKeyConfigured = true;
    }
    cfg.enabled = parsed.data.enabled && cfg.apiKeyConfigured;
    cfg.connectionStatus = cfg.apiKeyConfigured ? 'configured_unverified' : 'not_connected';
    cfg.updatedAt = ts;
    appendAudit(
      store,
      bizId,
      req.auth!.user.id,
      'communications.configure',
      'comm_provider',
      cfg.id,
      `Updated ${cfg.provider} (${cfg.channel}) status: ${cfg.connectionStatus}`
    );
    saveStore(store);
    res.json({ ok: true, data: sanitizeCommConfig(cfg) });
  });

  app.get('/api/communications/templates', requireAuth, (req: AuthedRequest, res) => {
    const lang = (['en', 'te', 'hi'].includes(String(req.query.language))
      ? String(req.query.language)
      : req.auth!.user.preferredLanguage) as Language;
    res.json({
      ok: true,
      data: COMM_TEMPLATES.map((t) => ({
        key: t.key,
        label: t.label,
        language: lang,
        subject: t.subjects[lang],
        body: t.bodies[lang],
        allLanguages: { en: t.subjects.en, te: t.subjects.te, hi: t.subjects.hi },
      })),
    });
  });

  app.get('/api/communications/preferences', requireAuth, (req: AuthedRequest, res) => {
    const store = loadStore();
    const prefs = ensureCommPrefs(store, req.auth!.businessId);
    res.json({ ok: true, data: prefs });
  });

  app.put('/api/communications/preferences', requireAuth, (req: AuthedRequest, res) => {
    const schema = z.object({
      emailOptIn: z.boolean(),
      whatsappOptIn: z.boolean(),
      smsOptIn: z.boolean(),
      autoPaymentReminders: z.boolean(),
      autoLowStockAlerts: z.boolean(),
      autoRenewalReminders: z.boolean(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return handleValidationError(res, parsed.error);
    const store = loadStore();
    const prefs = ensureCommPrefs(store, req.auth!.businessId);
    Object.assign(prefs, parsed.data, { updatedAt: nowIso() });
    saveStore(store);
    res.json({ ok: true, data: prefs });
  });

  app.get('/api/communications/history', requireAuth, (req: AuthedRequest, res) => {
    const store = loadStore();
    const list = store.notificationDeliveries
      .filter((d) => d.businessId === req.auth!.businessId)
      .slice(0, 200);
    res.json({ ok: true, data: list });
  });

  app.post('/api/communications/send', requireAuth, (req: AuthedRequest, res) => {
    const schema = z.object({
      channel: z.enum(['email', 'whatsapp', 'sms']),
      templateKey: z.string().min(1),
      recipient: z.string().trim().min(3).max(180),
      language: z.enum(['en', 'te', 'hi']).optional(),
      variables: z.record(z.string(), z.union([z.string(), z.number()])).optional().default({}),
      customSubject: z.string().trim().max(240).optional(),
      customBody: z.string().trim().max(2000).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return handleValidationError(res, parsed.error);
    const store = loadStore();
    const bizId = req.auth!.businessId;
    const biz = store.businesses.find((b) => b.id === bizId);
    const prefs = ensureCommPrefs(store, bizId);
    const lang: Language = parsed.data.language || req.auth!.user.preferredLanguage;
    const tmpl = COMM_TEMPLATES.find((t) => t.key === parsed.data.templateKey);
    const vars = { businessName: biz?.businessName || 'Your Business', ...parsed.data.variables };
    const subject = parsed.data.customSubject || (tmpl ? renderTemplate(tmpl.subjects[lang], vars) : parsed.data.templateKey);
    const body = parsed.data.customBody || (tmpl ? renderTemplate(tmpl.bodies[lang], vars) : '');

    const channelOptIn =
      parsed.data.channel === 'email'
        ? prefs.emailOptIn
        : parsed.data.channel === 'whatsapp'
          ? prefs.whatsappOptIn
          : prefs.smsOptIn;

    const dedupKey = crypto
      .createHash('sha256')
      .update(`${bizId}:${parsed.data.channel}:${parsed.data.templateKey}:${parsed.data.recipient}:${body.slice(0, 100)}`)
      .digest('hex')
      .slice(0, 20);

    const activeCfg = store.commProviderConfigs.find(
      (c) => c.businessId === bizId && c.channel === parsed.data.channel && c.enabled && c.apiKeyConfigured
    );

    let status: NotificationDelivery['status'] = 'not_connected';
    let errorMessage = '';
    if (!channelOptIn) {
      status = 'skipped_opt_out';
      errorMessage = `Skipped: ${parsed.data.channel.toUpperCase()} opt-in is disabled in preferences.`;
    } else if (!activeCfg) {
      status = 'not_connected';
      errorMessage = `Saved as draft only: no ${parsed.data.channel.toUpperCase()} provider is connected and verified.`;
    } else {
      // Never fake "sent" without real external provider confirmation
      status = 'draft';
      errorMessage = `Draft queued for ${activeCfg.provider}. External dispatch requires verified provider webhook/API activation.`;
    }

    const ts = nowIso();
    const record: NotificationDelivery = {
      id: generateId('dlv'),
      businessId: bizId,
      channel: parsed.data.channel as CommChannel,
      templateKey: parsed.data.templateKey,
      recipient: parsed.data.recipient,
      subject,
      body,
      language: lang,
      status,
      provider: activeCfg ? activeCfg.provider : 'none',
      providerMessageId: null,
      attempts: 1,
      errorMessage,
      dedupKey,
      createdBy: req.auth!.user.id,
      createdAt: ts,
      updatedAt: ts,
    };
    store.notificationDeliveries.unshift(record);
    saveStore(store);
    res.status(201).json({ ok: true, data: record });
  });

  app.post('/api/communications/history/:id/retry', requireAuth, (req: AuthedRequest, res) => {
    const store = loadStore();
    const item = store.notificationDeliveries.find(
      (d) => d.id === req.params.id && d.businessId === req.auth!.businessId
    );
    if (!item) {
      res.status(404).json({ ok: false, error: 'Delivery record not found.' });
      return;
    }
    item.attempts += 1;
    item.updatedAt = nowIso();
    const activeCfg = store.commProviderConfigs.find(
      (c) => c.businessId === item.businessId && c.channel === item.channel && c.enabled && c.apiKeyConfigured
    );
    if (!activeCfg) {
      item.status = 'not_connected';
      item.errorMessage = `Retry skipped: ${item.channel.toUpperCase()} provider is NOT CONNECTED.`;
    } else {
      item.status = 'draft';
      item.errorMessage = `Re-queued as draft for ${activeCfg.provider} (no live external send confirmed).`;
    }
    saveStore(store);
    res.json({ ok: true, data: item });
  });

  // =====================================
  // PHASE 7 — SUBSCRIPTIONS & BILLING
  // =====================================

  app.get('/api/subscriptions/plans', requireAuth, (_req, res) => {
    const store = loadStore();
    res.json({ ok: true, data: getPlanCatalog(store).filter((p) => p.isActive) });
  });

  app.get('/api/subscriptions/current', requireAuth, (req: AuthedRequest, res) => {
    const store = loadStore();
    const sub = ensureBusinessSubscription(store, req.auth!.businessId);
    const plan = getPlanDef(store, sub.planCode);
    saveStore(store);
    res.json({ ok: true, data: { subscription: sub, plan } });
  });

  app.get('/api/subscriptions/usage', requireAuth, (req: AuthedRequest, res) => {
    const store = loadStore();
    const bizId = req.auth!.businessId;
    const sub = ensureBusinessSubscription(store, bizId);
    const plan = getPlanDef(store, sub.planCode);
    const usage = {
      invoices: { used: store.invoices.filter((x) => x.businessId === bizId).length, limit: plan.limits.maxInvoices },
      customers: { used: store.customers.filter((x) => x.businessId === bizId).length, limit: plan.limits.maxCustomers },
      products: { used: store.products.filter((x) => x.businessId === bizId).length, limit: plan.limits.maxProducts },
      employees: {
        used: store.employees.filter((x) => x.businessId === bizId && x.status !== 'revoked').length,
        limit: plan.limits.maxEmployees,
      },
      branches: {
        used: store.branches.filter((x) => x.businessId === bizId && x.status === 'active').length,
        limit: plan.limits.maxBranches,
      },
      aiCalls: { used: sub.aiCallsUsedThisMonth, limit: plan.limits.maxAiCallsPerMonth },
    };
    res.json({ ok: true, data: { planCode: plan.code, planName: plan.name, usageMonth: sub.usageMonth, usage } });
  });

  app.post('/api/subscriptions/change-plan', requireAuth, (req: AuthedRequest, res) => {
    const schema = z.object({
      planCode: z.enum(['free', 'starter', 'professional', 'business', 'enterprise']),
      billingCycle: z.enum(['monthly', 'annual']).default('monthly'),
      paymentReference: z.string().trim().max(120).optional().default(''),
      startTrial: z.boolean().optional().default(false),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return handleValidationError(res, parsed.error);
    const store = loadStore();
    const bizId = req.auth!.businessId;
    const sub = ensureBusinessSubscription(store, bizId);
    const targetPlan = getPlanDef(store, parsed.data.planCode as PlanCode);
    const price =
      parsed.data.billingCycle === 'annual' ? targetPlan.annualPriceInr : targetPlan.monthlyPriceInr;
    const ts = nowIso();

    if (price > 0 && !parsed.data.startTrial) {
      // Paid plan activation requires a verified succeeded gateway payment reference OR trial request
      const verifiedOrder = parsed.data.paymentReference
        ? store.gatewayOrders.find(
            (o) =>
              o.businessId === bizId &&
              o.status === 'succeeded' &&
              o.reconciled &&
              (o.providerPaymentId === parsed.data.paymentReference || o.id === parsed.data.paymentReference)
          )
        : undefined;
      if (!verifiedOrder) {
        sub.billingHistory.unshift({
          id: generateId('sbe'),
          planCode: targetPlan.code,
          billingCycle: parsed.data.billingCycle,
          amount: price,
          currency: 'INR',
          status: 'pending_payment',
          paymentReference: parsed.data.paymentReference || 'awaiting_verified_payment',
          isTestMode: true,
          createdAt: ts,
        });
        saveStore(store);
        res.status(402).json({
          ok: false,
          error: `Paid plan "${targetPlan.name}" requires a verified payment reference or start a 14-day free trial.`,
        });
        return;
      }
      sub.status = 'active';
      sub.trialEndsAt = null;
      sub.billingHistory.unshift({
        id: generateId('sbe'),
        planCode: targetPlan.code,
        billingCycle: parsed.data.billingCycle,
        amount: price,
        currency: 'INR',
        status: 'paid',
        paymentReference: verifiedOrder.providerPaymentId || verifiedOrder.id,
        isTestMode: verifiedOrder.isTestMode,
        createdAt: ts,
      });
    } else if (parsed.data.startTrial && price > 0) {
      const trialEnd = new Date(Date.now() + 14 * 86_400_000).toISOString();
      sub.status = 'trialing';
      sub.trialEndsAt = trialEnd;
      sub.billingHistory.unshift({
        id: generateId('sbe'),
        planCode: targetPlan.code,
        billingCycle: parsed.data.billingCycle,
        amount: 0,
        currency: 'INR',
        status: 'trial',
        paymentReference: '14_day_trial',
        isTestMode: true,
        createdAt: ts,
      });
    } else {
      sub.status = 'active';
      sub.trialEndsAt = null;
      sub.billingHistory.unshift({
        id: generateId('sbe'),
        planCode: targetPlan.code,
        billingCycle: parsed.data.billingCycle,
        amount: 0,
        currency: 'INR',
        status: 'paid',
        paymentReference: 'free_tier',
        isTestMode: false,
        createdAt: ts,
      });
    }

    sub.planCode = targetPlan.code;
    sub.billingCycle = parsed.data.billingCycle;
    sub.cancelAtPeriodEnd = false;
    sub.currentPeriodStart = ts;
    sub.currentPeriodEnd = new Date(
      Date.now() + (parsed.data.billingCycle === 'annual' ? 365 : 30) * 86_400_000
    ).toISOString();
    sub.updatedAt = ts;

    appendAudit(
      store,
      bizId,
      req.auth!.user.id,
      'subscription.change_plan',
      'subscription',
      sub.id,
      `Changed subscription to ${targetPlan.name} (${sub.billingCycle}, ${sub.status})`
    );
    saveStore(store);
    res.json({ ok: true, data: { subscription: sub, plan: targetPlan } });
  });

  app.post('/api/subscriptions/cancel', requireAuth, (req: AuthedRequest, res) => {
    const store = loadStore();
    const bizId = req.auth!.businessId;
    const sub = ensureBusinessSubscription(store, bizId);
    sub.cancelAtPeriodEnd = true;
    sub.status = 'cancelled';
    sub.updatedAt = nowIso();
    appendAudit(
      store,
      bizId,
      req.auth!.user.id,
      'subscription.cancel',
      'subscription',
      sub.id,
      'Cancelled subscription renewal'
    );
    saveStore(store);
    res.json({ ok: true, data: sub });
  });

  // =====================================
  // PHASE 8 — SUPER ADMIN DASHBOARD
  // =====================================

  app.get('/api/admin/overview', requireAuth, requireSuperAdmin, (_req, res) => {
    const store = loadStore();
    const totalBusinesses = store.businesses.length;
    const activeBusinesses = store.businesses.filter((b) => b.status !== 'suspended').length;
    const suspendedBusinesses = totalBusinesses - activeBusinesses;
    const planDistribution: Record<string, number> = {};
    for (const biz of store.businesses) {
      const sub = store.subscriptions.find((s) => s.businessId === biz.id);
      const code = sub?.planCode || 'free';
      planDistribution[code] = (planDistribution[code] || 0) + 1;
    }
    res.json({
      ok: true,
      data: {
        totalBusinesses,
        activeBusinesses,
        suspendedBusinesses,
        totalUsers: store.users.length,
        totalInvoicesAggregate: store.invoices.length,
        totalAiCallsThisMonth: store.subscriptions.reduce((a, s) => a + s.aiCallsUsedThisMonth, 0),
        openSupportTickets: store.supportTickets.filter((t) => t.status === 'open' || t.status === 'in_progress').length,
        planDistribution,
        recentAuditLogs: store.auditLogs
          .filter((a) => a.action.startsWith('admin.'))
          .slice(0, 25)
          .map((a) => ({
            id: a.id,
            action: a.action,
            summary: a.summary,
            entityId: a.entityId,
            createdAt: a.createdAt,
          })),
      },
    });
  });

  // Returns ONLY workspace-level metadata & aggregate counts — never private customer PII/records
  app.get('/api/admin/businesses', requireAuth, requireSuperAdmin, (_req, res) => {
    const store = loadStore();
    const list = store.businesses.map((biz) => {
      const sub = store.subscriptions.find((s) => s.businessId === biz.id);
      return {
        id: biz.id,
        businessName: biz.businessName,
        category: biz.category,
        city: biz.city,
        currency: biz.currency,
        status: biz.status || 'active',
        suspendedReason: biz.suspendedReason || '',
        planCode: sub?.planCode || 'free',
        subscriptionStatus: sub?.status || 'active',
        invoiceCount: store.invoices.filter((i) => i.businessId === biz.id).length,
        productCount: store.products.filter((p) => p.businessId === biz.id).length,
        aiCallsUsed: sub?.aiCallsUsedThisMonth || 0,
        createdAt: biz.createdAt,
      };
    });
    res.json({ ok: true, data: list });
  });

  app.put('/api/admin/businesses/:id/status', requireAuth, requireSuperAdmin, sensitiveLimiter, (req: AuthedRequest, res) => {
    const schema = z.object({
      status: z.enum(['active', 'suspended']),
      reason: z.string().trim().max(300).optional().default(''),
      confirmed: z.literal(true),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return handleValidationError(res, parsed.error);
    const store = loadStore();
    const biz = store.businesses.find((b) => b.id === req.params.id);
    if (!biz) {
      res.status(404).json({ ok: false, error: 'Business workspace not found.' });
      return;
    }
    biz.status = parsed.data.status;
    biz.suspendedReason = parsed.data.status === 'suspended' ? parsed.data.reason : '';
    biz.updatedAt = nowIso();
    const sub = ensureBusinessSubscription(store, biz.id);
    sub.status = parsed.data.status === 'suspended' ? 'suspended' : 'active';
    sub.updatedAt = nowIso();
    appendAudit(
      store,
      biz.id,
      req.auth!.user.id,
      `admin.business_${parsed.data.status}`,
      'business',
      biz.id,
      `Super Admin set workspace ${biz.businessName} to ${parsed.data.status}${parsed.data.reason ? `: ${parsed.data.reason}` : ''}`
    );
    saveStore(store);
    res.json({ ok: true, data: { id: biz.id, status: biz.status, suspendedReason: biz.suspendedReason } });
  });

  app.put('/api/admin/businesses/:id/plan', requireAuth, requireSuperAdmin, (req: AuthedRequest, res) => {
    const schema = z.object({
      planCode: z.enum(['free', 'starter', 'professional', 'business', 'enterprise']),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return handleValidationError(res, parsed.error);
    const store = loadStore();
    const biz = store.businesses.find((b) => b.id === req.params.id);
    if (!biz) {
      res.status(404).json({ ok: false, error: 'Business workspace not found.' });
      return;
    }
    const sub = ensureBusinessSubscription(store, biz.id);
    sub.planCode = parsed.data.planCode;
    sub.status = 'active';
    sub.updatedAt = nowIso();
    appendAudit(
      store,
      biz.id,
      req.auth!.user.id,
      'admin.plan_override',
      'subscription',
      sub.id,
      `Super Admin assigned plan ${parsed.data.planCode} to ${biz.businessName}`
    );
    saveStore(store);
    res.json({ ok: true, data: sub });
  });

  app.get('/api/admin/plans', requireAuth, requireSuperAdmin, (_req, res) => {
    const store = loadStore();
    res.json({ ok: true, data: getPlanCatalog(store) });
  });

  app.put('/api/admin/plans/:code', requireAuth, requireSuperAdmin, (req: AuthedRequest, res) => {
    const schema = z.object({
      monthlyPriceInr: z.number().finite().min(0).max(1_000_000).optional(),
      annualPriceInr: z.number().finite().min(0).max(10_000_000).optional(),
      isActive: z.boolean().optional(),
      maxInvoices: z.number().int().positive().max(1_000_000).optional(),
      maxAiCallsPerMonth: z.number().int().positive().max(1_000_000).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return handleValidationError(res, parsed.error);
    const store = loadStore();
    const catalog = getPlanCatalog(store);
    const plan = catalog.find((p) => p.code === req.params.code);
    if (!plan) {
      res.status(404).json({ ok: false, error: 'Plan not found.' });
      return;
    }
    if (parsed.data.monthlyPriceInr !== undefined) plan.monthlyPriceInr = parsed.data.monthlyPriceInr;
    if (parsed.data.annualPriceInr !== undefined) plan.annualPriceInr = parsed.data.annualPriceInr;
    if (parsed.data.isActive !== undefined) plan.isActive = parsed.data.isActive;
    if (parsed.data.maxInvoices !== undefined) plan.limits.maxInvoices = parsed.data.maxInvoices;
    if (parsed.data.maxAiCallsPerMonth !== undefined) plan.limits.maxAiCallsPerMonth = parsed.data.maxAiCallsPerMonth;
    appendAudit(store, req.auth!.businessId, req.auth!.user.id, 'admin.plan_update', 'plan', plan.code, `Updated plan ${plan.name}`);
    saveStore(store);
    res.json({ ok: true, data: plan });
  });

  app.get('/api/admin/support-tickets', requireAuth, requireSuperAdmin, (_req, res) => {
    const store = loadStore();
    res.json({ ok: true, data: store.supportTickets.slice(0, 200) });
  });

  app.put('/api/admin/support-tickets/:id', requireAuth, requireSuperAdmin, (req: AuthedRequest, res) => {
    const schema = z.object({
      status: z.enum(['open', 'in_progress', 'resolved', 'closed']),
      adminReply: z.string().trim().max(2000).optional().default(''),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return handleValidationError(res, parsed.error);
    const store = loadStore();
    const ticket = store.supportTickets.find((t) => t.id === req.params.id);
    if (!ticket) {
      res.status(404).json({ ok: false, error: 'Ticket not found.' });
      return;
    }
    ticket.status = parsed.data.status;
    if (parsed.data.adminReply) ticket.adminReply = parsed.data.adminReply;
    ticket.updatedAt = nowIso();
    appendAudit(store, ticket.businessId, req.auth!.user.id, 'admin.ticket_update', 'ticket', ticket.id, `Updated support ticket ${ticket.id} to ${ticket.status}`);
    saveStore(store);
    res.json({ ok: true, data: ticket });
  });

  // =====================================
  // PHASE 9 — ADVANCED AI BI INSIGHTS
  // =====================================

  app.get('/api/ai-bi/insights', requireAuth, (req: AuthedRequest, res) => {
    const store = loadStore();
    const bizId = req.auth!.businessId;
    const monthly = computeMonthlyAggregates(store, bizId);
    const activeMonths = monthly.filter((m) => m.revenue > 0 || m.invoiced > 0 || m.expenses > 0);
    const avgRevenue =
      activeMonths.length > 0
        ? roundMoney(activeMonths.reduce((a, m) => a + m.revenue, 0) / activeMonths.length)
        : 0;
    const avgExpenses =
      activeMonths.length > 0
        ? roundMoney(activeMonths.reduce((a, m) => a + m.expenses, 0) / activeMonths.length)
        : 0;
    const lastTwo = monthly.slice(-2);
    const growthFactor =
      lastTwo.length === 2 && lastTwo[0].revenue > 0
        ? Math.max(0.75, Math.min(1.35, lastTwo[1].revenue / lastTwo[0].revenue))
        : 1;
    const salesForecastNextMonth = roundMoney(avgRevenue * growthFactor);
    const projectedExpensesNextMonth = roundMoney(avgExpenses);
    const projectedCashFlowNextMonth = roundMoney(salesForecastNextMonth - projectedExpensesNextMonth);

    const customers = store.customers.filter((c) => c.businessId === bizId);
    const repeatCustomers = customers.filter((c) => c.invoiceCount >= 2).length;
    const retentionRatePercent =
      customers.length > 0 ? Math.round((repeatCustomers / customers.length) * 100) : 0;

    const products = store.products.filter((p) => p.businessId === bizId);
    const inventoryDemand = products
      .map((p) => {
        const soldLast90 = store.invoices
          .filter((i) => i.businessId === bizId && i.status !== 'draft' && i.status !== 'cancelled')
          .flatMap((i) => i.items)
          .filter((it) => it.productId === p.id)
          .reduce((a, it) => a + it.quantity, 0);
        const monthlyDemand = roundMoney(soldLast90 / 3);
        const suggestedReorder = Math.max(0, Math.ceil(monthlyDemand * 1.5 - p.stockQuantity));
        return {
          productId: p.id,
          name: p.name,
          currentStock: p.stockQuantity,
          minStockLevel: p.minStockLevel,
          estimatedMonthlyDemand: monthlyDemand,
          suggestedReorder,
          priority:
            p.stockQuantity <= p.minStockLevel
              ? ('high' as const)
              : suggestedReorder > 0
                ? ('medium' as const)
                : ('low' as const),
        };
      })
      .sort((a, b) => b.suggestedReorder - a.suggestedReorder)
      .slice(0, 12);

    const expenseByCat = new Map<string, number>();
    for (const exp of store.expenses) {
      if (exp.businessId !== bizId || exp.recordType !== 'expense') continue;
      expenseByCat.set(exp.category, roundMoney((expenseByCat.get(exp.category) || 0) + exp.amount));
    }

    const reports = store.aiInsightsReports.filter((r) => r.businessId === bizId).slice(0, 10);

    res.json({
      ok: true,
      data: {
        isEstimate: true,
        insufficientData: activeMonths.length < 2,
        aiConfigured: isGeminiConfigured(),
        forecast: {
          salesForecastNextMonth,
          projectedExpensesNextMonth,
          projectedCashFlowNextMonth,
          retentionRatePercent,
          totalCustomers: customers.length,
          repeatCustomers,
        },
        monthlySeries: [
          ...monthly,
          {
            month: 'Next (Est.)',
            revenue: salesForecastNextMonth,
            invoiced: salesForecastNextMonth,
            expenses: projectedExpensesNextMonth,
          },
        ],
        expenseBreakdown: Array.from(expenseByCat.entries()).map(([category, amount]) => ({
          category,
          amount,
        })),
        inventoryDemand,
        reports,
      },
    });
  });

  app.post('/api/ai-bi/generate', requireAuth, aiLimiter, async (req: AuthedRequest, res) => {
    const schema = z.object({
      language: z.enum(['en', 'te', 'hi']).optional(),
      useGemini: z.boolean().optional().default(true),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return handleValidationError(res, parsed.error);
    const store = loadStore();
    const bizId = req.auth!.businessId;
    const limit = checkSubscriptionLimit(store, bizId, 'ai');
    if (!limit.allowed) {
      res.status(403).json({ ok: false, error: limit.error });
      return;
    }

    const biz = store.businesses.find((b) => b.id === bizId);
    const lang: Language = parsed.data.language || req.auth!.user.preferredLanguage;
    const monthly = computeMonthlyAggregates(store, bizId);
    const activeMonths = monthly.filter((m) => m.revenue > 0 || m.expenses > 0);
    const avgRev = activeMonths.length > 0 ? roundMoney(activeMonths.reduce((a, m) => a + m.revenue, 0) / activeMonths.length) : 0;
    const avgExp = activeMonths.length > 0 ? roundMoney(activeMonths.reduce((a, m) => a + m.expenses, 0) / activeMonths.length) : 0;
    const customers = store.customers.filter((c) => c.businessId === bizId);
    const retention = customers.length > 0 ? Math.round((customers.filter((c) => c.invoiceCount >= 2).length / customers.length) * 100) : 0;
    const lowStockCount = store.products.filter((p) => p.businessId === bizId && p.stockQuantity <= p.minStockLevel).length;
    const overdueCount = store.invoices.filter((i) => i.businessId === bizId && deriveInvoiceStatus(i) === 'overdue').length;

    let summary = `Based on ${activeMonths.length} active month(s), estimated next-month revenue is ${avgRev.toFixed(2)} against projected expenses of ${avgExp.toFixed(2)} (projected cash flow: ${(avgRev - avgExp).toFixed(2)}). Repeat customer retention is ${retention}%.`;
    let recommendations = [
      lowStockCount > 0
        ? `Review ${lowStockCount} low-stock product(s) to prevent stockouts.`
        : 'Inventory levels are currently healthy relative to minimum thresholds.',
      overdueCount > 0
        ? `Follow up on ${overdueCount} overdue invoice(s) to improve cash flow.`
        : 'No overdue invoices detected in this workspace.',
      'Continue recording daily invoices and expenses to sharpen next-month statistical estimates.',
    ];
    let assumptionsNote = 'Statistical baseline estimate computed from workspace aggregates only. Forecasts are not financial guarantees.';
    let source: AiInsightReport['source'] = 'statistical_estimate';

    if (parsed.data.useGemini && isGeminiConfigured()) {
      try {
        const aiOut = await generateAiInsightsWithGemini({
          language: lang,
          businessName: biz?.businessName || 'Workspace',
          aggregates: {
            currency: biz?.currency || 'INR',
            activeMonthsCount: activeMonths.length,
            monthly,
            estimatedNextMonthRevenue: avgRev,
            estimatedNextMonthExpenses: avgExp,
            retentionRatePercent: retention,
            lowStockCount,
            overdueInvoiceCount: overdueCount,
          },
        });
        summary = aiOut.summary;
        recommendations = aiOut.recommendations;
        assumptionsNote = aiOut.assumptionsNote;
        source = 'gemini_with_estimates';
        incrementAiUsage(store, bizId);
      } catch (err) {
        res.status(502).json({
          ok: false,
          error: err instanceof Error ? err.message : 'Unable to generate AI insight report right now.',
        });
        return;
      }
    }

    const report: AiInsightReport = {
      id: generateId('air'),
      businessId: bizId,
      language: lang,
      source,
      salesForecastNextMonth: avgRev,
      projectedExpensesNextMonth: avgExp,
      projectedCashFlowNextMonth: roundMoney(avgRev - avgExp),
      retentionRatePercent: retention,
      summary,
      recommendations,
      assumptionsNote,
      insufficientData: activeMonths.length < 2,
      createdBy: req.auth!.user.id,
      createdAt: nowIso(),
    };
    store.aiInsightsReports.unshift(report);
    saveStore(store);
    res.status(201).json({ ok: true, data: report });
  });

  // =====================================
  // PHASE 10 — ADVANCED OPERATIONS
  // =====================================

  // Branches
  app.get('/api/branches', requireAuth, (req: AuthedRequest, res) => {
    const store = loadStore();
    ensureDefaultBranch(store, req.auth!.businessId);
    saveStore(store);
    res.json({ ok: true, data: store.branches.filter((b) => b.businessId === req.auth!.businessId) });
  });

  app.get('/api/branches/comparison', requireAuth, (req: AuthedRequest, res) => {
    const store = loadStore();
    const bizId = req.auth!.businessId;
    const branches = store.branches.filter((b) => b.businessId === bizId);
    const comparison = branches.map((b) => {
      const purchases = store.purchases.filter((p) => p.businessId === bizId && p.branchId === b.id);
      const staffCount = store.employees.filter(
        (e) => e.businessId === bizId && e.branchId === b.id && e.status !== 'revoked'
      ).length;
      return {
        branchId: b.id,
        name: b.name,
        code: b.code,
        city: b.city,
        status: b.status,
        staffCount,
        purchaseOrders: purchases.length,
        purchaseSpend: roundMoney(purchases.reduce((a, p) => a + p.total, 0)),
      };
    });
    res.json({ ok: true, data: comparison });
  });

  app.post('/api/branches', requireAuth, (req: AuthedRequest, res) => {
    const schema = z.object({
      name: z.string().trim().min(2).max(120),
      code: z.string().trim().min(2).max(20),
      city: z.string().trim().max(100).optional().default(''),
      address: z.string().trim().max(240).optional().default(''),
      phone: z.string().trim().max(40).optional().default(''),
      managerName: z.string().trim().max(100).optional().default(''),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return handleValidationError(res, parsed.error);
    const store = loadStore();
    const bizId = req.auth!.businessId;
    ensureDefaultBranch(store, bizId);
    const limit = checkSubscriptionLimit(store, bizId, 'branches');
    if (!limit.allowed) {
      res.status(403).json({ ok: false, error: limit.error });
      return;
    }
    const ts = nowIso();
    const branch = {
      id: generateId('brn'),
      businessId: bizId,
      ...parsed.data,
      code: parsed.data.code.toUpperCase(),
      isDefault: false,
      status: 'active' as const,
      createdAt: ts,
      updatedAt: ts,
    };
    store.branches.push(branch);
    appendAudit(store, bizId, req.auth!.user.id, 'branch.create', 'branch', branch.id, `Added branch ${branch.name}`);
    saveStore(store);
    res.status(201).json({ ok: true, data: branch });
  });

  // Employees & RBAC
  app.get('/api/employees', requireAuth, (req: AuthedRequest, res) => {
    const store = loadStore();
    res.json({
      ok: true,
      data: store.employees.filter((e) => e.businessId === req.auth!.businessId),
      roles: STAFF_ROLE_PERMISSIONS,
    });
  });

  app.post('/api/employees', requireAuth, (req: AuthedRequest, res) => {
    const schema = z.object({
      name: z.string().trim().min(2).max(120),
      email: z.string().trim().email().max(180),
      phone: z.string().trim().max(40).optional().default(''),
      role: z.enum(['owner', 'admin', 'manager', 'accountant', 'sales_staff', 'inventory_staff', 'viewer']),
      branchId: z.string().optional().default(''),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return handleValidationError(res, parsed.error);
    const store = loadStore();
    const bizId = req.auth!.businessId;
    const limit = checkSubscriptionLimit(store, bizId, 'employees');
    if (!limit.allowed) {
      res.status(403).json({ ok: false, error: limit.error });
      return;
    }
    const defBranch = ensureDefaultBranch(store, bizId);
    const targetBranchId =
      parsed.data.branchId && store.branches.some((b) => b.id === parsed.data.branchId && b.businessId === bizId)
        ? parsed.data.branchId
        : defBranch.id;
    const ts = nowIso();
    const emp = {
      id: generateId('emp'),
      businessId: bizId,
      name: parsed.data.name,
      email: parsed.data.email.toLowerCase(),
      phone: parsed.data.phone,
      role: parsed.data.role as StaffRole,
      branchId: targetBranchId,
      permissions: STAFF_ROLE_PERMISSIONS[parsed.data.role as StaffRole],
      status: 'invited' as const,
      invitedBy: req.auth!.user.id,
      createdAt: ts,
      updatedAt: ts,
    };
    store.employees.unshift(emp);
    appendAudit(store, bizId, req.auth!.user.id, 'employee.invite', 'employee', emp.id, `Invited ${emp.name} (${emp.role})`);
    saveStore(store);
    res.status(201).json({ ok: true, data: emp });
  });

  app.post('/api/employees/:id/revoke', requireAuth, (req: AuthedRequest, res) => {
    const store = loadStore();
    const emp = store.employees.find((e) => e.id === req.params.id && e.businessId === req.auth!.businessId);
    if (!emp) {
      res.status(404).json({ ok: false, error: 'Team member not found.' });
      return;
    }
    emp.status = 'revoked';
    emp.updatedAt = nowIso();
    appendAudit(store, req.auth!.businessId, req.auth!.user.id, 'employee.revoke', 'employee', emp.id, `Revoked access for ${emp.name}`);
    saveStore(store);
    res.json({ ok: true, data: emp });
  });

  // Suppliers
  app.get('/api/suppliers', requireAuth, (req: AuthedRequest, res) => {
    const store = loadStore();
    res.json({ ok: true, data: store.suppliers.filter((s) => s.businessId === req.auth!.businessId) });
  });

  app.post('/api/suppliers', requireAuth, (req: AuthedRequest, res) => {
    const schema = z.object({
      name: z.string().trim().min(2).max(150),
      contactName: z.string().trim().max(120).optional().default(''),
      email: z.string().trim().max(180).optional().default(''),
      phone: z.string().trim().max(40).optional().default(''),
      address: z.string().trim().max(240).optional().default(''),
      gstNumber: z.string().trim().max(40).optional().default(''),
      notes: z.string().trim().max(500).optional().default(''),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return handleValidationError(res, parsed.error);
    const store = loadStore();
    const ts = nowIso();
    const supplier = {
      id: generateId('sup'),
      businessId: req.auth!.businessId,
      ...parsed.data,
      outstandingBalance: 0,
      totalPurchased: 0,
      totalPaid: 0,
      createdAt: ts,
      updatedAt: ts,
    };
    store.suppliers.unshift(supplier);
    saveStore(store);
    res.status(201).json({ ok: true, data: supplier });
  });

  // Purchases (order -> receive stock atomically -> return -> pay)
  app.get('/api/purchases', requireAuth, (req: AuthedRequest, res) => {
    const store = loadStore();
    res.json({ ok: true, data: store.purchases.filter((p) => p.businessId === req.auth!.businessId) });
  });

  app.post('/api/purchases', requireAuth, (req: AuthedRequest, res) => {
    const schema = z.object({
      supplierId: z.string().min(1),
      branchId: z.string().optional().default(''),
      purchaseDate: isoDateSchema,
      items: z
        .array(
          z.object({
            productId: z.string().nullable().optional().default(null),
            name: z.string().trim().min(1).max(150),
            quantity: z.number().finite().positive().max(100_000),
            unitCost: z.number().finite().min(0).max(100_000_000),
            taxRate: z.number().finite().min(0).max(50).optional().default(0),
          })
        )
        .min(1)
        .max(100),
      notes: z.string().trim().max(500).optional().default(''),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return handleValidationError(res, parsed.error);
    const store = loadStore();
    const bizId = req.auth!.businessId;
    const supplier = store.suppliers.find((s) => s.id === parsed.data.supplierId && s.businessId === bizId);
    if (!supplier) {
      res.status(404).json({ ok: false, error: 'Supplier not found.' });
      return;
    }
    const defBranch = ensureDefaultBranch(store, bizId);
    const branchId =
      parsed.data.branchId && store.branches.some((b) => b.id === parsed.data.branchId && b.businessId === bizId)
        ? parsed.data.branchId
        : defBranch.id;

    let subtotal = 0;
    let taxTotal = 0;
    for (const it of parsed.data.items) {
      const lineSub = roundMoney(it.quantity * it.unitCost);
      const lineTax = roundMoney((lineSub * it.taxRate) / 100);
      subtotal = roundMoney(subtotal + lineSub);
      taxTotal = roundMoney(taxTotal + lineTax);
    }
    const total = roundMoney(subtotal + taxTotal);
    const seq = store.purchases.filter((p) => p.businessId === bizId).length + 1;
    const ts = nowIso();
    const po: PurchaseOrder = {
      id: generateId('po'),
      businessId: bizId,
      purchaseNumber: `PO-${String(seq).padStart(4, '0')}`,
      supplierId: supplier.id,
      supplierName: supplier.name,
      branchId,
      purchaseDate: parsed.data.purchaseDate,
      items: parsed.data.items,
      subtotal,
      taxTotal,
      total,
      amountPaid: 0,
      balanceDue: total,
      status: 'ordered',
      paymentMethod: null,
      inventoryUpdated: false,
      notes: parsed.data.notes,
      createdBy: req.auth!.user.id,
      createdAt: ts,
      updatedAt: ts,
    };
    store.purchases.unshift(po);
    supplier.totalPurchased = roundMoney(supplier.totalPurchased + total);
    supplier.outstandingBalance = roundMoney(Math.max(0, supplier.totalPurchased - supplier.totalPaid));
    supplier.updatedAt = ts;
    appendAudit(store, bizId, req.auth!.user.id, 'purchase.create', 'purchase', po.id, `Created ${po.purchaseNumber} (${total.toFixed(2)})`);
    saveStore(store);
    res.status(201).json({ ok: true, data: po });
  });

  app.post('/api/purchases/:id/receive', requireAuth, (req: AuthedRequest, res) => {
    const store = loadStore();
    const bizId = req.auth!.businessId;
    const po = store.purchases.find((p) => p.id === req.params.id && p.businessId === bizId);
    if (!po) {
      res.status(404).json({ ok: false, error: 'Purchase order not found.' });
      return;
    }
    if (po.inventoryUpdated || po.status === 'cancelled' || po.status === 'returned') {
      res.status(400).json({ ok: false, error: 'This purchase order has already been received or closed.' });
      return;
    }
    const ts = nowIso();
    for (const item of po.items) {
      if (!item.productId) continue;
      const prod = store.products.find((p) => p.id === item.productId && p.businessId === bizId);
      if (!prod) continue;
      const prev = prod.stockQuantity;
      prod.stockQuantity = roundMoney(prev + item.quantity);
      prod.updatedAt = ts;
      store.inventoryTransactions.unshift({
        id: generateId('itx'),
        businessId: bizId,
        productId: prod.id,
        productName: prod.name,
        type: 'stock_in',
        quantity: item.quantity,
        previousStock: prev,
        newStock: prod.stockQuantity,
        referenceId: po.id,
        referenceLabel: po.purchaseNumber,
        notes: `Received from supplier ${po.supplierName}`,
        createdBy: req.auth!.user.id,
        createdAt: ts,
      });
    }
    po.inventoryUpdated = true;
    po.status = po.balanceDue <= 0 ? 'paid' : po.amountPaid > 0 ? 'partial' : 'received';
    po.updatedAt = ts;
    appendAudit(store, bizId, req.auth!.user.id, 'purchase.receive', 'purchase', po.id, `Received stock for ${po.purchaseNumber}`);
    saveStore(store);
    res.json({ ok: true, data: po });
  });

  app.post('/api/purchases/:id/pay', requireAuth, (req: AuthedRequest, res) => {
    const schema = z.object({
      amount: z.number().finite().positive(),
      method: z.enum(['cash', 'upi', 'card', 'bank_transfer', 'cheque', 'other']),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return handleValidationError(res, parsed.error);
    const store = loadStore();
    const bizId = req.auth!.businessId;
    const po = store.purchases.find((p) => p.id === req.params.id && p.businessId === bizId);
    if (!po) {
      res.status(404).json({ ok: false, error: 'Purchase order not found.' });
      return;
    }
    if (po.status === 'cancelled' || po.status === 'returned') {
      res.status(400).json({ ok: false, error: 'Cannot record payment for a cancelled or returned purchase order.' });
      return;
    }
    if (parsed.data.amount > po.balanceDue + 0.01) {
      res.status(400).json({ ok: false, error: `Amount exceeds balance due (${po.balanceDue.toFixed(2)}).` });
      return;
    }
    const payAmt = roundMoney(Math.min(parsed.data.amount, po.balanceDue));
    po.amountPaid = roundMoney(po.amountPaid + payAmt);
    po.balanceDue = roundMoney(Math.max(0, po.total - po.amountPaid));
    po.paymentMethod = parsed.data.method as PaymentMethod;
    po.status = po.balanceDue <= 0 ? 'paid' : 'partial';
    po.updatedAt = nowIso();
    const supplier = store.suppliers.find((s) => s.id === po.supplierId && s.businessId === bizId);
    if (supplier) {
      supplier.totalPaid = roundMoney(supplier.totalPaid + payAmt);
      supplier.outstandingBalance = roundMoney(Math.max(0, supplier.totalPurchased - supplier.totalPaid));
      supplier.updatedAt = nowIso();
    }
    saveStore(store);
    res.json({ ok: true, data: po });
  });

  app.post('/api/purchases/:id/return', requireAuth, (req: AuthedRequest, res) => {
    const store = loadStore();
    const bizId = req.auth!.businessId;
    const po = store.purchases.find((p) => p.id === req.params.id && p.businessId === bizId);
    if (!po) {
      res.status(404).json({ ok: false, error: 'Purchase order not found.' });
      return;
    }
    if (po.status === 'returned') {
      res.status(400).json({ ok: false, error: 'Already marked returned.' });
      return;
    }
    const ts = nowIso();
    if (po.inventoryUpdated) {
      for (const item of po.items) {
        if (!item.productId) continue;
        const prod = store.products.find((p) => p.id === item.productId && p.businessId === bizId);
        if (!prod) continue;
        const prev = prod.stockQuantity;
        prod.stockQuantity = roundMoney(Math.max(0, prev - item.quantity));
        prod.updatedAt = ts;
        store.inventoryTransactions.unshift({
          id: generateId('itx'),
          businessId: bizId,
          productId: prod.id,
          productName: prod.name,
          type: 'return',
          quantity: item.quantity,
          previousStock: prev,
          newStock: prod.stockQuantity,
          referenceId: po.id,
          referenceLabel: `${po.purchaseNumber} RETURN`,
          notes: `Returned to supplier ${po.supplierName}`,
          createdBy: req.auth!.user.id,
          createdAt: ts,
        });
      }
      po.inventoryUpdated = false;
    }
    po.status = 'returned';
    po.updatedAt = ts;
    const supplier = store.suppliers.find((s) => s.id === po.supplierId && s.businessId === bizId);
    if (supplier) {
      supplier.totalPurchased = roundMoney(Math.max(0, supplier.totalPurchased - po.total));
      supplier.outstandingBalance = roundMoney(Math.max(0, supplier.totalPurchased - supplier.totalPaid));
      supplier.updatedAt = ts;
    }
    saveStore(store);
    res.json({ ok: true, data: po });
  });

  // Recurring invoices
  app.get('/api/recurring-invoices', requireAuth, (req: AuthedRequest, res) => {
    const store = loadStore();
    res.json({ ok: true, data: store.recurringInvoices.filter((r) => r.businessId === req.auth!.businessId) });
  });

  app.post('/api/recurring-invoices', requireAuth, (req: AuthedRequest, res) => {
    const schema = z.object({
      customerId: z.string().min(1),
      templateName: z.string().trim().min(2).max(120),
      frequency: z.enum(['weekly', 'monthly', 'quarterly', 'annual']),
      nextRunDate: isoDateSchema,
      items: z
        .array(
          z.object({
            productId: z.string().nullable().optional().default(null),
            name: z.string().trim().min(1).max(150),
            quantity: z.number().finite().positive(),
            unitPrice: z.number().finite().min(0),
            taxRate: z.number().finite().min(0).max(50).optional().default(0),
          })
        )
        .min(1),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return handleValidationError(res, parsed.error);
    const store = loadStore();
    const bizId = req.auth!.businessId;
    const customer = store.customers.find((c) => c.id === parsed.data.customerId && c.businessId === bizId);
    if (!customer) {
      res.status(404).json({ ok: false, error: 'Customer not found.' });
      return;
    }
    const estimatedTotal = roundMoney(
      parsed.data.items.reduce((a, it) => a + it.quantity * it.unitPrice * (1 + it.taxRate / 100), 0)
    );
    const ts = nowIso();
    const rule = {
      id: generateId('rec'),
      businessId: bizId,
      customerId: customer.id,
      customerName: customer.name,
      frequency: parsed.data.frequency,
      nextRunDate: parsed.data.nextRunDate,
      templateName: parsed.data.templateName,
      items: parsed.data.items,
      estimatedTotal,
      status: 'active' as const,
      lastGeneratedAt: null,
      createdBy: req.auth!.user.id,
      createdAt: ts,
      updatedAt: ts,
    };
    store.recurringInvoices.unshift(rule);
    saveStore(store);
    res.status(201).json({ ok: true, data: rule });
  });

  // Credit / Debit notes
  app.get('/api/invoice-notes', requireAuth, (req: AuthedRequest, res) => {
    const store = loadStore();
    res.json({ ok: true, data: store.invoiceNotes.filter((n) => n.businessId === req.auth!.businessId) });
  });

  app.post('/api/invoice-notes', requireAuth, (req: AuthedRequest, res) => {
    const schema = z.object({
      noteType: z.enum(['credit_note', 'debit_note']),
      invoiceId: z.string().min(1),
      amount: z.number().finite().positive(),
      taxAmount: z.number().finite().min(0).optional().default(0),
      reason: z.string().trim().min(3).max(400),
      noteDate: isoDateSchema,
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return handleValidationError(res, parsed.error);
    const store = loadStore();
    const bizId = req.auth!.businessId;
    const inv = store.invoices.find((i) => i.id === parsed.data.invoiceId && i.businessId === bizId);
    if (!inv) {
      res.status(404).json({ ok: false, error: 'Invoice not found.' });
      return;
    }
    const seq = store.invoiceNotes.filter((n) => n.businessId === bizId).length + 1;
    const prefix = parsed.data.noteType === 'credit_note' ? 'CN' : 'DN';
    const note = {
      id: generateId('ajn'),
      businessId: bizId,
      noteNumber: `${prefix}-${String(seq).padStart(4, '0')}`,
      noteType: parsed.data.noteType,
      invoiceId: inv.id,
      invoiceNumber: inv.invoiceNumber,
      customerName: inv.customerName,
      amount: roundMoney(parsed.data.amount),
      taxAmount: roundMoney(parsed.data.taxAmount),
      reason: parsed.data.reason,
      noteDate: parsed.data.noteDate,
      createdBy: req.auth!.user.id,
      createdAt: nowIso(),
    };
    store.invoiceNotes.unshift(note);
    saveStore(store);
    res.status(201).json({ ok: true, data: note });
  });

  // GST & Accounting summary report
  app.get('/api/reports/accounting', requireAuth, (req: AuthedRequest, res) => {
    const store = loadStore();
    const bizId = req.auth!.businessId;
    const invoices = store.invoices.filter((i) => i.businessId === bizId && i.status !== 'draft' && i.status !== 'cancelled');
    const purchases = store.purchases.filter((p) => p.businessId === bizId && p.status !== 'cancelled' && p.status !== 'returned');
    const expenses = store.expenses.filter((e) => e.businessId === bizId);
    const notes = store.invoiceNotes.filter((n) => n.businessId === bizId);

    const outputTax = roundMoney(invoices.reduce((a, i) => a + i.taxTotal, 0));
    const outputCgst = roundMoney(invoices.reduce((a, i) => a + i.cgst, 0));
    const outputSgst = roundMoney(invoices.reduce((a, i) => a + i.sgst, 0));
    const inputTax = roundMoney(purchases.reduce((a, p) => a + p.taxTotal, 0));
    const creditTotal = roundMoney(notes.filter((n) => n.noteType === 'credit_note').reduce((a, n) => a + n.amount, 0));
    const debitTotal = roundMoney(notes.filter((n) => n.noteType === 'debit_note').reduce((a, n) => a + n.amount, 0));
    const totalSales = roundMoney(invoices.reduce((a, i) => a + i.total, 0));
    const totalPurchases = roundMoney(purchases.reduce((a, p) => a + p.total, 0));
    const totalExpenses = roundMoney(expenses.filter((e) => e.recordType === 'expense').reduce((a, e) => a + e.amount, 0));
    const additionalIncome = roundMoney(expenses.filter((e) => e.recordType === 'income').reduce((a, e) => a + e.amount, 0));

    res.json({
      ok: true,
      data: {
        salesSubtotal: roundMoney(invoices.reduce((a, i) => a + i.subtotal, 0)),
        totalSales,
        outputTax,
        outputCgst,
        outputSgst,
        totalPurchases,
        inputTax,
        netGstPayable: roundMoney(outputTax - inputTax),
        creditNotesTotal: creditTotal,
        debitNotesTotal: debitTotal,
        totalExpenses,
        additionalIncome,
        estimatedNetProfit: roundMoney(totalSales + additionalIncome - creditTotal + debitTotal - totalPurchases - totalExpenses),
        invoiceCount: invoices.length,
        purchaseCount: purchases.length,
      },
    });
  });

  // =====================================
  // PHASE 12 — INTEGRATIONS & AUTOMATIONS
  // =====================================

  app.get('/api/integrations', requireAuth, (req: AuthedRequest, res) => {
    const store = loadStore();
    const list = ensureIntegrations(store, req.auth!.businessId).map(sanitizeIntegration);
    saveStore(store);
    res.json({ ok: true, data: list });
  });

  app.put('/api/integrations/:key', requireAuth, sensitiveLimiter, (req: AuthedRequest, res) => {
    const schema = z.object({
      enabled: z.boolean(),
      settings: z.record(z.string(), z.string().max(400)).optional().default({}),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return handleValidationError(res, parsed.error);
    const store = loadStore();
    const bizId = req.auth!.businessId;
    const list = ensureIntegrations(store, bizId);
    const item = list.find((i) => i.key === req.params.key);
    if (!item) {
      res.status(404).json({ ok: false, error: 'Integration not found.' });
      return;
    }
    const nonEmptyEntries = Object.entries(parsed.data.settings).filter(([, v]) => v.trim().length > 0);
    if (nonEmptyEntries.length > 0) {
      item.settingsEncrypted = encryptSecret(JSON.stringify(Object.fromEntries(nonEmptyEntries)));
      item.configuredFields = nonEmptyEntries.map(([k]) => k);
    }
    item.enabled = parsed.data.enabled && item.configuredFields.length > 0;
    item.connectionStatus = item.configuredFields.length > 0 ? 'configured_unverified' : 'not_connected';
    item.updatedAt = nowIso();
    appendAudit(store, bizId, req.auth!.user.id, 'integration.update', 'integration', item.id, `Updated ${item.label} (${item.connectionStatus})`);
    saveStore(store);
    res.json({ ok: true, data: sanitizeIntegration(item) });
  });

  app.get('/api/automations', requireAuth, (req: AuthedRequest, res) => {
    const store = loadStore();
    const bizId = req.auth!.businessId;
    const rules = ensureAutomations(store, bizId);
    const runs = store.automationRuns.filter((r) => r.businessId === bizId).slice(0, 50);
    saveStore(store);
    res.json({ ok: true, data: { rules, runs } });
  });

  app.put('/api/automations/:id', requireAuth, (req: AuthedRequest, res) => {
    const schema = z.object({
      enabled: z.boolean().optional(),
      schedule: z.enum(['manual', 'daily', 'weekly', 'monthly']).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return handleValidationError(res, parsed.error);
    const store = loadStore();
    const rule = store.automationRules.find((r) => r.id === req.params.id && r.businessId === req.auth!.businessId);
    if (!rule) {
      res.status(404).json({ ok: false, error: 'Automation rule not found.' });
      return;
    }
    if (parsed.data.enabled !== undefined) rule.enabled = parsed.data.enabled;
    if (parsed.data.schedule) rule.schedule = parsed.data.schedule;
    rule.updatedAt = nowIso();
    saveStore(store);
    res.json({ ok: true, data: rule });
  });

  app.post('/api/automations/:id/run', requireAuth, (req: AuthedRequest, res) => {
    const store = loadStore();
    const bizId = req.auth!.businessId;
    const rule = store.automationRules.find((r) => r.id === req.params.id && r.businessId === bizId);
    if (!rule) {
      res.status(404).json({ ok: false, error: 'Automation rule not found.' });
      return;
    }
    let affectedCount = 0;
    let summary = '';
    const ts = nowIso();
    switch (rule.type) {
      case 'low_stock_alert': {
        const low = store.products.filter((p) => p.businessId === bizId && p.stockQuantity <= p.minStockLevel);
        affectedCount = low.length;
        summary = low.length > 0 ? `Detected ${low.length} low-stock product(s).` : 'All products are above minimum stock.';
        if (low.length > 0) appendNotification(store, bizId, 'low_stock', 'Automation: Low Stock', summary, '/inventory');
        break;
      }
      case 'payment_reminder': {
        const overdue = store.invoices.filter((i) => i.businessId === bizId && deriveInvoiceStatus(i) === 'overdue');
        affectedCount = overdue.length;
        summary = overdue.length > 0 ? `Found ${overdue.length} overdue invoice(s) ready for reminder drafts.` : 'No overdue invoices found.';
        if (overdue.length > 0) appendNotification(store, bizId, 'reminder', 'Automation: Overdue Invoices', summary, '/reminders');
        break;
      }
      case 'recurring_invoice': {
        const today = ts.slice(0, 10);
        const due = store.recurringInvoices.filter((r) => r.businessId === bizId && r.status === 'active' && r.nextRunDate <= today);
        affectedCount = due.length;
        summary = due.length > 0 ? `${due.length} recurring schedule(s) are due for review.` : 'No recurring invoices due today.';
        break;
      }
      default: {
        const invCount = store.invoices.filter((i) => i.businessId === bizId).length;
        affectedCount = invCount;
        summary = `Snapshot prepared across ${invCount} invoice(s). External email/WhatsApp dispatch remains draft-only until verified.`;
        break;
      }
    }
    rule.lastRunAt = ts;
    rule.lastResult = summary;
    rule.updatedAt = ts;
    const runLog = {
      id: generateId('arn'),
      businessId: bizId,
      ruleId: rule.id,
      ruleName: rule.name,
      status: 'completed' as const,
      summary,
      affectedCount,
      executedBy: req.auth!.user.id,
      executedAt: ts,
    };
    store.automationRuns.unshift(runLog);
    if (store.automationRuns.length > 500) store.automationRuns = store.automationRuns.slice(0, 500);
    saveStore(store);
    res.json({ ok: true, data: { rule, runLog } });
  });

  // =====================================
  // PHASE 13 & 14 — PRIVACY, SUPPORT & PUBLIC
  // =====================================

  app.get('/api/privacy/settings', requireAuth, (req: AuthedRequest, res) => {
    const store = loadStore();
    res.json({ ok: true, data: ensurePrivacySettings(store, req.auth!.businessId) });
  });

  app.put('/api/privacy/settings', requireAuth, (req: AuthedRequest, res) => {
    const schema = z.object({
      analyticsConsent: z.boolean(),
      marketingConsent: z.boolean(),
      aiProcessingConsent: z.boolean(),
      dataRetentionDays: z.number().int().min(30).max(3650),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return handleValidationError(res, parsed.error);
    const store = loadStore();
    const privacy = ensurePrivacySettings(store, req.auth!.businessId);
    Object.assign(privacy, parsed.data, { updatedAt: nowIso() });
    appendAudit(store, req.auth!.businessId, req.auth!.user.id, 'privacy.update', 'privacy', req.auth!.businessId, 'Updated DPDP privacy & retention settings');
    saveStore(store);
    res.json({ ok: true, data: privacy });
  });

  app.get('/api/support/tickets', requireAuth, (req: AuthedRequest, res) => {
    const store = loadStore();
    res.json({ ok: true, data: store.supportTickets.filter((t) => t.businessId === req.auth!.businessId) });
  });

  app.post('/api/support/tickets', requireAuth, (req: AuthedRequest, res) => {
    const schema = z.object({
      subject: z.string().trim().min(4).max(160),
      category: z.enum(['technical', 'billing', 'ai', 'account', 'feature']),
      priority: z.enum(['low', 'normal', 'high']).default('normal'),
      message: z.string().trim().min(10).max(2000),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return handleValidationError(res, parsed.error);
    const store = loadStore();
    const ts = nowIso();
    const ticket = {
      id: generateId('tkt'),
      businessId: req.auth!.businessId,
      userId: req.auth!.user.id,
      userName: req.auth!.user.ownerName,
      ...parsed.data,
      status: 'open' as const,
      adminReply: '',
      createdAt: ts,
      updatedAt: ts,
    };
    store.supportTickets.unshift(ticket);
    saveStore(store);
    res.status(201).json({ ok: true, data: ticket });
  });

  // Public unauthenticated endpoints for marketing/pricing/contact pages
  app.get('/api/public/plans', (_req, res) => {
    const store = loadStore();
    res.json({ ok: true, data: getPlanCatalog(store).filter((p) => p.isActive) });
  });

  app.post('/api/public/contact', publicContactLimiter, (req, res) => {
    const schema = z.object({
      name: z.string().trim().min(2).max(120),
      email: z.string().trim().email().max(180),
      company: z.string().trim().max(140).optional().default(''),
      message: z.string().trim().min(10).max(2000),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return handleValidationError(res, parsed.error);
    const store = loadStore();
    const submission = {
      id: generateId('cnt'),
      ...parsed.data,
      createdAt: nowIso(),
    };
    store.publicContacts.unshift(submission);
    if (store.publicContacts.length > 1000) store.publicContacts = store.publicContacts.slice(0, 1000);
    saveStore(store);
    res.status(201).json({ ok: true, data: { id: submission.id, received: true } });
  });
}
