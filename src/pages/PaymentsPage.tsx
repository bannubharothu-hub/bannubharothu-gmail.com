import React, { useEffect, useState } from 'react';
import { CreditCard, ShieldCheck, AlertTriangle, RefreshCw, CheckCircle2 } from 'lucide-react';
import { apiRequest, newIdempotencyKey } from '../lib/api';
import { useApp } from '../context/AppContext';
import { formatCurrency, formatDate } from '../lib/format';
import type { Invoice } from '../types';
import type { GatewayOrder, PaymentProvider } from '../platformTypes';

interface GatewayCfgPublic {
  id: string;
  provider: PaymentProvider;
  testMode: boolean;
  liveEnabled: boolean;
  publicKeyMasked: string;
  secretConfigured: boolean;
  webhookConfigured: boolean;
  connectionStatus: 'not_connected' | 'test_configured' | 'live_configured' | 'error';
  lastTestedAt: string | null;
  lastError: string;
  updatedAt: string;
}

interface GatewaySummary {
  totalOrders: number;
  succeededCount: number;
  failedCount: number;
  refundedCount: number;
  grossCollected: number;
  totalRefunded: number;
  unreconciledCount: number;
}

export function PaymentsPage() {
  const { business } = useApp();
  const currency = business?.currency || 'INR';
  const [configs, setConfigs] = useState<GatewayCfgPublic[]>([]);
  const [orders, setOrders] = useState<GatewayOrder[]>([]);
  const [summary, setSummary] = useState<GatewaySummary | null>(null);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [selectedProvider, setSelectedProvider] = useState<PaymentProvider>('razorpay');
  const [testMode, setTestMode] = useState(true);
  const [publicKey, setPublicKey] = useState('');
  const [secretKey, setSecretKey] = useState('');
  const [webhookSecret, setWebhookSecret] = useState('');
  const [saving, setSaving] = useState(false);

  const [orderInvoiceId, setOrderInvoiceId] = useState('');
  const [orderProvider, setOrderProvider] = useState<PaymentProvider>('razorpay');
  const [refundOrder, setRefundOrder] = useState<GatewayOrder | null>(null);
  const [refundReason, setRefundReason] = useState('');

  const loadAll = async () => {
    setLoading(true);
    try {
      const [cfgs, ords, sum, invs] = await Promise.all([
        apiRequest<GatewayCfgPublic[]>('/api/payment-gateway/config'),
        apiRequest<GatewayOrder[]>('/api/payment-gateway/orders'),
        apiRequest<GatewaySummary>('/api/payment-gateway/summary'),
        apiRequest<Invoice[]>('/api/invoices'),
      ]);
      setConfigs(cfgs);
      setOrders(ords);
      setSummary(sum);
      setInvoices(invs.filter((i) => i.balanceDue > 0 && i.status !== 'cancelled' && i.status !== 'paid'));
    } catch (err) {
      setMessage({ type: 'err', text: err instanceof Error ? err.message : 'Failed to load payment gateway data.' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMessage(null);
    try {
      await apiRequest('/api/payment-gateway/config', {
        method: 'PUT',
        body: JSON.stringify({ provider: selectedProvider, testMode, liveEnabled: !testMode, publicKey, secretKey, webhookSecret }),
      });
      setPublicKey('');
      setSecretKey('');
      setWebhookSecret('');
      setMessage({ type: 'ok', text: `${selectedProvider} credentials encrypted and saved.` });
      await loadAll();
    } catch (err) {
      setMessage({ type: 'err', text: err instanceof Error ? err.message : 'Could not save credentials.' });
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async (provider: PaymentProvider) => {
    setMessage(null);
    try {
      const res = await apiRequest<{ message: string }>('/api/payment-gateway/test', {
        method: 'POST',
        body: JSON.stringify({ provider }),
      });
      setMessage({ type: 'ok', text: res.message });
    } catch (err) {
      setMessage({ type: 'err', text: err instanceof Error ? err.message : 'Test failed.' });
    }
  };

  const handleCreateOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!orderInvoiceId) return;
    setMessage(null);
    try {
      const order = await apiRequest<GatewayOrder>('/api/payment-gateway/orders', {
        method: 'POST',
        headers: { 'Idempotency-Key': newIdempotencyKey() },
        body: JSON.stringify({ invoiceId: orderInvoiceId, provider: orderProvider }),
      });
      setMessage({ type: 'ok', text: `Created order ${order.providerOrderId}. Awaiting verified webhook or HMAC signature.` });
      setOrderInvoiceId('');
      await loadAll();
    } catch (err) {
      setMessage({ type: 'err', text: err instanceof Error ? err.message : 'Could not create order.' });
    }
  };

  const handleConfirmRefund = async () => {
    if (!refundOrder || refundReason.trim().length < 3) return;
    setMessage(null);
    try {
      await apiRequest(`/api/payment-gateway/orders/${refundOrder.id}/refund`, {
        method: 'POST',
        body: JSON.stringify({ reason: refundReason.trim(), confirmed: true }),
      });
      setRefundOrder(null);
      setRefundReason('');
      setMessage({ type: 'ok', text: 'Refund recorded in ledger.' });
      await loadAll();
    } catch (err) {
      setMessage({ type: 'err', text: err instanceof Error ? err.message : 'Refund failed.' });
    }
  };

  const statusBadge = (status: GatewayCfgPublic['connectionStatus']) => {
    if (status === 'live_configured') return <span className="text-xs px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-400">LIVE CONFIGURED</span>;
    if (status === 'test_configured') return <span className="text-xs px-2 py-0.5 rounded bg-amber-500/15 text-amber-300">TEST MODE</span>;
    if (status === 'error') return <span className="text-xs px-2 py-0.5 rounded bg-rose-500/15 text-rose-400">ERROR</span>;
    return <span className="text-xs px-2 py-0.5 rounded bg-slate-500/20 text-[var(--text-muted)]">NOT CONNECTED</span>;
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <CreditCard className="w-6 h-6 text-[var(--accent-primary)]" />
            Payment Gateways
          </h1>
          <p className="text-sm text-[var(--text-secondary)] mt-1">
            Razorpay & Stripe encrypted credential management, server-side HMAC verification, webhooks, refunds, and reconciliation.
          </p>
        </div>
        <button type="button" onClick={loadAll} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border border-[var(--border-subtle)] hover:bg-[var(--bg-elevated)]">
          <RefreshCw className="w-3.5 h-3.5" /> Refresh
        </button>
      </div>

      {message && (
        <div className={`p-3 rounded-lg text-xs flex items-center gap-2 border ${message.type === 'ok' ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300' : 'bg-rose-500/10 border-rose-500/30 text-rose-300'}`}>
          {message.type === 'ok' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertTriangle className="w-4 h-4 shrink-0" />}
          <span>{message.text}</span>
        </div>
      )}

      {summary && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="surface-card rounded-xl p-4">
            <div className="text-xs text-[var(--text-muted)]">Gateway Orders</div>
            <div className="text-2xl font-bold mt-1 tabular-nums">{summary.totalOrders}</div>
          </div>
          <div className="surface-card rounded-xl p-4">
            <div className="text-xs text-[var(--text-muted)]">Verified Collected</div>
            <div className="text-2xl font-bold mt-1 text-emerald-400 tabular-nums">{formatCurrency(summary.grossCollected, currency)}</div>
          </div>
          <div className="surface-card rounded-xl p-4">
            <div className="text-xs text-[var(--text-muted)]">Total Refunded</div>
            <div className="text-2xl font-bold mt-1 tabular-nums">{formatCurrency(summary.totalRefunded, currency)}</div>
          </div>
          <div className="surface-card rounded-xl p-4">
            <div className="text-xs text-[var(--text-muted)]">Failed / Unreconciled</div>
            <div className="text-2xl font-bold mt-1 tabular-nums">{summary.failedCount} / {summary.unreconciledCount}</div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="surface-card rounded-xl p-5 space-y-4">
          <h2 className="text-sm font-semibold flex items-center gap-2"><ShieldCheck className="w-4 h-4 text-[var(--accent-primary)]" /> Provider Status</h2>
          {loading ? (
            <div className="text-xs text-[var(--text-muted)]">Loading...</div>
          ) : (
            <div className="space-y-3">
              {configs.map((cfg) => (
                <div key={cfg.provider} className="p-4 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/40 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-sm capitalize">{cfg.provider}</span>
                      {statusBadge(cfg.connectionStatus)}
                    </div>
                    <div className="text-xs text-[var(--text-muted)] mt-1">
                      Key: {cfg.publicKeyMasked || 'Not set'} · Secret: {cfg.secretConfigured ? 'Encrypted' : 'Missing'} · Webhook: {cfg.webhookConfigured ? 'Encrypted' : 'Missing'}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleTest(cfg.provider)}
                    className="px-3 py-1.5 rounded-lg text-xs border border-[var(--border-subtle)] hover:bg-[var(--bg-elevated)]"
                  >
                    Verify Encryption
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="pt-2 border-t border-[var(--border-subtle)]">
            <div className="text-xs text-[var(--text-muted)] mb-2">Create Gateway Payment Order</div>
            <form onSubmit={handleCreateOrder} className="flex flex-wrap gap-2">
              <select
                value={orderInvoiceId}
                onChange={(e) => setOrderInvoiceId(e.target.value)}
                className="input-field rounded-lg px-3 py-2 text-xs flex-1 min-w-[160px]"
              >
                <option value="">Select unpaid invoice...</option>
                {invoices.map((inv) => (
                  <option key={inv.id} value={inv.id}>
                    {inv.invoiceNumber} — {inv.customerName} ({formatCurrency(inv.balanceDue, currency)})
                  </option>
                ))}
              </select>
              <select
                value={orderProvider}
                onChange={(e) => setOrderProvider(e.target.value as PaymentProvider)}
                className="input-field rounded-lg px-3 py-2 text-xs"
              >
                <option value="razorpay">Razorpay</option>
                <option value="stripe">Stripe</option>
              </select>
              <button type="submit" disabled={!orderInvoiceId} className="px-3 py-2 rounded-lg text-xs font-medium bg-[var(--accent-primary)] text-white disabled:opacity-40">
                Create Order
              </button>
            </form>
          </div>
        </div>

        <form onSubmit={handleSaveConfig} className="surface-card rounded-xl p-5 space-y-4">
          <h2 className="text-sm font-semibold">Configure Gateway Credentials (AES-256-GCM)</h2>
          <p className="text-xs text-[var(--text-secondary)]">
            Secrets are encrypted server-side and never returned to the browser. Invoices are marked paid only after verified HMAC signature or webhook confirmation.
          </p>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-[var(--text-muted)] block mb-1">Provider</label>
              <select
                value={selectedProvider}
                onChange={(e) => setSelectedProvider(e.target.value as PaymentProvider)}
                className="input-field w-full rounded-lg px-3 py-2 text-xs"
              >
                <option value="razorpay">Razorpay</option>
                <option value="stripe">Stripe</option>
              </select>
            </div>
            <div className="flex items-end">
              <label className="flex items-center gap-2 text-xs cursor-pointer pb-2">
                <input type="checkbox" checked={testMode} onChange={(e) => setTestMode(e.target.checked)} />
                Test Mode (recommended)
              </label>
            </div>
          </div>
          <div>
            <label className="text-xs text-[var(--text-muted)] block mb-1">Public Key / Key ID</label>
            <input type="text" value={publicKey} onChange={(e) => setPublicKey(e.target.value)} placeholder="rzp_test_... or pk_test_..." className="input-field w-full rounded-lg px-3 py-2 text-xs" />
          </div>
          <div>
            <label className="text-xs text-[var(--text-muted)] block mb-1">Secret Key</label>
            <input type="password" value={secretKey} onChange={(e) => setSecretKey(e.target.value)} placeholder="Stored encrypted on server" className="input-field w-full rounded-lg px-3 py-2 text-xs" />
          </div>
          <div>
            <label className="text-xs text-[var(--text-muted)] block mb-1">Webhook Secret</label>
            <input type="password" value={webhookSecret} onChange={(e) => setWebhookSecret(e.target.value)} placeholder="Used for HMAC verification" className="input-field w-full rounded-lg px-3 py-2 text-xs" />
          </div>
          <button type="submit" disabled={saving} className="px-4 py-2 rounded-lg text-xs font-semibold bg-[var(--accent-primary)] text-white disabled:opacity-50">
            {saving ? 'Encrypting & Saving...' : 'Save Encrypted Configuration'}
          </button>
        </form>
      </div>

      <div className="surface-card rounded-xl overflow-hidden">
        <div className="px-5 py-3 border-b border-[var(--border-subtle)] text-sm font-semibold">Recent Gateway Orders & Reconciliation</div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-[var(--bg-elevated)]/60 text-[var(--text-muted)]">
              <tr>
                <th className="text-left px-4 py-2.5">Order ID</th>
                <th className="text-left px-4 py-2.5">Invoice</th>
                <th className="text-left px-4 py-2.5">Provider</th>
                <th className="text-right px-4 py-2.5">Amount</th>
                <th className="text-left px-4 py-2.5">Status</th>
                <th className="text-left px-4 py-2.5">Date</th>
                <th className="text-right px-4 py-2.5">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {orders.length === 0 ? (
                <tr><td colSpan={7} className="px-4 py-6 text-center text-[var(--text-muted)]">No gateway orders recorded yet.</td></tr>
              ) : (
                orders.map((o) => (
                  <tr key={o.id}>
                    <td className="px-4 py-2.5 font-mono">{o.providerOrderId}</td>
                    <td className="px-4 py-2.5">{o.invoiceNumber}</td>
                    <td className="px-4 py-2.5 capitalize">{o.provider} {o.isTestMode ? '(TEST)' : ''}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{formatCurrency(o.amount, o.currency)}</td>
                    <td className="px-4 py-2.5 capitalize">{o.status}</td>
                    <td className="px-4 py-2.5">{formatDate(o.createdAt)}</td>
                    <td className="px-4 py-2.5 text-right">
                      {o.status === 'succeeded' && o.refundedAmount < o.amount && (
                        <button type="button" onClick={() => setRefundOrder(o)} className="text-rose-400 hover:underline">
                          Refund
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {refundOrder && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="surface-card rounded-xl max-w-md w-full p-5 space-y-4">
            <h3 className="text-sm font-semibold">Confirm Refund Record</h3>
            <p className="text-xs text-[var(--text-secondary)]">
              Record refund for order <span className="font-mono">{refundOrder.providerOrderId}</span> ({formatCurrency(refundOrder.amount - refundOrder.refundedAmount, refundOrder.currency)} remaining).
            </p>
            <input type="text" value={refundReason} onChange={(e) => setRefundReason(e.target.value)} placeholder="Refund reason (min 3 characters)" className="input-field w-full rounded-lg px-3 py-2 text-xs" />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setRefundOrder(null)} className="px-3 py-1.5 rounded-lg text-xs border border-[var(--border-subtle)]">Cancel</button>
              <button type="button" onClick={handleConfirmRefund} disabled={refundReason.trim().length < 3} className="px-3 py-1.5 rounded-lg text-xs bg-rose-600 text-white disabled:opacity-40">Confirm Refund</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
