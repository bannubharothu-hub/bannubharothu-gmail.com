import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import type { Server } from 'node:http';

import {
  exportBusinessSnapshot,
  loadStore,
  resetStoreCache,
  restoreBusinessSnapshot,
  validateBackupSnapshot,
} from '../server/store';

let tempDir = '';
let server: Server;
let baseUrl = '';

async function api(urlPath: string, init: RequestInit = {}, token?: string) {
  const headers = new Headers(init.headers || {});
  if (init.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
  if (token) headers.set('Authorization', `Bearer ${token}`);
  const res = await fetch(`${baseUrl}${urlPath}`, { ...init, headers });
  const json = await res.json();
  return { status: res.status, json };
}

before(async () => {
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'onevision-p15-audit-'));
  process.env.ONE_VISION_DATA_DIR = tempDir;
  process.env.DISABLE_AUTO_LISTEN = '1';
  process.env.NODE_ENV = 'test';
  process.env.SESSION_SECRET = 'phase15-session-secret-0123456789abcdef';
  process.env.CREDENTIALS_ENCRYPTION_KEY = 'phase15-enc-key-0123456789abcdef';
  process.env.SUPER_ADMIN_EMAILS = 'audit-admin@onevision.test';
  resetStoreCache();

  const { app } = await import('../server.ts');
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (addr && typeof addr === 'object') baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });
});

after(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  resetStoreCache();
  fs.rmSync(tempDir, { recursive: true, force: true });
});

describe('Phase 15 — Final End-to-End Production Launch Audit', () => {
  let tokenA = '';
  let tokenB = '';
  let bizAId = '';
  let bizBId = '';

  let custAId = '';
  let prodAId = '';
  let invAId = '';
  let expAId = '';
  let empAId = '';
  let branchAId = '';

  it('rejects unauthenticated access across private routes', async () => {
    for (const p of [
      '/api/customers',
      '/api/products',
      '/api/invoices',
      '/api/expenses',
      '/api/analytics',
      '/api/employees',
      '/api/branches',
      '/api/subscriptions/current',
      '/api/payment-gateway/orders',
      '/api/admin/overview',
    ]) {
      const res = await api(p);
      assert.equal(res.status, 401, `Expected 401 for unauthenticated ${p}`);
    }
  });

  it('executes full UAT journey & financial reconciliation for Business A and creates Business B', async () => {
    const today = new Date().toISOString().slice(0, 10);

    const regA = await api('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        ownerName: 'Audit Owner A',
        businessName: 'Sunrise Mart',
        email: 'audit-a@onevision.test',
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
        ownerName: 'Audit Owner B',
        businessName: 'Moonlight Traders',
        email: 'audit-b@onevision.test',
        password: 'StrongPassword123!',
        category: 'Wholesale',
      }),
    });
    assert.equal(regB.status, 201);
    tokenB = regB.json.data.token;
    bizBId = regB.json.data.business.id;

    // Customer
    const cust = await api('/api/customers', {
      method: 'POST',
      body: JSON.stringify({ name: 'Lakshmi Devi', email: 'lakshmi@example.com', phone: '9001122334' }),
    }, tokenA);
    assert.equal(cust.status, 201);
    custAId = cust.json.data.id;

    // Product
    const prod = await api('/api/products', {
      method: 'POST',
      body: JSON.stringify({ name: 'Olive Oil 1L', category: 'Oils', purchasePrice: 400, sellingPrice: 600, stockQuantity: 10, minStockLevel: 3 }),
    }, tokenA);
    assert.equal(prod.status, 201);
    prodAId = prod.json.data.id;

    // Invoice: 2 x 600 = 1200, 10% discount = 120 -> 1080 taxable + 18% GST (194.40) = 1274.40
    const inv = await api('/api/invoices', {
      method: 'POST',
      body: JSON.stringify({
        customerId: custAId,
        invoiceDate: today,
        dueDate: today,
        finalize: true,
        items: [{ productId: prodAId, name: 'Olive Oil 1L', quantity: 2, unitPrice: 600, discountPercent: 10, taxRate: 18 }],
      }),
    }, tokenA);
    assert.equal(inv.status, 201);
    invAId = inv.json.data.id;
    assert.equal(inv.json.data.subtotal, 1080);
    assert.equal(inv.json.data.discountTotal, 120);
    assert.equal(inv.json.data.taxTotal, 194.4);
    assert.equal(inv.json.data.total, 1274.4);

    // Stock deducted atomically (10 -> 8)
    const prodsAfterSale = await api('/api/products', {}, tokenA);
    assert.equal(prodsAfterSale.json.data.find((p: { id: string }) => p.id === prodAId).stockQuantity, 8);

    // Partial payment: 500
    const pay1 = await api(`/api/invoices/${invAId}/payments`, {
      method: 'POST',
      body: JSON.stringify({ amount: 500, method: 'upi', paymentDate: today }),
    }, tokenA);
    assert.equal(pay1.status, 201);
    assert.equal(pay1.json.data.invoice.status, 'partial');
    assert.equal(pay1.json.data.invoice.balanceDue, 774.4);

    // Expense (300) and additional income (150)
    const exp = await api('/api/expenses', {
      method: 'POST',
      body: JSON.stringify({ recordType: 'expense', title: 'Store Electricity', category: 'Electricity', amount: 300, transactionDate: today, paymentMethod: 'cash' }),
    }, tokenA);
    assert.equal(exp.status, 201);
    expAId = exp.json.data.id;

    const inc = await api('/api/expenses', {
      method: 'POST',
      body: JSON.stringify({ recordType: 'income', title: 'Scrap Rebate', category: 'Other expenses', amount: 150, transactionDate: today, paymentMethod: 'cash' }),
    }, tokenA);
    assert.equal(inc.status, 201);

    // Reconcile dashboard KPIs: collected=500, additionalIncome=150, expenses=300 => profit=350, pending=774.4
    const dash = await api('/api/analytics?range=month', {}, tokenA);
    assert.equal(dash.status, 200);
    assert.equal(dash.json.data.kpis.totalInvoicedSales, 1274.4);
    assert.equal(dash.json.data.kpis.collectedRevenue, 500);
    assert.equal(dash.json.data.kpis.additionalIncome, 150);
    assert.equal(dash.json.data.kpis.totalExpenses, 300);
    assert.equal(dash.json.data.kpis.estimatedProfit, 350);
    assert.equal(dash.json.data.kpis.pendingPayments, 774.4);

    // Employee & branch created for A
    const br = await api('/api/branches', {}, tokenA);
    branchAId = br.json.data[0].id;
    const emp = await api('/api/employees', {
      method: 'POST',
      body: JSON.stringify({ name: 'Staff A', email: 'staff-a@onevision.test', role: 'accountant', branchId: branchAId }),
    }, tokenA);
    assert.equal(emp.status, 201);
    empAId = emp.json.data.id;
  });

  it('enforces strict multi-tenant isolation when Business B manipulates Business A record IDs', async () => {
    const custB = await api(`/api/customers/${custAId}`, {}, tokenB);
    assert.equal(custB.status, 404);
    const invB = await api(`/api/invoices/${invAId}`, {}, tokenB);
    assert.equal(invB.status, 404);
    const payAttemptB = await api(`/api/invoices/${invAId}/payments`, {
      method: 'POST',
      body: JSON.stringify({ amount: 100, method: 'cash', paymentDate: new Date().toISOString().slice(0, 10) }),
    }, tokenB);
    assert.equal(payAttemptB.status, 404);
    const expDeleteB = await api(`/api/expenses/${expAId}`, { method: 'DELETE' }, tokenB);
    assert.equal(expDeleteB.status, 404);
    const empRevokeB = await api(`/api/employees/${empAId}/revoke`, { method: 'POST' }, tokenB);
    assert.equal(empRevokeB.status, 404);

    // Tenant B dashboard & reports show zero of Tenant A's data
    const dashB = await api('/api/analytics?range=month', {}, tokenB);
    assert.equal(dashB.json.data.kpis.totalInvoicedSales, 0);
    assert.equal(dashB.json.data.kpis.totalCustomers, 0);
    const branchesB = await api('/api/branches', {}, tokenB);
    assert.equal(branchesB.json.data.some((b: { id: string }) => b.id === branchAId), false);
    const invListB = await api('/api/invoices', {}, tokenB);
    assert.equal(invListB.json.data.length, 0);
    const empListB = await api('/api/employees', {}, tokenB);
    assert.equal(empListB.json.data.length, 0);
  });

  it('reconciles invoice balance on verified gateway refund and blocks payment on returned purchase orders', async () => {
    await api('/api/payment-gateway/config', {
      method: 'PUT',
      body: JSON.stringify({ provider: 'stripe', testMode: true, publicKey: 'pk_test_123456', secretKey: 'sk_test_secret_123', webhookSecret: 'whsec_test_123' }),
    }, tokenA);

    const ord = await api('/api/payment-gateway/orders', {
      method: 'POST',
      body: JSON.stringify({ invoiceId: invAId, provider: 'stripe', amount: 200 }),
    }, tokenA);
    assert.equal(ord.status, 201);
    const order = ord.json.data;
    const payId = 'pi_test_pay_1';
    const sig = crypto.createHmac('sha256', 'sk_test_secret_123').update(`${order.providerOrderId}|${payId}`).digest('hex');

    const ver = await api('/api/payment-gateway/verify', {
      method: 'POST',
      body: JSON.stringify({ orderId: order.id, providerPaymentId: payId, signature: sig }),
    }, tokenA);
    assert.equal(ver.status, 200);

    const invPaid = await api(`/api/invoices/${invAId}`, {}, tokenA);
    assert.equal(invPaid.json.data.invoice.amountPaid, 700);
    assert.equal(invPaid.json.data.invoice.balanceDue, 574.4);

    const ref = await api(`/api/payment-gateway/orders/${order.id}/refund`, {
      method: 'POST',
      body: JSON.stringify({ reason: 'Audit partial refund', confirmed: true }),
    }, tokenA);
    assert.equal(ref.status, 200);

    // Refund must restore invoice balanceDue cleanly
    const invAfterRef = await api(`/api/invoices/${invAId}`, {}, tokenA);
    assert.equal(invAfterRef.json.data.invoice.amountPaid, 500);
    assert.equal(invAfterRef.json.data.invoice.balanceDue, 774.4);

    // Returned PO cannot receive payments
    const sup = await api('/api/suppliers', { method: 'POST', body: JSON.stringify({ name: 'Audit Supplier' }) }, tokenA);
    const po = await api('/api/purchases', {
      method: 'POST',
      body: JSON.stringify({ supplierId: sup.json.data.id, purchaseDate: '2026-01-10', items: [{ name: 'Item', quantity: 2, unitCost: 100, taxRate: 0 }] }),
    }, tokenA);
    await api(`/api/purchases/${po.json.data.id}/return`, { method: 'POST' }, tokenA);
    const payReturned = await api(`/api/purchases/${po.json.data.id}/pay`, {
      method: 'POST',
      body: JSON.stringify({ amount: 50, method: 'cash' }),
    }, tokenA);
    assert.equal(payReturned.status, 400);
  });

  it('validates JSON backup export & restore isolation without corrupting other businesses', () => {
    const store = loadStore();
    const snapA = exportBusinessSnapshot(store, bizAId);
    const validation = validateBackupSnapshot(snapA, bizBId);
    assert.equal(validation.ok, true);
    if (!validation.ok) return;
    assert.ok(validation.preview.warnings.length >= 1);

    const beforeACustomers = store.customers.filter((c) => c.businessId === bizAId).length;
    restoreBusinessSnapshot(store, bizBId, 'audit_actor', validation.data);
    const afterACustomers = store.customers.filter((c) => c.businessId === bizAId).length;
    assert.equal(afterACustomers, beforeACustomers);
  });

  it('reports database status honestly and serves health/readiness endpoints', async () => {
    const health = await api('/api/health');
    assert.equal(health.status, 200);
    assert.equal(health.json.data.status, 'ok');
    assert.equal(health.json.data.storageMode, 'local-server');

    const dbStatus = await api('/api/system/database-status', {}, tokenA);
    assert.equal(dbStatus.status, 200);
    assert.equal(dbStatus.json.data.postgresql.status, 'not_connected');
    assert.equal(dbStatus.json.data.postgresql.configured, false);
  });
});
