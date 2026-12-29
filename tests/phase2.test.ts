import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';

// Configure isolated test environment BEFORE importing server modules
const tempDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'one-vision-phase2-'));
process.env.DISABLE_AUTO_LISTEN = '1';
process.env.ONE_VISION_DATA_DIR = tempDataDir;
process.env.SESSION_SECRET = crypto.randomBytes(32).toString('hex');
process.env.NODE_ENV = 'test';
const originalGeminiKey = process.env.GEMINI_API_KEY;
delete process.env.GEMINI_API_KEY;

let server: http.Server;
let baseUrl = '';

let storeMod: typeof import('../server/store');
let authMod: typeof import('../server/auth');
let geminiMod: typeof import('../server/gemini');
let i18nMod: typeof import('../src/lib/i18n');
let formatMod: typeof import('../src/lib/format');

interface ApiResponse<T = any> {
  status: number;
  body: { ok: boolean; data?: T; error?: string };
}

async function api<T = any>(
  method: string,
  route: string,
  opts: { token?: string; body?: unknown; rawBody?: string; headers?: Record<string, string> } = {}
): Promise<ApiResponse<T>> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(opts.headers || {}),
  };
  if (opts.token) headers.Authorization = `Bearer ${opts.token}`;
  const res = await fetch(`${baseUrl}${route}`, {
    method,
    headers,
    body: opts.rawBody !== undefined ? opts.rawBody : opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  const text = await res.text();
  let json: any;
  try {
    json = JSON.parse(text);
  } catch {
    json = { ok: false, error: text };
  }
  return { status: res.status, body: json };
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

before(async () => {
  const serverMod = await import('../server');
  storeMod = await import('../server/store');
  authMod = await import('../server/auth');
  geminiMod = await import('../server/gemini');
  i18nMod = await import('../src/lib/i18n');
  formatMod = await import('../src/lib/format');

  server = http.createServer(serverMod.app);
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const addr = server.address();
  assert(addr && typeof addr === 'object', 'Server must listen on ephemeral port');
  baseUrl = `http://127.0.0.1:${addr.port}`;
});

after(async () => {
  if (server) {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  }
  if (originalGeminiKey !== undefined) {
    process.env.GEMINI_API_KEY = originalGeminiKey;
  }
  fs.rmSync(tempDataDir, { recursive: true, force: true });
});

describe('Phase 2 Production Readiness & Security Verification', () => {
  let tokenA = '';
  let businessIdA = '';
  let tokenB = '';
  let businessIdB = '';

  let customerAId = '';
  let productAId = '';
  let productA2Id = '';
  let invoiceAId = '';
  let draftInvoiceAId = '';
  let cancelInvoiceAId = '';
  let reminderAId = '';
  let expenseAId = '';
  let backupSnapshotA: any = null;

  describe('1. Authentication, Session Security & Secret Hygiene', () => {
    it('registers Business A and Business B and never leaks passwordHash or tokenVersion', async () => {
      const regA = await api('POST', '/api/auth/register', {
        body: {
          ownerName: 'Asha Rao',
          businessName: 'Asha Organics',
          email: 'asha@example.com',
          phone: '9000000001',
          password: 'StrongPassword#1',
          category: 'Retail',
          preferredLanguage: 'en',
        },
      });
      assert.equal(regA.status, 201);
      assert.equal(regA.body.ok, true);
      assert.ok(regA.body.data.token);
      assert.equal('passwordHash' in regA.body.data.user, false);
      assert.equal('tokenVersion' in regA.body.data.user, false);
      tokenA = regA.body.data.token;
      businessIdA = regA.body.data.business.id;

      const regB = await api('POST', '/api/auth/register', {
        body: {
          ownerName: 'Vikram Dev',
          businessName: 'Vikram Electronics',
          email: 'vikram@example.com',
          phone: '9000000002',
          password: 'StrongPassword#2',
          category: 'Electronics',
          preferredLanguage: 'en',
        },
      });
      assert.equal(regB.status, 201);
      tokenB = regB.body.data.token;
      businessIdB = regB.body.data.business.id;
      assert.notEqual(businessIdA, businessIdB);
    });

    it('rejects duplicate email registration, wrong password, and unknown email', async () => {
      const dup = await api('POST', '/api/auth/register', {
        body: {
          ownerName: 'Dup',
          businessName: 'Dup Biz',
          email: 'ASHA@example.com',
          password: 'StrongPassword#1',
          category: 'Retail',
        },
      });
      assert.equal(dup.status, 409);

      const badPass = await api('POST', '/api/auth/login', {
        body: { email: 'asha@example.com', password: 'WrongPassword!' },
      });
      assert.equal(badPass.status, 401);

      const unknown = await api('POST', '/api/auth/login', {
        body: { email: 'nobody@example.com', password: 'WrongPassword!' },
      });
      assert.equal(unknown.status, 401);

      const okLogin = await api('POST', '/api/auth/login', {
        body: { email: 'asha@example.com', password: 'StrongPassword#1' },
      });
      assert.equal(okLogin.status, 200);
      assert.ok(okLogin.body.data.token);
      assert.equal('passwordHash' in okLogin.body.data.user, false);
    });

    it('rejects missing, invalid, tampered, and expired tokens on private routes', async () => {
      const routes = [
        ['GET', '/api/auth/me'],
        ['GET', '/api/customers'],
        ['GET', '/api/products'],
        ['GET', '/api/invoices'],
        ['GET', '/api/analytics'],
        ['GET', '/api/business/export'],
        ['GET', '/api/business/backups'],
      ];
      for (const [m, r] of routes) {
        const res = await api(m, r);
        assert.equal(res.status, 401, `Unauthenticated ${m} ${r} must return 401`);
      }

      // Tampered payload keeping old signature
      const [payloadB64, sig] = tokenA.split('.');
      const decoded = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
      decoded.bid = businessIdB;
      const tampered = `${Buffer.from(JSON.stringify(decoded)).toString('base64url')}.${sig}`;
      assert.equal((await api('GET', '/api/auth/me', { token: tampered })).status, 401);

      // Malformed token
      assert.equal((await api('GET', '/api/auth/me', { token: 'not.a.valid.token' })).status, 401);

      // Expired token signed with real secret
      const expiredPayload = {
        uid: 'usr_fake',
        bid: businessIdA,
        jti: crypto.randomUUID(),
        iat: Date.now() - 20_000,
        exp: Date.now() - 10_000,
        tv: 0,
      };
      const expB64 = Buffer.from(JSON.stringify(expiredPayload), 'utf8').toString('base64url');
      const expSig = crypto
        .createHmac('sha256', process.env.SESSION_SECRET!)
        .update(expB64)
        .digest('base64url');
      assert.equal(authMod.verifySessionToken(`${expB64}.${expSig}`), null);
      assert.equal((await api('GET', '/api/auth/me', { token: `${expB64}.${expSig}` })).status, 401);
    });

    it('rejects malformed password hashes safely without throwing', () => {
      assert.equal(authMod.verifyPassword('pw', 'invalid-hash'), false);
      assert.equal(authMod.verifyPassword('pw', 'salt:nothex'), false);
      assert.equal(authMod.verifyPassword('pw', 'salt:abcd'), false);
      const validHash = authMod.hashPassword('CorrectHorseBattery');
      assert.equal(authMod.verifyPassword('CorrectHorseBattery', validHash), true);
      assert.equal(authMod.verifyPassword('WrongHorseBattery', validHash), false);
    });

    it('invalidates session token server-side on logout and rotates tokenVersion on password change', async () => {
      const login1 = await api('POST', '/api/auth/login', {
        body: { email: 'asha@example.com', password: 'StrongPassword#1' },
      });
      const logoutToken = login1.body.data.token;
      assert.equal((await api('GET', '/api/auth/me', { token: logoutToken })).status, 200);
      assert.equal((await api('POST', '/api/auth/logout', { token: logoutToken })).status, 200);
      assert.equal((await api('GET', '/api/auth/me', { token: logoutToken })).status, 401);

      // Rotate password -> old tokenA must be rejected, returned token must work
      const ch = await api('PUT', '/api/auth/password', {
        token: tokenA,
        body: { currentPassword: 'StrongPassword#1', newPassword: 'RotatedPassword#9' },
      });
      assert.equal(ch.status, 200);
      assert.ok(ch.body.data.token);
      assert.equal((await api('GET', '/api/auth/me', { token: tokenA })).status, 401);
      tokenA = ch.body.data.token;
      assert.equal((await api('GET', '/api/auth/me', { token: tokenA })).status, 200);

      // Old password must no longer log in
      assert.equal(
        (await api('POST', '/api/auth/login', { body: { email: 'asha@example.com', password: 'StrongPassword#1' } })).status,
        401
      );
    });

    it('handles malformed JSON request bodies cleanly without stack traces', async () => {
      const badJson = await api('POST', '/api/auth/login', { rawBody: '{invalid-json' });
      assert.equal(badJson.status, 400);
      assert.equal(badJson.body.ok, false);
      assert.ok(!String(badJson.body.error).includes('node_modules'));
    });

    it('keeps /api/health secret-free and reports storage mode honestly', async () => {
      const health = await api('GET', '/api/health');
      assert.equal(health.status, 200);
      assert.equal(health.body.data.storageMode, 'local-server');
      assert.equal(health.body.data.aiConfigured, false);
      assert.equal(JSON.stringify(health.body).includes(process.env.SESSION_SECRET!), false);
    });
  });

  describe('2. Business Accounting, GST, Inventory Deductions, Cancellation & Idempotency', () => {
    it('creates customer and products and enforces signed adjustment vs positive stock rules', async () => {
      const cust = await api('POST', '/api/customers', {
        token: tokenA,
        body: { name: 'Kiran Traders', email: 'kiran@example.com', phone: '9111111111', category: 'wholesale' },
      });
      assert.equal(cust.status, 201);
      customerAId = cust.body.data.id;

      const prod1 = await api('POST', '/api/products', {
        token: tokenA,
        body: {
          name: 'Organic Honey 500g',
          category: 'Food',
          purchasePrice: 50,
          sellingPrice: 100.33,
          stockQuantity: 20,
          minStockLevel: 5,
          unit: 'jars',
        },
      });
      assert.equal(prod1.status, 201);
      productAId = prod1.body.data.id;

      const prod2 = await api('POST', '/api/products', {
        token: tokenA,
        body: {
          name: 'Herbal Tea Pack',
          category: 'Beverages',
          purchasePrice: 20,
          sellingPrice: 50,
          stockQuantity: 3,
          minStockLevel: 2,
          unit: 'packs',
        },
      });
      assert.equal(prod2.status, 201);
      productA2Id = prod2.body.data.id;

      // Signed adjustment works; negative stock_in is rejected
      const badStockIn = await api('POST', `/api/products/${productAId}/stock`, {
        token: tokenA,
        body: { type: 'stock_in', quantity: -2 },
      });
      assert.equal(badStockIn.status, 400);

      const adjKey = 'idem-stock-adj-1';
      const adj1 = await api('POST', `/api/products/${productAId}/stock`, {
        token: tokenA,
        headers: { 'Idempotency-Key': adjKey },
        body: { type: 'adjustment', quantity: -2, notes: 'Damaged jars' },
      });
      assert.equal(adj1.status, 200);
      assert.equal(adj1.body.data.stockQuantity, 18);

      // Replaying same idempotency key does NOT double-adjust stock
      const adjReplay = await api('POST', `/api/products/${productAId}/stock`, {
        token: tokenA,
        headers: { 'Idempotency-Key': adjKey },
        body: { type: 'adjustment', quantity: -2, notes: 'Damaged jars' },
      });
      assert.equal(adjReplay.status, 200);
      assert.equal(adjReplay.body.data.stockQuantity, 18);

      // Restore back to 20
      const adjBack = await api('POST', `/api/products/${productAId}/stock`, {
        token: tokenA,
        body: { type: 'stock_in', quantity: 2, notes: 'Restock' },
      });
      assert.equal(adjBack.status, 200);
      assert.equal(adjBack.body.data.stockQuantity, 20);
    });

    it('calculates exact GST (cgst + sgst === taxTotal), deducts stock once, and honors Idempotency-Key', async () => {
      const idemKey = 'idem-inv-1';
      const payload = {
        customerId: customerAId,
        invoiceDate: todayIso(),
        dueDate: todayIso(),
        finalize: true,
        items: [
          {
            productId: productAId,
            name: 'Organic Honey 500g',
            quantity: 3,
            unitPrice: 100.33,
            discountPercent: 5,
            taxRate: 18,
          },
        ],
      };

      const inv1 = await api('POST', '/api/invoices', {
        token: tokenA,
        headers: { 'Idempotency-Key': idemKey },
        body: payload,
      });
      assert.equal(inv1.status, 201);
      const inv = inv1.body.data;
      invoiceAId = inv.id;

      // Exact math check: gross 300.99, discount 5% -> 15.05, lineSubtotal 285.94, tax 18% -> 51.47, cgst 25.74, sgst 25.73
      assert.equal(inv.subtotal, 285.94);
      assert.equal(inv.discountTotal, 15.05);
      assert.equal(inv.taxTotal, 51.47);
      assert.equal(Math.round((inv.cgst + inv.sgst) * 100) / 100, inv.taxTotal);
      assert.equal(inv.total, Math.round((inv.subtotal + inv.taxTotal) * 100) / 100);
      assert.equal(inv.balanceDue, inv.total);
      assert.equal(inv.inventoryDeducted, true);

      // Replay with same key returns same invoice without double deduction
      const invReplay = await api('POST', '/api/invoices', {
        token: tokenA,
        headers: { 'Idempotency-Key': idemKey },
        body: payload,
      });
      assert.equal(invReplay.status, 201);
      assert.equal(invReplay.body.data.id, invoiceAId);

      const prods = await api('GET', '/api/products', { token: tokenA });
      const honey = prods.body.data.find((p: any) => p.id === productAId);
      assert.equal(honey.stockQuantity, 17, 'Stock must be deducted exactly once (20 - 3 = 17)');
    });

    it('fails invoice edit atomically when stock is insufficient (zero in-memory corruption)', async () => {
      const before = await api('GET', `/api/invoices/${invoiceAId}`, { token: tokenA });
      const origQty = before.body.data.invoice.items[0].quantity;

      const failedEdit = await api('PUT', `/api/invoices/${invoiceAId}`, {
        token: tokenA,
        body: {
          customerId: customerAId,
          invoiceDate: todayIso(),
          dueDate: todayIso(),
          finalize: true,
          items: [
            {
              productId: productAId,
              name: 'Organic Honey 500g',
              quantity: 99, // exceeds available stock (17)
              unitPrice: 100.33,
              discountPercent: 5,
              taxRate: 18,
            },
          ],
        },
      });
      assert.equal(failedEdit.status, 400);

      const afterCheck = await api('GET', `/api/invoices/${invoiceAId}`, { token: tokenA });
      assert.equal(afterCheck.body.data.invoice.items[0].quantity, origQty);
      assert.equal(afterCheck.body.data.invoice.status, 'sent');

      const prods = await api('GET', '/api/products', { token: tokenA });
      const honey = prods.body.data.find((p: any) => p.id === productAId);
      assert.equal(honey.stockQuantity, 17);
    });

    it('applies delta-only stock deduction on valid edit', async () => {
      const edited = await api('PUT', `/api/invoices/${invoiceAId}`, {
        token: tokenA,
        body: {
          customerId: customerAId,
          invoiceDate: todayIso(),
          dueDate: todayIso(),
          finalize: true,
          items: [
            {
              productId: productAId,
              name: 'Organic Honey 500g',
              quantity: 5, // +2 delta from 3
              unitPrice: 100,
              discountPercent: 0,
              taxRate: 18,
            },
          ],
        },
      });
      assert.equal(edited.status, 200);
      assert.equal(edited.body.data.subtotal, 500);
      assert.equal(edited.body.data.taxTotal, 90);
      assert.equal(edited.body.data.total, 590);

      const prods = await api('GET', '/api/products', { token: tokenA });
      const honey = prods.body.data.find((p: any) => p.id === productAId);
      assert.equal(honey.stockQuantity, 15, '20 - 5 = 15 after delta edit');
    });

    it('handles draft overpayment rejection without finalizing draft or deducting stock', async () => {
      const draft = await api('POST', '/api/invoices', {
        token: tokenA,
        body: {
          customerId: customerAId,
          invoiceDate: todayIso(),
          dueDate: todayIso(),
          finalize: false,
          items: [{ productId: productA2Id, name: 'Herbal Tea Pack', quantity: 2, unitPrice: 50, taxRate: 0 }],
        },
      });
      assert.equal(draft.status, 201);
      draftInvoiceAId = draft.body.data.id;
      assert.equal(draft.body.data.status, 'draft');

      const overpay = await api('POST', `/api/invoices/${draftInvoiceAId}/payments`, {
        token: tokenA,
        body: { amount: 9999, method: 'cash', paymentDate: todayIso() },
      });
      assert.equal(overpay.status, 400);

      const checkDraft = await api('GET', `/api/invoices/${draftInvoiceAId}`, { token: tokenA });
      assert.equal(checkDraft.body.data.invoice.status, 'draft');
      assert.equal(checkDraft.body.data.invoice.inventoryDeducted, false);

      const tea = (await api('GET', '/api/products', { token: tokenA })).body.data.find((p: any) => p.id === productA2Id);
      assert.equal(tea.stockQuantity, 3, 'Tea stock must remain untouched after rejected draft overpayment');
    });

    it('handles partial -> paid transitions, prevents cancelling paid invoices, and enforces idempotency', async () => {
      const payKey = 'idem-pay-1';
      const p1 = await api('POST', `/api/invoices/${invoiceAId}/payments`, {
        token: tokenA,
        headers: { 'Idempotency-Key': payKey },
        body: { amount: 200, method: 'upi', paymentDate: todayIso(), reference: 'UPI-1' },
      });
      assert.equal(p1.status, 201);
      assert.equal(p1.body.data.invoice.status, 'partial');
      assert.equal(p1.body.data.invoice.amountPaid, 200);
      assert.equal(p1.body.data.invoice.balanceDue, 390);

      // Duplicate payment key must NOT double-record payment
      const p1Replay = await api('POST', `/api/invoices/${invoiceAId}/payments`, {
        token: tokenA,
        headers: { 'Idempotency-Key': payKey },
        body: { amount: 200, method: 'upi', paymentDate: todayIso(), reference: 'UPI-1' },
      });
      assert.equal(p1Replay.status, 201);
      assert.equal(p1Replay.body.data.invoice.amountPaid, 200);

      // Attempting to cancel a partially paid invoice must fail
      const cancelPaidAttempt = await api('POST', `/api/invoices/${invoiceAId}/cancel`, {
        token: tokenA,
        body: { reason: 'Should fail' },
      });
      assert.equal(cancelPaidAttempt.status, 400);

      // Edit total below amountPaid must fail
      const lowerEdit = await api('PUT', `/api/invoices/${invoiceAId}`, {
        token: tokenA,
        body: {
          customerId: customerAId,
          invoiceDate: todayIso(),
          dueDate: todayIso(),
          finalize: true,
          items: [{ productId: productAId, name: 'Organic Honey 500g', quantity: 1, unitPrice: 100, taxRate: 0 }],
        },
      });
      assert.equal(lowerEdit.status, 400);

      // Pay remaining 390 -> paid
      const p2 = await api('POST', `/api/invoices/${invoiceAId}/payments`, {
        token: tokenA,
        body: { amount: 390, method: 'bank_transfer', paymentDate: todayIso() },
      });
      assert.equal(p2.status, 201);
      assert.equal(p2.body.data.invoice.status, 'paid');
      assert.equal(p2.body.data.invoice.balanceDue, 0);
    });

    it('cancels an unpaid finalized invoice, restores stock, and excludes it from reminders/analytics/customer stats', async () => {
      const invToCancel = await api('POST', '/api/invoices', {
        token: tokenA,
        body: {
          customerId: customerAId,
          invoiceDate: todayIso(),
          dueDate: todayIso(),
          finalize: true,
          items: [{ productId: productA2Id, name: 'Herbal Tea Pack', quantity: 2, unitPrice: 50, taxRate: 10 }],
        },
      });
      assert.equal(invToCancel.status, 201);
      cancelInvoiceAId = invToCancel.body.data.id;

      let tea = (await api('GET', '/api/products', { token: tokenA })).body.data.find((p: any) => p.id === productA2Id);
      assert.equal(tea.stockQuantity, 1);

      // Cancel invoice
      const cancelled = await api('POST', `/api/invoices/${cancelInvoiceAId}/cancel`, {
        token: tokenA,
        body: { reason: 'Customer changed order' },
      });
      assert.equal(cancelled.status, 200);
      assert.equal(cancelled.body.data.status, 'cancelled');
      assert.equal(cancelled.body.data.balanceDue, 0);

      // Double cancel rejected
      assert.equal((await api('POST', `/api/invoices/${cancelInvoiceAId}/cancel`, { token: tokenA })).status, 400);
      // Paying cancelled rejected
      assert.equal(
        (
          await api('POST', `/api/invoices/${cancelInvoiceAId}/payments`, {
            token: tokenA,
            body: { amount: 50, method: 'cash', paymentDate: todayIso() },
          })
        ).status,
        400
      );
      // Editing cancelled rejected
      assert.equal(
        (
          await api('PUT', `/api/invoices/${cancelInvoiceAId}`, {
            token: tokenA,
            body: {
              customerId: customerAId,
              invoiceDate: todayIso(),
              dueDate: todayIso(),
              finalize: true,
              items: [{ productId: productA2Id, name: 'Herbal Tea Pack', quantity: 1, unitPrice: 50, taxRate: 0 }],
            },
          })
        ).status,
        400
      );
      // Creating reminder on cancelled rejected
      assert.equal(
        (
          await api('POST', '/api/reminders', {
            token: tokenA,
            body: { invoiceId: cancelInvoiceAId, channel: 'manual', message: 'Please pay now' },
          })
        ).status,
        400
      );

      tea = (await api('GET', '/api/products', { token: tokenA })).body.data.find((p: any) => p.id === productA2Id);
      assert.equal(tea.stockQuantity, 3, 'Cancelled invoice must restore stock from 1 back to 3');

      const custDetail = await api('GET', `/api/customers/${customerAId}`, { token: tokenA });
      assert.equal(custDetail.body.data.customer.totalPurchases, 590);
      assert.equal(custDetail.body.data.customer.totalPayments, 590);
      assert.equal(custDetail.body.data.customer.outstandingAmount, 0);
      assert.equal(custDetail.body.data.customer.invoiceCount, 1);

      const remList = await api('GET', '/api/reminders', { token: tokenA });
      assert.equal(remList.body.data.invoices.some((i: any) => i.id === cancelInvoiceAId), false);
    });

    it('reconciles expenses, additional income, rounding, idempotency, and dashboard analytics KPIs', async () => {
      const expKey = 'idem-exp-1';
      const exp = await api('POST', '/api/expenses', {
        token: tokenA,
        headers: { 'Idempotency-Key': expKey },
        body: {
          recordType: 'expense',
          title: 'Shop Electricity',
          category: 'Utilities',
          amount: 100.456,
          transactionDate: todayIso(),
          paymentMethod: 'upi',
        },
      });
      assert.equal(exp.status, 201);
      assert.equal(exp.body.data.amount, 100.46);
      expenseAId = exp.body.data.id;

      // Replay does not duplicate
      const expReplay = await api('POST', '/api/expenses', {
        token: tokenA,
        headers: { 'Idempotency-Key': expKey },
        body: {
          recordType: 'expense',
          title: 'Shop Electricity',
          category: 'Utilities',
          amount: 100.456,
          transactionDate: todayIso(),
          paymentMethod: 'upi',
        },
      });
      assert.equal(expReplay.status, 201);
      assert.equal(expReplay.body.data.id, expenseAId);

      // Update rounds amount
      const expEdit = await api('PUT', `/api/expenses/${expenseAId}`, {
        token: tokenA,
        body: { amount: 150.129 },
      });
      assert.equal(expEdit.status, 200);
      assert.equal(expEdit.body.data.amount, 150.13);

      // Add non-invoice income
      const inc = await api('POST', '/api/expenses', {
        token: tokenA,
        body: {
          recordType: 'income',
          title: 'Delivery Service Fee',
          category: 'Other Income',
          amount: 60.13,
          transactionDate: todayIso(),
          paymentMethod: 'cash',
        },
      });
      assert.equal(inc.status, 201);

      const analytics = await api('GET', '/api/analytics?range=month', { token: tokenA });
      assert.equal(analytics.status, 200);
      const kpis = analytics.body.data.kpis;
      assert.equal(kpis.totalInvoicedSales, 590);
      assert.equal(kpis.collectedRevenue, 590);
      assert.equal(kpis.additionalIncome, 60.13);
      assert.equal(kpis.totalExpenses, 150.13);
      assert.equal(kpis.pendingPayments, 0);
      assert.equal(kpis.estimatedProfit, 500, '590 + 60.13 - 150.13 = 500');
    });

    it('rejects reminders on paid/draft invoices and accepts on unpaid finalized invoice', async () => {
      assert.equal(
        (
          await api('POST', '/api/reminders', {
            token: tokenA,
            body: { invoiceId: invoiceAId, channel: 'manual', message: 'Paid already' },
          })
        ).status,
        400
      );
      assert.equal(
        (
          await api('POST', '/api/reminders', {
            token: tokenA,
            body: { invoiceId: draftInvoiceAId, channel: 'manual', message: 'Draft invoice' },
          })
        ).status,
        400
      );

      const unpaidInv = await api('POST', '/api/invoices', {
        token: tokenA,
        body: {
          customerId: customerAId,
          invoiceDate: todayIso(),
          dueDate: todayIso(),
          finalize: true,
          items: [{ productId: productAId, name: 'Organic Honey 500g', quantity: 1, unitPrice: 100, taxRate: 0 }],
        },
      });
      assert.equal(unpaidInv.status, 201);
      const rem = await api('POST', '/api/reminders', {
        token: tokenA,
        body: { invoiceId: unpaidInv.body.data.id, channel: 'whatsapp_draft', message: 'Friendly payment reminder.' },
      });
      assert.equal(rem.status, 201);
      reminderAId = rem.body.data.id;
      assert.ok(String(rem.body.data.deliveryNote).includes('No WhatsApp Business API'));
    });
  });

  describe('3. Multi-Tenant Business Data Isolation', () => {
    it('prevents Business B from reading, updating, deleting, cancelling, or paying Business A records', async () => {
      assert.equal((await api('GET', `/api/customers/${customerAId}`, { token: tokenB })).status, 404);
      assert.equal((await api('PUT', `/api/customers/${customerAId}`, { token: tokenB, body: { name: 'Hacked' } })).status, 404);
      assert.equal((await api('DELETE', `/api/customers/${customerAId}`, { token: tokenB })).status, 404);

      assert.equal((await api('PUT', `/api/products/${productAId}`, { token: tokenB, body: { stockQuantity: 999 } })).status, 404);
      assert.equal((await api('POST', `/api/products/${productAId}/stock`, { token: tokenB, body: { type: 'stock_in', quantity: 10 } })).status, 404);
      assert.equal((await api('DELETE', `/api/products/${productAId}`, { token: tokenB })).status, 404);

      assert.equal((await api('GET', `/api/invoices/${invoiceAId}`, { token: tokenB })).status, 404);
      assert.equal((await api('POST', `/api/invoices/${invoiceAId}/cancel`, { token: tokenB, body: {} })).status, 404);
      assert.equal(
        (
          await api('POST', `/api/invoices/${invoiceAId}/payments`, {
            token: tokenB,
            body: { amount: 10, method: 'cash', paymentDate: todayIso() },
          })
        ).status,
        404
      );
      assert.equal((await api('DELETE', `/api/invoices/${draftInvoiceAId}`, { token: tokenB })).status, 404);

      assert.equal((await api('PUT', `/api/expenses/${expenseAId}`, { token: tokenB, body: { amount: 1 } })).status, 404);
      assert.equal((await api('DELETE', `/api/expenses/${expenseAId}`, { token: tokenB })).status, 404);

      assert.equal((await api('PUT', `/api/reminders/${reminderAId}`, { token: tokenB, body: { status: 'cancelled' } })).status, 404);

      // Business B analytics & export contain zero Business A data
      const bCustomers = await api('GET', '/api/customers', { token: tokenB });
      assert.equal(bCustomers.body.data.length, 0);
      const bAnalytics = await api('GET', '/api/analytics?range=all', { token: tokenB });
      assert.equal(bAnalytics.body.data.kpis.totalInvoicedSales, 0);
      const bExport = await api('GET', '/api/business/export', { token: tokenB });
      assert.equal(bExport.body.data.invoices.length, 0);
      assert.equal(bExport.body.data.customers.length, 0);
    });
  });

  describe('4. Backup Export, Validated Restore, Quarantine & Restart Persistence', () => {
    it('exports Business A backup, rejects invalid/unconfirmed restores, restores safely, and isolates Business B', async () => {
      // Seed a Business B customer to verify B stays completely untouched
      const custB = await api('POST', '/api/customers', {
        token: tokenB,
        body: { name: 'Business B VIP', category: 'vip' },
      });
      assert.equal(custB.status, 201);
      const custBId = custB.body.data.id;

      const exported = await api('GET', '/api/business/export', { token: tokenA });
      assert.equal(exported.status, 200);
      backupSnapshotA = exported.body.data;
      assert.equal(backupSnapshotA.customers.length, 1);

      // Invalid backup payloads rejected
      assert.equal((await api('POST', '/api/business/restore/preview', { token: tokenA, body: { snapshot: 'bad' } })).status, 400);
      assert.equal(
        (
          await api('POST', '/api/business/restore/preview', {
            token: tokenA,
            body: { snapshot: { business: { logoDataUrl: 'javascript:alert(1)' } } },
          })
        ).status,
        400
      );

      // Restore without confirmed: true must fail
      assert.equal(
        (await api('POST', '/api/business/restore', { token: tokenA, body: { snapshot: backupSnapshotA, confirmed: false } })).status,
        400
      );

      // Mutate Business A then restore
      await api('POST', '/api/customers', { token: tokenA, body: { name: 'Temporary Customer' } });
      assert.equal((await api('GET', '/api/customers', { token: tokenA })).body.data.length, 2);

      const preview = await api('POST', '/api/business/restore/preview', {
        token: tokenA,
        body: { snapshot: backupSnapshotA },
      });
      assert.equal(preview.status, 200);
      assert.equal(preview.body.data.counts.customers, 1);

      const restored = await api('POST', '/api/business/restore', {
        token: tokenA,
        body: { snapshot: backupSnapshotA, confirmed: true },
      });
      assert.equal(restored.status, 200);
      assert.equal(restored.body.data.backupCreated, true);
      assert.equal((await api('GET', '/api/customers', { token: tokenA })).body.data.length, 1);

      // Automatic pre-restore backup listed without leaking paths
      const backups = await api('GET', '/api/business/backups', { token: tokenA });
      assert.equal(backups.status, 200);
      assert.ok(backups.body.data.backups.length >= 1);
      assert.equal(backups.body.data.backups[0].reason, 'pre-restore');
      assert.equal('path' in backups.body.data.backups[0], false);

      // Foreign backup restore into Business B warns & never alters Business A
      const foreignPreview = await api('POST', '/api/business/restore/preview', {
        token: tokenB,
        body: { snapshot: backupSnapshotA },
      });
      assert.equal(foreignPreview.status, 200);
      assert.ok(foreignPreview.body.data.warnings.length >= 1);

      const bRestore = await api('POST', '/api/business/restore', {
        token: tokenB,
        body: { snapshot: backupSnapshotA, confirmed: true },
      });
      assert.equal(bRestore.status, 200);
      // Business A still intact and owned by A
      assert.equal((await api('GET', `/api/customers/${customerAId}`, { token: tokenA })).status, 200);
      // Business B restored record gets its own remapped IDs scoped to B
      const bCustsAfter = (await api('GET', '/api/customers', { token: tokenB })).body.data;
      assert.equal(bCustsAfter.length, 1);
      assert.notEqual(bCustsAfter[0].id, customerAId, 'Foreign ID collisions must be remapped');
      assert.equal(bCustsAfter[0].businessId, businessIdB);
      assert.notEqual(bCustsAfter[0].id, custBId);
    });

    it('persists data across simulated server restart and quarantines corrupt JSON with backup recovery', async () => {
      // Simulate server restart by clearing in-memory cache
      storeMod.resetStoreCache();
      const meAfterRestart = await api('GET', '/api/auth/me', { token: tokenA });
      assert.equal(meAfterRestart.status, 200);
      assert.equal(meAfterRestart.body.data.business.businessName, 'Asha Organics');

      // Ensure a fresh valid backup exists, then corrupt store.json
      storeMod.createBackup('test-recovery');
      const storeFile = path.join(tempDataDir, 'store.json');
      fs.writeFileSync(storeFile, '{corrupt json!!!', 'utf8');

      storeMod.resetStoreCache();
      const recoveredStore = storeMod.loadStore();
      const notice = storeMod.getStoreRecoveryNotice();
      assert.ok(notice && notice.includes('Recovered store from backup'));
      assert.ok(recoveredStore.businesses.some((b) => b.id === businessIdA));

      // Verify original corrupt file was quarantined (never silently destroyed)
      const files = fs.readdirSync(tempDataDir);
      const quarantined = files.filter((f) => f.startsWith('store.corrupt.') && f.endsWith('.json'));
      assert.ok(quarantined.length >= 1);
      assert.equal(fs.readFileSync(path.join(tempDataDir, quarantined[0]), 'utf8'), '{corrupt json!!!');
    });
  });

  describe('5. AI Safety, Failure Handling & Output Validation', () => {
    it('fails gracefully (502, no secrets/stacks, no orphan conversation) when GEMINI_API_KEY is unset', async () => {
      // Add feedback item first
      const fbk = await api('POST', '/api/feedback', {
        token: tokenA,
        body: { customerName: 'Meera', productOrService: 'Honey', rating: 5, comment: 'Pure and delicious honey!' },
      });
      assert.equal(fbk.status, 201);

      const fbkAi = await api('POST', '/api/feedback/analyze', { token: tokenA, body: { language: 'en' } });
      assert.equal(fbkAi.status, 502);
      assert.ok(String(fbkAi.body.error).includes('GEMINI_API_KEY'));

      const bpAi = await api('POST', '/api/business-plans/generate', {
        token: tokenA,
        body: {
          businessName: 'Test Biz',
          category: 'Retail',
          idea: 'Organic spices delivery store across town',
          location: 'Hyderabad',
          targetAudience: 'Families',
          startupBudget: 100000,
          goals: 'Reach 100 monthly orders',
          productsOrServices: 'Organic spices',
          language: 'en',
        },
      });
      assert.equal(bpAi.status, 502);

      const mktAi = await api('POST', '/api/marketing/generate', {
        token: tokenA,
        body: {
          productName: 'Honey',
          productDescription: 'Raw organic forest honey',
          targetAudience: 'Health conscious families',
          objective: 'Drive orders',
          platform: 'Instagram',
          language: 'en',
        },
      });
      assert.equal(mktAi.status, 502);

      const chatAi = await api('POST', '/api/assistant/chat', {
        token: tokenA,
        body: { message: 'How is my business doing?', language: 'en' },
      });
      assert.equal(chatAi.status, 502);

      // No empty orphan conversation created on failure
      const convs = await api('GET', '/api/assistant/conversations', { token: tokenA });
      assert.equal(convs.body.data.length, 0);

      // Cross-tenant conversationId returns 404
      const foreignConv = await api('POST', '/api/assistant/chat', {
        token: tokenB,
        body: { conversationId: 'aic_doesnotexist', message: 'Check stats', language: 'en' },
      });
      assert.equal(foreignConv.status, 404);
    });

    it('validates structured AI outputs and strips hallucinated or foreign feedbackIds', () => {
      assert.throws(() => geminiMod.parseAndValidateFeedbackOutput('not-json'));
      assert.throws(() => geminiMod.parseAndValidateFeedbackOutput(JSON.stringify({ overallSentiment: 'Unknown' })));

      const allowed = new Set(['fbk_1']);
      const validFbk = geminiMod.parseAndValidateFeedbackOutput(
        JSON.stringify({
          overallSentiment: 'Positive',
          keyPositivePoints: ['Great taste'],
          keyNegativePoints: [],
          commonComplaints: [],
          frequentlyMentionedTopics: [{ topic: 'Taste', count: 2, sentiment: 'Positive' }],
          improvementIdeas: ['Keep stock full'],
          summary: 'Customers love the taste.',
          itemSentiments: [
            { feedbackId: 'fbk_1', sentiment: 'Positive' },
            { feedbackId: 'fbk_foreign_tenant', sentiment: 'Negative' },
          ],
        }),
        allowed
      );
      assert.equal(validFbk.itemSentiments.length, 1);
      assert.equal(validFbk.itemSentiments[0].feedbackId, 'fbk_1');

      assert.throws(() => geminiMod.parseAndValidateBusinessPlanOutput(JSON.stringify({ sections: [], assumptionsNote: 'ok' })));
      assert.throws(() => geminiMod.parseAndValidateMarketingOutput(JSON.stringify({ variations: [] })));

      // Error mapper never leaks fake secrets
      const mapped = geminiMod.mapGeminiError(new Error('401 API_KEY_INVALID secret-xyz-123'));
      assert.equal(mapped.includes('secret-xyz-123'), false);
    });
  });

  describe('6. Multilingual Parity (en / te / hi) & CSV Formula Neutralization', () => {
    function collectKeys(obj: Record<string, any>, prefix = ''): string[] {
      const keys: string[] = [];
      for (const [k, v] of Object.entries(obj)) {
        const next = prefix ? `${prefix}.${k}` : k;
        if (v && typeof v === 'object' && !Array.isArray(v)) {
          keys.push(...collectKeys(v, next));
        } else {
          keys.push(next);
        }
      }
      return keys.sort();
    }

    it('keeps identical translation keys across English, Telugu, and Hindi with proper scripts', () => {
      const enKeys = collectKeys(i18nMod.TRANSLATIONS.en);
      const teKeys = collectKeys(i18nMod.TRANSLATIONS.te);
      const hiKeys = collectKeys(i18nMod.TRANSLATIONS.hi);

      assert.deepEqual(teKeys, enKeys);
      assert.deepEqual(hiKeys, enKeys);

      const teAllText = JSON.stringify(i18nMod.TRANSLATIONS.te);
      const hiAllText = JSON.stringify(i18nMod.TRANSLATIONS.hi);
      assert.ok(/[\u0C00-\u0C7F]/.test(teAllText), 'Telugu translations must contain Telugu Unicode script');
      assert.ok(/[\u0900-\u097F]/.test(hiAllText), 'Hindi translations must contain Devanagari Unicode script');

      for (const lang of ['en', 'te', 'hi'] as const) {
        assert.ok(i18nMod.TRANSLATIONS[lang].system.sessionExpired.length > 0);
        assert.ok(i18nMod.TRANSLATIONS[lang].system.cancelInvoice.length > 0);
        assert.ok(i18nMod.TRANSLATIONS[lang].system.restoreConfirmBtn.length > 0);
      }
    });

    it('neutralizes CSV formula injection payloads while preserving plain numbers', () => {
      assert.equal(formatMod.escapeCsvCell('=SUM(A1:A2)'), "'=SUM(A1:A2)");
      assert.equal(formatMod.escapeCsvCell('+1+1'), "'+1+1");
      assert.equal(formatMod.escapeCsvCell('-2*3'), "'-2*3");
      assert.equal(formatMod.escapeCsvCell('@cmd'), "'@cmd");
      assert.equal(formatMod.escapeCsvCell(-42.5), '-42.5');
      assert.equal(formatMod.escapeCsvCell('A, "B"'), '"A, ""B"""');

      assert.equal(typeof formatMod.formatCurrency, 'function');
      const money = formatMod.formatCurrency(1234.5, 'INR');
      assert.ok(money.includes('1,234.5') || money.includes('1234.5'));
    });
  });
});
