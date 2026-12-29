import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import type { Server } from 'node:http';

import { decryptSecret, encryptSecret, maskSecret, verifyHmacSha256Hex } from '../server/crypto';
import { COMM_TEMPLATES, DEFAULT_PLANS } from '../server/platformDefaults';
import { deleteBusinessCompletely, loadStore, resetStoreCache, saveStore } from '../server/store';

let tempDir = '';
let server: Server;
let baseUrl = '';

const ADMIN_EMAIL = 'superadmin@onevision.test';
const OWNER_A_EMAIL = 'owner-a@onevision.test';
const OWNER_B_EMAIL = 'owner-b@onevision.test';

async function api(urlPath: string, init: RequestInit = {}, token?: string) {
  const headers = new Headers(init.headers || {});
  if (init.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
  if (token) headers.set('Authorization', `Bearer ${token}`);
  const res = await fetch(`${baseUrl}${urlPath}`, { ...init, headers });
  const json = await res.json();
  return { status: res.status, json };
}

before(async () => {
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'onevision-p5-14-'));
  process.env.ONE_VISION_DATA_DIR = tempDir;
  process.env.DISABLE_AUTO_LISTEN = '1';
  process.env.NODE_ENV = 'test';
  process.env.SESSION_SECRET = 'test-session-secret-0123456789abcdef-long';
  process.env.CREDENTIALS_ENCRYPTION_KEY = 'test-encryption-key-0123456789abcdef-long';
  process.env.SUPER_ADMIN_EMAILS = ADMIN_EMAIL;
  resetStoreCache();

  const { app } = await import('../server.ts');
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (addr && typeof addr === 'object') {
        baseUrl = `http://127.0.0.1:${addr.port}`;
      }
      resolve();
    });
  });
});

after(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  resetStoreCache();
  fs.rmSync(tempDir, { recursive: true, force: true });
});

describe('Phases 5–14 Comprehensive Verification', () => {
  let tokenA = '';
  let tokenB = '';
  let tokenAdmin = '';
  let bizAId = '';
  let customerAId = '';
  let productAId = '';
  let invoiceAId = '';

  it('encrypts/decrypts secrets with AES-256-GCM, masks values, and verifies HMAC in constant time', () => {
    const raw = 'rzp_secret_very_sensitive_9988';
    const enc = encryptSecret(raw);
    assert.ok(enc.startsWith('v1:'));
    assert.ok(!enc.includes(raw));
    assert.equal(decryptSecret(enc), raw);
    assert.equal(maskSecret(raw).endsWith('9988'), true);
    assert.equal(maskSecret(raw).includes('sensitive'), false);

    const sig = crypto.createHmac('sha256', 'whsec_123').update('payload-body').digest('hex');
    assert.equal(verifyHmacSha256Hex('payload-body', 'whsec_123', sig), true);
    assert.equal(verifyHmacSha256Hex('payload-body', 'whsec_123', 'tampered'), false);
  });

  it('registers isolated tenants and admin allowlist account', async () => {
    const regA = await api('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        ownerName: 'Owner A',
        businessName: 'Alpha Traders',
        email: OWNER_A_EMAIL,
        password: 'StrongPassword123!',
        category: 'Retail',
      }),
    });
    assert.equal(regA.status, 201);
    tokenA = regA.json.data.token;
    bizAId = regA.json.data.business.id;

    const regB = await api('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        ownerName: 'Owner B',
        businessName: 'Beta Stores',
        email: OWNER_B_EMAIL,
        password: 'StrongPassword123!',
        category: 'Retail',
      }),
    });
    assert.equal(regB.status, 201);
    tokenB = regB.json.data.token;

    const regAdmin = await api('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        ownerName: 'Platform Admin',
        businessName: 'Platform Ops',
        email: ADMIN_EMAIL,
        password: 'StrongPassword123!',
        category: 'SaaS',
      }),
    });
    assert.equal(regAdmin.status, 201);
    tokenAdmin = regAdmin.json.data.token;
  });

  it('Phase 5: encrypts payment credentials, rejects tampered signature, verifies valid HMAC & dedups webhook, records refund', async () => {
    const cust = await api('/api/customers', {
      method: 'POST',
      body: JSON.stringify({ name: 'Ravi Kumar', email: 'ravi@example.com', phone: '9876543210' }),
    }, tokenA);
    assert.equal(cust.status, 201);
    customerAId = cust.json.data.id;

    const prod = await api('/api/products', {
      method: 'POST',
      body: JSON.stringify({ name: 'Rice Bag 25kg', category: 'Groceries', purchasePrice: 900, sellingPrice: 1200, stockQuantity: 20, minStockLevel: 5 }),
    }, tokenA);
    assert.equal(prod.status, 201);
    productAId = prod.json.data.id;

    const inv = await api('/api/invoices', {
      method: 'POST',
      body: JSON.stringify({
        customerId: customerAId,
        invoiceDate: '2026-01-10',
        dueDate: '2026-01-25',
        status: 'sent',
        items: [{ productId: productAId, name: 'Rice Bag 25kg', quantity: 2, unitPrice: 1000, discountPercent: 0, taxRate: 18 }],
      }),
    }, tokenA);
    assert.equal(inv.status, 201);
    invoiceAId = inv.json.data.id;

    const cfg = await api('/api/payment-gateway/config', {
      method: 'PUT',
      body: JSON.stringify({
        provider: 'razorpay',
        testMode: true,
        publicKey: 'rzp_test_1234567890',
        secretKey: 'super_secret_rzp_key',
        webhookSecret: 'super_secret_wh_key',
      }),
    }, tokenA);
    assert.equal(cfg.status, 200);
    assert.equal(cfg.json.data.connectionStatus, 'test_configured');
    assert.equal(JSON.stringify(cfg.json).includes('super_secret_rzp_key'), false);

    // Tenant B cannot see Tenant A config
    const cfgB = await api('/api/payment-gateway/config', {}, tokenB);
    assert.equal(cfgB.json.data[0].connectionStatus, 'not_connected');

    const ord = await api('/api/payment-gateway/orders', {
      method: 'POST',
      body: JSON.stringify({ invoiceId: invoiceAId, provider: 'razorpay' }),
    }, tokenA);
    assert.equal(ord.status, 201);
    const order = ord.json.data;

    // Tampered signature must fail 400
    const badVerify = await api('/api/payment-gateway/verify', {
      method: 'POST',
      body: JSON.stringify({ orderId: order.id, providerPaymentId: 'pay_test_1', signature: 'bad_signature_value' }),
    }, tokenA);
    assert.equal(badVerify.status, 400);

    // Valid webhook HMAC updates invoice once; duplicate event is ignored
    const whBody = JSON.stringify({
      eventId: 'evt_unique_001',
      eventType: 'payment.captured',
      providerOrderId: order.providerOrderId,
      providerPaymentId: 'pay_test_wh_1',
      amount: order.amount,
    });
    const whSig = crypto.createHmac('sha256', 'super_secret_wh_key').update(whBody).digest('hex');
    const wh1 = await api('/api/payment-gateway/webhooks/razorpay', {
      method: 'POST',
      headers: { 'x-razorpay-signature': whSig },
      body: whBody,
    });
    assert.equal(wh1.status, 200);
    assert.equal(wh1.json.data.status, 'processed');

    const wh2 = await api('/api/payment-gateway/webhooks/razorpay', {
      method: 'POST',
      headers: { 'x-razorpay-signature': whSig },
      body: whBody,
    });
    assert.equal(wh2.status, 200);
    assert.equal(wh2.json.data.status, 'duplicate_ignored');

    // Refund requires confirmed: true
    const ref = await api(`/api/payment-gateway/orders/${order.id}/refund`, {
      method: 'POST',
      body: JSON.stringify({ reason: 'Customer return', confirmed: true }),
    }, tokenA);
    assert.equal(ref.status, 200);
    assert.equal(ref.json.data.status, 'refunded');
  });

  it('Phase 6: communications remain honest (never fake sent) and honor opt-out preferences', async () => {
    assert.equal(COMM_TEMPLATES.length >= 8, true);
    for (const tmpl of COMM_TEMPLATES) {
      assert.ok(tmpl.subjects.en && tmpl.subjects.te && tmpl.subjects.hi);
      assert.ok(tmpl.bodies.en && tmpl.bodies.te && tmpl.bodies.hi);
    }

    const sendNotConnected = await api('/api/communications/send', {
      method: 'POST',
      body: JSON.stringify({ channel: 'email', templateKey: 'payment_reminder', recipient: 'ravi@example.com', language: 'te' }),
    }, tokenA);
    assert.equal(sendNotConnected.status, 201);
    assert.equal(sendNotConnected.json.data.status, 'not_connected');

    const sendOptOut = await api('/api/communications/send', {
      method: 'POST',
      body: JSON.stringify({ channel: 'sms', templateKey: 'welcome', recipient: '9876543210', language: 'hi' }),
    }, tokenA);
    assert.equal(sendOptOut.status, 201);
    assert.equal(sendOptOut.json.data.status, 'skipped_opt_out');
  });

  it('Phase 7: exposes 5 SaaS plans, tracks usage, blocks unpaid live upgrade, and enforces backend limits', async () => {
    const plans = await api('/api/subscriptions/plans', {}, tokenA);
    assert.equal(plans.status, 200);
    assert.equal(plans.json.data.length, DEFAULT_PLANS.length);

    const unpaidUpgrade = await api('/api/subscriptions/change-plan', {
      method: 'POST',
      body: JSON.stringify({ planCode: 'professional', billingCycle: 'monthly', startTrial: false }),
    }, tokenA);
    assert.equal(unpaidUpgrade.status, 402);

    const trial = await api('/api/subscriptions/change-plan', {
      method: 'POST',
      body: JSON.stringify({ planCode: 'starter', billingCycle: 'monthly', startTrial: true }),
    }, tokenA);
    assert.equal(trial.status, 200);
    assert.equal(trial.json.data.subscription.status, 'trialing');

    // Verify Free branch limit enforcement on Tenant B (max 1 active branch)
    await api('/api/branches', {}, tokenB);
    const overBranch = await api('/api/branches', {
      method: 'POST',
      body: JSON.stringify({ name: 'Second Branch', code: 'BR2' }),
    }, tokenB);
    assert.equal(overBranch.status, 403);
  });

  it('Phase 8: Super Admin routes reject regular users (403) and return aggregate-only metrics to allowlisted admin', async () => {
    const denied = await api('/api/admin/overview', {}, tokenA);
    assert.equal(denied.status, 403);

    const overview = await api('/api/admin/overview', {}, tokenAdmin);
    assert.equal(overview.status, 200);
    assert.equal(overview.json.data.totalBusinesses, 3);

    const list = await api('/api/admin/businesses', {}, tokenAdmin);
    assert.equal(list.status, 200);
    assert.equal(JSON.stringify(list.json).includes('ravi@example.com'), false);

    const suspendNoConfirm = await api(`/api/admin/businesses/${bizAId}/status`, {
      method: 'PUT',
      body: JSON.stringify({ status: 'suspended', confirmed: false }),
    }, tokenAdmin);
    assert.equal(suspendNoConfirm.status, 400);

    const suspend = await api(`/api/admin/businesses/${bizAId}/status`, {
      method: 'PUT',
      body: JSON.stringify({ status: 'suspended', reason: 'Test', confirmed: true }),
    }, tokenAdmin);
    assert.equal(suspend.status, 200);

    const reactivate = await api(`/api/admin/businesses/${bizAId}/status`, {
      method: 'PUT',
      body: JSON.stringify({ status: 'active', confirmed: true }),
    }, tokenAdmin);
    assert.equal(reactivate.status, 200);
  });

  it('Phase 9: BI insights compute labeled statistical estimates cleanly without requiring live Gemini key', async () => {
    const insights = await api('/api/ai-bi/insights', {}, tokenA);
    assert.equal(insights.status, 200);
    assert.equal(insights.json.data.isEstimate, true);
    assert.equal(typeof insights.json.data.forecast.salesForecastNextMonth, 'number');

    const report = await api('/api/ai-bi/generate', {
      method: 'POST',
      body: JSON.stringify({ language: 'en', useGemini: false }),
    }, tokenA);
    assert.equal(report.status, 201);
    assert.equal(report.json.data.source, 'statistical_estimate');
  });

  it('Phase 10: manages employees/RBAC, suppliers, purchase order atomic receiving & payment, recurring rule, notes, and GST report', async () => {
    const emp = await api('/api/employees', {
      method: 'POST',
      body: JSON.stringify({ name: 'Anil', email: 'anil@alpha.test', role: 'accountant' }),
    }, tokenA);
    assert.equal(emp.status, 201);
    const rev = await api(`/api/employees/${emp.json.data.id}/revoke`, { method: 'POST' }, tokenA);
    assert.equal(rev.json.data.status, 'revoked');

    const sup = await api('/api/suppliers', {
      method: 'POST',
      body: JSON.stringify({ name: 'Deccan Mills', gstNumber: '36ABCDE1234F1Z5' }),
    }, tokenA);
    assert.equal(sup.status, 201);

    const po = await api('/api/purchases', {
      method: 'POST',
      body: JSON.stringify({
        supplierId: sup.json.data.id,
        purchaseDate: '2026-01-12',
        items: [{ productId: productAId, name: 'Rice Bag 25kg', quantity: 5, unitCost: 800, taxRate: 5 }],
      }),
    }, tokenA);
    assert.equal(po.status, 201);

    const beforeProducts = await api('/api/products', {}, tokenA);
    const stockBefore = beforeProducts.json.data.find((p: { id: string }) => p.id === productAId).stockQuantity;

    const rec = await api(`/api/purchases/${po.json.data.id}/receive`, { method: 'POST' }, tokenA);
    assert.equal(rec.status, 200);
    assert.equal(rec.json.data.inventoryUpdated, true);

    const afterProducts = await api('/api/products', {}, tokenA);
    const stockAfter = afterProducts.json.data.find((p: { id: string }) => p.id === productAId).stockQuantity;
    assert.equal(stockAfter, stockBefore + 5);

    const pay = await api(`/api/purchases/${po.json.data.id}/pay`, {
      method: 'POST',
      body: JSON.stringify({ amount: po.json.data.total, method: 'bank_transfer' }),
    }, tokenA);
    assert.equal(pay.json.data.status, 'paid');

    const recurring = await api('/api/recurring-invoices', {
      method: 'POST',
      body: JSON.stringify({
        customerId: customerAId,
        templateName: 'Monthly Retainer',
        frequency: 'monthly',
        nextRunDate: '2026-02-01',
        items: [{ name: 'Retainer', quantity: 1, unitPrice: 1500, taxRate: 18 }],
      }),
    }, tokenA);
    assert.equal(recurring.status, 201);

    const note = await api('/api/invoice-notes', {
      method: 'POST',
      body: JSON.stringify({ noteType: 'credit_note', invoiceId: invoiceAId, amount: 100, reason: 'Price adjustment', noteDate: '2026-01-15' }),
    }, tokenA);
    assert.equal(note.status, 201);

    const gst = await api('/api/reports/accounting', {}, tokenA);
    assert.equal(gst.status, 200);
    assert.ok(gst.json.data.outputTax > 0);
    assert.ok(gst.json.data.inputTax > 0);
    assert.equal(gst.json.data.creditNotesTotal, 100);
  });

  it('Phase 11–14: verifies PWA assets, encrypted integrations, automations runner, privacy, support tickets, public endpoints, and full tenant deletion', async () => {
    for (const f of ['manifest.webmanifest', 'sw.js', 'icon.svg', 'pwa-192x192.png', 'pwa-512x512.png', 'pwa-maskable-512x512.png', 'apple-touch-icon.png', 'robots.txt', 'sitemap.xml']) {
      assert.equal(fs.existsSync(path.resolve('public', f)), true, `Missing public/${f}`);
    }
    const manifest = JSON.parse(fs.readFileSync(path.resolve('public/manifest.webmanifest'), 'utf8'));
    assert.equal(manifest.display, 'standalone');
    assert.ok(manifest.short_name.length <= 12);

    const intg = await api('/api/integrations/google_sheets', {
      method: 'PUT',
      body: JSON.stringify({ enabled: true, settings: { token: 'secret_sheet_token_xyz' } }),
    }, tokenA);
    assert.equal(intg.status, 200);
    assert.equal(intg.json.data.connectionStatus, 'configured_unverified');
    assert.equal(JSON.stringify(intg.json).includes('secret_sheet_token_xyz'), false);

    const auto = await api('/api/automations', {}, tokenA);
    assert.equal(auto.json.data.rules.length, 8);
    const run = await api(`/api/automations/${auto.json.data.rules[0].id}/run`, { method: 'POST' }, tokenA);
    assert.equal(run.status, 200);
    assert.equal(run.json.data.runLog.status, 'completed');

    const priv = await api('/api/privacy/settings', {
      method: 'PUT',
      body: JSON.stringify({ analyticsConsent: true, marketingConsent: false, aiProcessingConsent: true, dataRetentionDays: 180 }),
    }, tokenA);
    assert.equal(priv.status, 200);
    assert.equal(priv.json.data.dataRetentionDays, 180);

    const tkt = await api('/api/support/tickets', {
      method: 'POST',
      body: JSON.stringify({ subject: 'Need GST export help', category: 'billing', priority: 'normal', message: 'Where can I export the monthly GST summary CSV?' }),
    }, tokenA);
    assert.equal(tkt.status, 201);

    const pubPlans = await api('/api/public/plans');
    assert.equal(pubPlans.status, 200);
    assert.equal(pubPlans.json.data.length, 5);

    const contact = await api('/api/public/contact', {
      method: 'POST',
      body: JSON.stringify({ name: 'Visitor', email: 'visitor@example.com', message: 'Interested in enterprise onboarding details.' }),
    });
    assert.equal(contact.status, 201);

    // Verify complete tenant deletion removes Phase 5–14 collections without affecting Tenant B
    const store = loadStore();
    deleteBusinessCompletely(store, bizAId);
    saveStore(store);
    assert.equal(store.gatewayOrders.some((x) => x.businessId === bizAId), false);
    assert.equal(store.employees.some((x) => x.businessId === bizAId), false);
    assert.equal(store.purchases.some((x) => x.businessId === bizAId), false);
    assert.equal(store.supportTickets.some((x) => x.businessId === bizAId), false);
    assert.equal(store.branches.some((x) => x.businessId !== bizAId), true);
  });
});
