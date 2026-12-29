import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, Loader2, Plus, Printer, Trash2 } from 'lucide-react';
import { format } from 'date-fns';
import { useApp } from '../context/AppContext';
import { apiRequest, newIdempotencyKey } from '../lib/api';
import { downloadInvoicePdf, exportRowsToCsv, formatCurrency, formatDate } from '../lib/format';
import type { BusinessProfile, Customer, Invoice, PaymentMethod, Product } from '../types';

interface DraftLineItem {
  productId: string | null;
  name: string;
  description: string;
  quantity: number;
  unitPrice: number;
  discountPercent: number;
  taxRate: number;
}

export function BillingPage() {
  const { business, t, globalSearch, toast, confirmAction, updateBusinessLocal, refreshNotifications } = useApp();
  const currency = business?.currency || 'INR';

  const [tab, setTab] = useState<'history' | 'create' | 'tax'>('history');
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('all');

  const [editingId, setEditingId] = useState<string | null>(null);
  const [customerId, setCustomerId] = useState('');
  const [invoiceDate, setInvoiceDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [dueDate, setDueDate] = useState(format(new Date(Date.now() + 7 * 86400000), 'yyyy-MM-dd'));
  const [items, setItems] = useState<DraftLineItem[]>([
    { productId: null, name: '', description: '', quantity: 1, unitPrice: 0, discountPercent: 0, taxRate: business?.taxSettings.taxEnabled ? business.taxSettings.taxRate : 0 },
  ]);
  const [notes, setNotes] = useState('');
  const [terms, setTerms] = useState('Payment due within 7 days.');
  const [saving, setSaving] = useState(false);

  // Quick-add customer modal
  const [newCustOpen, setNewCustOpen] = useState(false);
  const [newCust, setNewCust] = useState({ name: '', phone: '', email: '', address: '' });

  // Payment modal
  const [payingInvoice, setPayingInvoice] = useState<Invoice | null>(null);
  const [paymentForm, setPaymentForm] = useState({
    amount: 0,
    method: 'upi' as PaymentMethod,
    reference: '',
    paymentDate: format(new Date(), 'yyyy-MM-dd'),
    notes: '',
  });

  // View invoice modal
  const [viewingInvoice, setViewingInvoice] = useState<Invoice | null>(null);

  // Tax settings local form
  const [taxForm, setTaxForm] = useState({
    taxEnabled: business?.taxSettings.taxEnabled ?? true,
    taxName: business?.taxSettings.taxName || 'GST',
    taxRate: business?.taxSettings.taxRate ?? 18,
    gstNumber: business?.taxSettings.gstNumber || '',
    includeTaxInPrice: business?.taxSettings.includeTaxInPrice ?? false,
    allowNegativeStock: business?.taxSettings.allowNegativeStock ?? false,
    invoicePrefix: business?.taxSettings.invoicePrefix || 'INV',
  });

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [inv, cus, prd] = await Promise.all([
        apiRequest<Invoice[]>('/api/invoices'),
        apiRequest<Customer[]>('/api/customers'),
        apiRequest<Product[]>('/api/products'),
      ]);
      setInvoices(inv);
      setCustomers(cus);
      setProducts(prd);
    } catch (err) {
      toast('error', err instanceof Error ? err.message : 'Failed to load billing records.');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const draftTotals = useMemo(() => {
    const r2 = (n: number) => Math.round((Number.isFinite(n) ? n : 0) * 100) / 100;
    let subtotal = 0;
    let discountTotal = 0;
    let taxTotal = 0;
    for (const item of items) {
      const gross = r2((Number(item.quantity) || 0) * (Number(item.unitPrice) || 0));
      const disc = r2(gross * ((Number(item.discountPercent) || 0) / 100));
      const sub = r2(gross - disc);
      const tax = r2(sub * ((Number(item.taxRate) || 0) / 100));
      subtotal = r2(subtotal + sub);
      discountTotal = r2(discountTotal + disc);
      taxTotal = r2(taxTotal + tax);
    }
    const cgst = r2(taxTotal / 2);
    const sgst = r2(taxTotal - cgst);
    return {
      subtotal,
      discountTotal,
      taxTotal,
      cgst,
      sgst,
      total: r2(subtotal + taxTotal),
    };
  }, [items]);

  const filteredInvoices = useMemo(() => {
    const q = globalSearch.toLowerCase();
    return invoices.filter((inv) => {
      if (statusFilter !== 'all' && inv.status !== statusFilter) return false;
      if (!q) return true;
      return (
        inv.invoiceNumber.toLowerCase().includes(q) ||
        inv.customerName.toLowerCase().includes(q)
      );
    });
  }, [invoices, statusFilter, globalSearch]);

  const resetComposer = () => {
    setEditingId(null);
    setCustomerId(customers[0]?.id || '');
    setInvoiceDate(format(new Date(), 'yyyy-MM-dd'));
    setDueDate(format(new Date(Date.now() + 7 * 86400000), 'yyyy-MM-dd'));
    setItems([
      { productId: null, name: '', description: '', quantity: 1, unitPrice: 0, discountPercent: 0, taxRate: business?.taxSettings.taxEnabled ? business.taxSettings.taxRate : 0 },
    ]);
    setNotes('');
  };

  const handleEditInvoice = (inv: Invoice) => {
    setEditingId(inv.id);
    setCustomerId(inv.customerId);
    setInvoiceDate(inv.invoiceDate);
    setDueDate(inv.dueDate);
    setItems(
      inv.items.map((it) => ({
        productId: it.productId,
        name: it.name,
        description: it.description,
        quantity: it.quantity,
        unitPrice: it.unitPrice,
        discountPercent: it.discountPercent,
        taxRate: it.taxRate,
      }))
    );
    setNotes(inv.notes);
    setTerms(inv.terms);
    setTab('create');
  };

  const handleSaveInvoice = async (finalize: boolean) => {
    if (!customerId) {
      toast('error', 'Select or add a customer first.');
      return;
    }
    const cleanItems = items.filter((it) => it.name.trim().length > 0 && it.quantity > 0);
    if (cleanItems.length === 0) {
      toast('error', 'Add at least one line item with a name and quantity.');
      return;
    }
    if (saving) return;
    setSaving(true);
    try {
      const payload = { customerId, invoiceDate, dueDate, items: cleanItems, notes, terms, finalize };
      if (editingId) {
        await apiRequest(`/api/invoices/${editingId}`, { method: 'PUT', body: JSON.stringify(payload) });
        toast('success', finalize ? 'Invoice updated & stock synced.' : 'Invoice updated.');
      } else {
        await apiRequest('/api/invoices', {
          method: 'POST',
          headers: { 'Idempotency-Key': newIdempotencyKey() },
          body: JSON.stringify(payload),
        });
        toast('success', finalize ? 'Invoice finalized and stock updated.' : 'Draft invoice saved.');
      }
      await loadAll();
      await refreshNotifications();
      resetComposer();
      setTab('history');
    } catch (err) {
      toast('error', err instanceof Error ? err.message : 'Failed to save invoice.');
    } finally {
      setSaving(false);
    }
  };

  const handleCancelInvoice = async (inv: Invoice) => {
    const ok = await confirmAction({
      title: `${t.system.cancelInvoice}: ${inv.invoiceNumber}?`,
      description: 'Any deducted inventory for this unpaid invoice will be restored automatically, and the invoice will be excluded from revenue totals.',
      confirmLabel: t.system.cancelInvoice,
      destructive: true,
    });
    if (!ok) return;
    try {
      await apiRequest(`/api/invoices/${inv.id}/cancel`, {
        method: 'POST',
        body: JSON.stringify({ reason: 'Cancelled by owner' }),
      });
      toast('success', `${inv.invoiceNumber} cancelled and stock restored.`);
      await loadAll();
      await refreshNotifications();
    } catch (err) {
      toast('error', err instanceof Error ? err.message : 'Could not cancel invoice.');
    }
  };

  const handleDeleteDraft = async (inv: Invoice) => {
    const ok = await confirmAction({
      title: 'Delete draft invoice?',
      description: `This will permanently remove draft ${inv.invoiceNumber}.`,
      confirmLabel: 'Delete Draft',
      destructive: true,
    });
    if (!ok) return;
    try {
      await apiRequest(`/api/invoices/${inv.id}`, { method: 'DELETE' });
      toast('success', 'Draft deleted.');
      loadAll();
    } catch (err) {
      toast('error', err instanceof Error ? err.message : 'Failed to delete invoice.');
    }
  };

  const handleQuickAddCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const created = await apiRequest<Customer>('/api/customers', {
        method: 'POST',
        body: JSON.stringify({ ...newCust, category: 'regular' }),
      });
      setCustomers((prev) => [created, ...prev]);
      setCustomerId(created.id);
      setNewCust({ name: '', phone: '', email: '', address: '' });
      setNewCustOpen(false);
      toast('success', 'Customer saved to CRM.');
    } catch (err) {
      toast('error', err instanceof Error ? err.message : 'Could not add customer.');
    }
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payingInvoice || saving) return;
    setSaving(true);
    try {
      await apiRequest(`/api/invoices/${payingInvoice.id}/payments`, {
        method: 'POST',
        headers: { 'Idempotency-Key': newIdempotencyKey() },
        body: JSON.stringify({ ...paymentForm, amount: Number(paymentForm.amount) }),
      });
      toast('success', 'Payment recorded.');
      setPayingInvoice(null);
      await loadAll();
      await refreshNotifications();
    } catch (err) {
      toast('error', err instanceof Error ? err.message : 'Failed to record payment.');
    } finally {
      setSaving(false);
    }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setNewCustOpen(false);
        setPayingInvoice(null);
        setViewingInvoice(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const handleSaveTax = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const updated = await apiRequest<BusinessProfile>('/api/business', {
        method: 'PUT',
        body: JSON.stringify({ taxSettings: { ...taxForm, taxRate: Number(taxForm.taxRate) } }),
      });
      updateBusinessLocal(updated);
      toast('success', 'Tax settings updated.');
    } catch (err) {
      toast('error', err instanceof Error ? err.message : 'Failed to save tax settings.');
    }
  };

  const handleExportCsv = () => {
    exportRowsToCsv(
      'invoices-report',
      ['Invoice #', 'Date', 'Due Date', 'Customer', 'Subtotal', 'Tax', 'Total', 'Paid', 'Balance', 'Status'],
      filteredInvoices.map((i) => [
        i.invoiceNumber,
        i.invoiceDate,
        i.dueDate,
        i.customerName,
        i.subtotal,
        i.taxTotal,
        i.total,
        i.amountPaid,
        i.balanceDue,
        i.status,
      ])
    );
  };

  const statusColor = (status: Invoice['status']) => {
    if (status === 'paid') return 'text-[var(--semantic-success)]';
    if (status === 'overdue') return 'text-[var(--semantic-danger)]';
    if (status === 'partial') return 'text-[var(--semantic-warning)]';
    if (status === 'sent') return 'text-[var(--accent-secondary)]';
    if (status === 'cancelled') return 'text-[var(--text-muted)] line-through';
    return 'text-[var(--text-muted)]';
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight">{t.modules.billingTitle}</h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">{t.modules.billingSub}</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[var(--border-strong)] hover:bg-[var(--bg-elevated)] text-xs font-medium whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            {t.exportCsv}
          </button>
          <button
            type="button"
            onClick={() => {
              resetComposer();
              setTab('create');
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] text-white text-xs font-semibold whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            {t.billing.createInvoice}
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-1 p-1 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] w-fit">
        {[
          { key: 'history', label: t.billing.history },
          { key: 'create', label: editingId ? 'Edit Invoice' : t.billing.createInvoice },
          { key: 'tax', label: t.billing.taxSettings },
        ].map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => setTab(item.key as typeof tab)}
            className={`px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
              tab === item.key ? 'bg-[var(--accent-primary)] text-white' : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === 'history' && (
        <div className="surface-card rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            {['all', 'draft', 'sent', 'partial', 'paid', 'overdue', 'cancelled'].map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1 rounded-md text-xs font-medium capitalize transition-colors ${
                  statusFilter === st
                    ? 'bg-[var(--accent-primary)]/18 text-[var(--accent-primary)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]'
                }`}
              >
                {st === 'cancelled' ? t.system.cancelled : st}
              </button>
            ))}
          </div>

          {loading ? (
            <div className="py-10 text-center text-sm text-[var(--text-muted)]">{t.loading}</div>
          ) : filteredInvoices.length === 0 ? (
            <div className="py-12 text-center">
              <p className="text-sm text-[var(--text-secondary)]">No invoices found.</p>
              <button
                type="button"
                onClick={() => {
                  resetComposer();
                  setTab('create');
                }}
                className="mt-4 px-4 py-2 rounded-lg bg-[var(--accent-primary)] text-white text-xs font-medium"
              >
                {t.billing.createInvoice}
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-left text-xs text-[var(--text-muted)] border-b border-[var(--border-subtle)]">
                  <tr>
                    <th className="py-2.5 pr-4 font-medium">{t.billing.invoiceNumber}</th>
                    <th className="py-2.5 pr-4 font-medium">{t.billing.customer}</th>
                    <th className="py-2.5 pr-4 font-medium">{t.billing.invoiceDate}</th>
                    <th className="py-2.5 pr-4 font-medium">{t.billing.dueDate}</th>
                    <th className="py-2.5 pr-4 font-medium text-right">{t.billing.total}</th>
                    <th className="py-2.5 pr-4 font-medium text-right">{t.billing.balanceDue}</th>
                    <th className="py-2.5 pr-4 font-medium">{t.status}</th>
                    <th className="py-2.5 text-right font-medium">{t.actions}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {filteredInvoices.map((inv) => (
                    <tr key={inv.id} className="hover:bg-[var(--bg-elevated)]/50">
                      <td className="py-3 pr-4 font-mono text-xs font-semibold">{inv.invoiceNumber}</td>
                      <td className="py-3 pr-4">{inv.customerName}</td>
                      <td className="py-3 pr-4 text-xs text-[var(--text-secondary)]">{formatDate(inv.invoiceDate)}</td>
                      <td className="py-3 pr-4 text-xs text-[var(--text-secondary)]">{formatDate(inv.dueDate)}</td>
                      <td className="py-3 pr-4 text-right font-mono tabular-nums">{formatCurrency(inv.total, currency)}</td>
                      <td className="py-3 pr-4 text-right font-mono tabular-nums">{formatCurrency(inv.balanceDue, currency)}</td>
                      <td className={`py-3 pr-4 text-xs font-semibold capitalize ${statusColor(inv.status)}`}>{inv.status}</td>
                      <td className="py-3 text-right">
                        <div className="inline-flex items-center gap-2 text-xs whitespace-nowrap">
                          <button type="button" onClick={() => setViewingInvoice(inv)} className="text-[var(--accent-primary)] hover:underline">
                            {t.system.view}
                          </button>
                          {inv.status !== 'cancelled' && (
                            <button type="button" onClick={() => handleEditInvoice(inv)} className="text-[var(--text-secondary)] hover:underline">
                              {t.edit}
                            </button>
                          )}
                          {inv.status !== 'cancelled' && inv.balanceDue > 0 && (
                            <button
                              type="button"
                              onClick={() => {
                                setPayingInvoice(inv);
                                setPaymentForm({
                                  amount: inv.balanceDue,
                                  method: 'upi',
                                  reference: '',
                                  paymentDate: format(new Date(), 'yyyy-MM-dd'),
                                  notes: '',
                                });
                              }}
                              className="text-[var(--semantic-success)] hover:underline"
                            >
                              {t.system.pay}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => business && downloadInvoicePdf(inv, business)}
                            className="text-[var(--text-secondary)] hover:underline"
                          >
                            PDF
                          </button>
                          {inv.status !== 'draft' && inv.status !== 'cancelled' && inv.amountPaid <= 0.009 && (
                            <button type="button" onClick={() => handleCancelInvoice(inv)} className="text-[var(--semantic-warning)] hover:underline">
                              {t.cancel}
                            </button>
                          )}
                          {inv.status === 'draft' && (
                            <button type="button" onClick={() => handleDeleteDraft(inv)} className="text-[var(--semantic-danger)] hover:underline">
                              {t.delete}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {tab === 'create' && (
        <div className="surface-card rounded-xl p-6 space-y-6">
          <div className="grid sm:grid-cols-3 gap-4">
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-medium text-[var(--text-secondary)]">{t.billing.customer}</label>
                <button
                  type="button"
                  onClick={() => setNewCustOpen(true)}
                  className="text-xs text-[var(--accent-primary)] hover:underline"
                >
                  + New Customer
                </button>
              </div>
              <select
                value={customerId}
                onChange={(e) => setCustomerId(e.target.value)}
                className="input-field w-full rounded-lg px-3 py-2 text-sm"
              >
                <option value="">Select customer...</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">{t.billing.invoiceDate}</label>
              <input
                type="date"
                value={invoiceDate}
                onChange={(e) => setInvoiceDate(e.target.value)}
                className="input-field w-full rounded-lg px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">{t.billing.dueDate}</label>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="input-field w-full rounded-lg px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">Line Items</h3>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setItems((prev) => [
                      ...prev,
                      {
                        productId: null,
                        name: '',
                        description: '',
                        quantity: 1,
                        unitPrice: 0,
                        discountPercent: 0,
                        taxRate: business?.taxSettings.taxEnabled ? business.taxSettings.taxRate : 0,
                      },
                    ])
                  }
                  className="text-xs text-[var(--accent-primary)] hover:underline"
                >
                  + {t.billing.customItem}
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="text-left text-[var(--text-muted)] border-b border-[var(--border-subtle)]">
                  <tr>
                    <th className="py-2 pr-2 min-w-[200px]">Product / Item</th>
                    <th className="py-2 pr-2 w-20">Qty</th>
                    <th className="py-2 pr-2 w-28">Unit Price</th>
                    <th className="py-2 pr-2 w-20">Disc %</th>
                    <th className="py-2 pr-2 w-20">Tax %</th>
                    <th className="py-2 pr-2 w-28 text-right">Line Total</th>
                    <th className="py-2 w-8" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {items.map((item, idx) => {
                    const gross = item.quantity * item.unitPrice;
                    const sub = gross - gross * (item.discountPercent / 100);
                    const total = sub + sub * (item.taxRate / 100);
                    return (
                      <tr key={idx}>
                        <td className="py-2 pr-2 space-y-1">
                          {products.length > 0 && (
                            <select
                              value={item.productId || ''}
                              onChange={(e) => {
                                const pid = e.target.value || null;
                                const prd = products.find((p) => p.id === pid);
                                setItems((prev) =>
                                  prev.map((row, i) =>
                                    i === idx
                                      ? prd
                                        ? { ...row, productId: prd.id, name: prd.name, unitPrice: prd.sellingPrice, description: prd.category }
                                        : { ...row, productId: null }
                                      : row
                                  )
                                );
                              }}
                              className="input-field w-full rounded px-2 py-1 text-xs"
                            >
                              <option value="">Custom item (not tracked in stock)</option>
                              {products.map((p) => (
                                <option key={p.id} value={p.id}>
                                  {p.name} ({p.stockQuantity} {p.unit} left)
                                </option>
                              ))}
                            </select>
                          )}
                          <input
                            type="text"
                            placeholder="Item name"
                            value={item.name}
                            onChange={(e) =>
                              setItems((prev) => prev.map((row, i) => (i === idx ? { ...row, name: e.target.value } : row)))
                            }
                            className="input-field w-full rounded px-2 py-1.5 text-xs"
                          />
                        </td>
                        <td className="py-2 pr-2 align-top">
                          <input
                            type="number"
                            min={1}
                            value={item.quantity}
                            onChange={(e) =>
                              setItems((prev) => prev.map((row, i) => (i === idx ? { ...row, quantity: Number(e.target.value) } : row)))
                            }
                            className="input-field w-full rounded px-2 py-1.5 text-xs tabular-nums"
                          />
                        </td>
                        <td className="py-2 pr-2 align-top">
                          <input
                            type="number"
                            min={0}
                            step="0.01"
                            value={item.unitPrice}
                            onChange={(e) =>
                              setItems((prev) => prev.map((row, i) => (i === idx ? { ...row, unitPrice: Number(e.target.value) } : row)))
                            }
                            className="input-field w-full rounded px-2 py-1.5 text-xs tabular-nums"
                          />
                        </td>
                        <td className="py-2 pr-2 align-top">
                          <input
                            type="number"
                            min={0}
                            max={100}
                            value={item.discountPercent}
                            onChange={(e) =>
                              setItems((prev) => prev.map((row, i) => (i === idx ? { ...row, discountPercent: Number(e.target.value) } : row)))
                            }
                            className="input-field w-full rounded px-2 py-1.5 text-xs tabular-nums"
                          />
                        </td>
                        <td className="py-2 pr-2 align-top">
                          <input
                            type="number"
                            min={0}
                            max={50}
                            value={item.taxRate}
                            onChange={(e) =>
                              setItems((prev) => prev.map((row, i) => (i === idx ? { ...row, taxRate: Number(e.target.value) } : row)))
                            }
                            className="input-field w-full rounded px-2 py-1.5 text-xs tabular-nums"
                          />
                        </td>
                        <td className="py-2 pr-2 align-top text-right font-mono tabular-nums pt-3.5">
                          {formatCurrency(total, currency)}
                        </td>
                        <td className="py-2 align-top pt-2.5">
                          {items.length > 1 && (
                            <button
                              type="button"
                              onClick={() => setItems((prev) => prev.filter((_, i) => i !== idx))}
                              className="p-1 text-[var(--text-muted)] hover:text-[var(--semantic-danger)]"
                              aria-label="Remove item"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          <div className="grid md:grid-cols-2 gap-6 pt-4 border-t border-[var(--border-subtle)]">
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">{t.notes}</label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="input-field w-full rounded-lg px-3 py-2 text-sm resize-none"
                  placeholder="Optional customer note"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Terms</label>
                <textarea
                  rows={2}
                  value={terms}
                  onChange={(e) => setTerms(e.target.value)}
                  className="input-field w-full rounded-lg px-3 py-2 text-sm resize-none"
                />
              </div>
            </div>
            <div className="space-y-2 text-sm md:pl-12">
              <div className="flex justify-between"><span className="text-[var(--text-secondary)]">{t.billing.subtotal}</span><span className="font-mono tabular-nums">{formatCurrency(draftTotals.subtotal, currency)}</span></div>
              <div className="flex justify-between"><span className="text-[var(--text-secondary)]">{t.billing.discount}</span><span className="font-mono tabular-nums">-{formatCurrency(draftTotals.discountTotal, currency)}</span></div>
              {currency === 'INR' && business?.taxSettings.taxName === 'GST' ? (
                <>
                  <div className="flex justify-between text-xs"><span className="text-[var(--text-muted)]">CGST</span><span className="font-mono tabular-nums">{formatCurrency(draftTotals.cgst, currency)}</span></div>
                  <div className="flex justify-between text-xs"><span className="text-[var(--text-muted)]">SGST</span><span className="font-mono tabular-nums">{formatCurrency(draftTotals.sgst, currency)}</span></div>
                </>
              ) : (
                <div className="flex justify-between"><span className="text-[var(--text-secondary)]">{t.billing.tax}</span><span className="font-mono tabular-nums">{formatCurrency(draftTotals.taxTotal, currency)}</span></div>
              )}
              <div className="pt-2 border-t border-[var(--border-subtle)] flex justify-between text-base font-bold">
                <span>{t.billing.total}</span>
                <span className="font-mono tabular-nums">{formatCurrency(draftTotals.total, currency)}</span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-3 pt-4 border-t border-[var(--border-subtle)]">
            <button
              type="button"
              disabled={saving}
              onClick={() => handleSaveInvoice(false)}
              className="px-4 py-2 rounded-lg border border-[var(--border-strong)] hover:bg-[var(--bg-elevated)] text-sm font-medium"
            >
              {t.billing.saveDraft}
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => handleSaveInvoice(true)}
              className="inline-flex items-center gap-2 px-5 py-2 rounded-lg bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] text-white text-sm font-semibold"
            >
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              {t.billing.finalizeInvoice}
            </button>
          </div>
        </div>
      )}

      {tab === 'tax' && (
        <form onSubmit={handleSaveTax} className="surface-card rounded-xl p-6 max-w-xl space-y-4">
          <label className="flex items-center gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={taxForm.taxEnabled}
              onChange={(e) => setTaxForm((p) => ({ ...p, taxEnabled: e.target.checked }))}
              className="w-4 h-4 accent-[#7666F5]"
            />
            <span className="text-sm font-medium">Enable GST / Tax on new invoices</span>
          </label>
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-[var(--text-secondary)] mb-1">Tax Name</label>
              <input value={taxForm.taxName} onChange={(e) => setTaxForm((p) => ({ ...p, taxName: e.target.value }))} className="input-field w-full rounded-lg px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs text-[var(--text-secondary)] mb-1">Default Rate (%)</label>
              <input type="number" min={0} max={50} value={taxForm.taxRate} onChange={(e) => setTaxForm((p) => ({ ...p, taxRate: Number(e.target.value) }))} className="input-field w-full rounded-lg px-3 py-2 text-sm tabular-nums" />
            </div>
            <div>
              <label className="block text-xs text-[var(--text-secondary)] mb-1">GSTIN / Tax ID</label>
              <input value={taxForm.gstNumber} onChange={(e) => setTaxForm((p) => ({ ...p, gstNumber: e.target.value }))} className="input-field w-full rounded-lg px-3 py-2 text-sm font-mono" />
            </div>
            <div>
              <label className="block text-xs text-[var(--text-secondary)] mb-1">Invoice Prefix</label>
              <input value={taxForm.invoicePrefix} onChange={(e) => setTaxForm((p) => ({ ...p, invoicePrefix: e.target.value.toUpperCase() }))} className="input-field w-full rounded-lg px-3 py-2 text-sm font-mono" />
            </div>
          </div>
          <label className="flex items-center gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={taxForm.allowNegativeStock}
              onChange={(e) => setTaxForm((p) => ({ ...p, allowNegativeStock: e.target.checked }))}
              className="w-4 h-4 accent-[#7666F5]"
            />
            <span className="text-sm text-[var(--text-secondary)]">Allow negative stock quantities when finalizing invoices</span>
          </label>
          <button type="submit" className="px-5 py-2 rounded-lg bg-[var(--accent-primary)] text-white text-sm font-semibold">
            {t.save}
          </button>
        </form>
      )}

      {/* Quick Add Customer Modal */}
      {newCustOpen && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <form onSubmit={handleQuickAddCustomer} className="surface-card rounded-2xl max-w-md w-full p-6 space-y-4">
            <h3 className="font-display text-lg font-semibold">Add Customer to CRM</h3>
            <input required placeholder="Customer Name" value={newCust.name} onChange={(e) => setNewCust((p) => ({ ...p, name: e.target.value }))} className="input-field w-full rounded-lg px-3 py-2 text-sm" />
            <input placeholder="Phone" value={newCust.phone} onChange={(e) => setNewCust((p) => ({ ...p, phone: e.target.value }))} className="input-field w-full rounded-lg px-3 py-2 text-sm" />
            <input type="email" placeholder="Email" value={newCust.email} onChange={(e) => setNewCust((p) => ({ ...p, email: e.target.value }))} className="input-field w-full rounded-lg px-3 py-2 text-sm" />
            <input placeholder="Address" value={newCust.address} onChange={(e) => setNewCust((p) => ({ ...p, address: e.target.value }))} className="input-field w-full rounded-lg px-3 py-2 text-sm" />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setNewCustOpen(false)} className="px-4 py-2 rounded-lg border border-[var(--border-strong)] text-sm">{t.cancel}</button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-[var(--accent-primary)] text-white text-sm font-medium">{t.save}</button>
            </div>
          </form>
        </div>
      )}

      {/* Record Payment Modal */}
      {payingInvoice && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <form onSubmit={handleRecordPayment} className="surface-card rounded-2xl max-w-md w-full p-6 space-y-4">
            <h3 className="font-display text-lg font-semibold">{t.billing.recordPayment}</h3>
            <p className="text-xs text-[var(--text-secondary)]">
              {payingInvoice.invoiceNumber} · Balance due: {formatCurrency(payingInvoice.balanceDue, currency)}
            </p>
            <input
              type="number"
              required
              min={0.01}
              step="0.01"
              max={payingInvoice.balanceDue + 0.01}
              value={paymentForm.amount}
              onChange={(e) => setPaymentForm((p) => ({ ...p, amount: Number(e.target.value) }))}
              className="input-field w-full rounded-lg px-3 py-2 text-sm tabular-nums"
              placeholder="Amount"
            />
            <select value={paymentForm.method} onChange={(e) => setPaymentForm((p) => ({ ...p, method: e.target.value as PaymentMethod }))} className="input-field w-full rounded-lg px-3 py-2 text-sm">
              <option value="upi">UPI</option>
              <option value="cash">Cash</option>
              <option value="bank_transfer">Bank Transfer</option>
              <option value="card">Card</option>
              <option value="cheque">Cheque</option>
              <option value="other">Other</option>
            </select>
            <input type="date" value={paymentForm.paymentDate} onChange={(e) => setPaymentForm((p) => ({ ...p, paymentDate: e.target.value }))} className="input-field w-full rounded-lg px-3 py-2 text-sm" />
            <input placeholder="Transaction Reference (optional)" value={paymentForm.reference} onChange={(e) => setPaymentForm((p) => ({ ...p, reference: e.target.value }))} className="input-field w-full rounded-lg px-3 py-2 text-sm" />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setPayingInvoice(null)} className="px-4 py-2 rounded-lg border border-[var(--border-strong)] text-sm">{t.cancel}</button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-[var(--semantic-success)] text-[#10121B] text-sm font-semibold">{t.save}</button>
            </div>
          </form>
        </div>
      )}

      {/* Invoice Details Preview Modal */}
      {viewingInvoice && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-black/65 flex items-center justify-center p-4">
          <div className="surface-card rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-5">
            <div className="flex items-start justify-between border-b border-[var(--border-subtle)] pb-4">
              <div>
                <div className="font-mono text-sm font-bold text-[var(--accent-primary)]">{viewingInvoice.invoiceNumber}</div>
                <div className="text-lg font-display font-bold mt-1">{viewingInvoice.customerName}</div>
                <div className="text-xs text-[var(--text-secondary)]">
                  {formatDate(viewingInvoice.invoiceDate)} · Due {formatDate(viewingInvoice.dueDate)} · <span className="capitalize font-medium">{viewingInvoice.status}</span>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => business && downloadInvoicePdf(viewingInvoice, business)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--accent-primary)] text-white text-xs font-medium"
                >
                  <Download className="w-3.5 h-3.5" /> PDF
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border-strong)] text-xs font-medium"
                >
                  <Printer className="w-3.5 h-3.5" /> {t.print}
                </button>
              </div>
            </div>
            <table className="w-full text-xs">
              <thead className="text-left text-[var(--text-muted)] border-b border-[var(--border-subtle)]">
                <tr>
                  <th className="py-2">Item</th>
                  <th className="py-2 text-right">Qty</th>
                  <th className="py-2 text-right">Rate</th>
                  <th className="py-2 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {viewingInvoice.items.map((it) => (
                  <tr key={it.id}>
                    <td className="py-2">{it.name}</td>
                    <td className="py-2 text-right font-mono">{it.quantity}</td>
                    <td className="py-2 text-right font-mono">{formatCurrency(it.unitPrice, currency)}</td>
                    <td className="py-2 text-right font-mono">{formatCurrency(it.lineTotal, currency)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="flex justify-end">
              <div className="w-64 space-y-1.5 text-sm">
                <div className="flex justify-between"><span className="text-[var(--text-secondary)]">Subtotal</span><span className="font-mono">{formatCurrency(viewingInvoice.subtotal, currency)}</span></div>
                <div className="flex justify-between"><span className="text-[var(--text-secondary)]">Tax</span><span className="font-mono">{formatCurrency(viewingInvoice.taxTotal, currency)}</span></div>
                <div className="flex justify-between font-bold border-t border-[var(--border-subtle)] pt-1.5"><span>Total</span><span className="font-mono">{formatCurrency(viewingInvoice.total, currency)}</span></div>
                <div className="flex justify-between text-[var(--semantic-success)]"><span>Paid</span><span className="font-mono">{formatCurrency(viewingInvoice.amountPaid, currency)}</span></div>
                <div className="flex justify-between font-semibold"><span>Balance Due</span><span className="font-mono">{formatCurrency(viewingInvoice.balanceDue, currency)}</span></div>
              </div>
            </div>
            <div className="flex justify-end">
              <button type="button" onClick={() => setViewingInvoice(null)} className="px-4 py-2 rounded-lg border border-[var(--border-strong)] text-sm">
                {t.close}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
