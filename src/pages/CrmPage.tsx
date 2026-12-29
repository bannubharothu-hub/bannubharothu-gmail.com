import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, Plus } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiRequest } from '../lib/api';
import { exportRowsToCsv, formatCurrency, formatDate } from '../lib/format';
import type { Customer, Invoice, Payment } from '../types';

export function CrmPage() {
  const { business, t, globalSearch, toast, confirmAction } = useApp();
  const currency = business?.currency || 'INR';

  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(true);
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Customer | null>(null);
  const [detail, setDetail] = useState<{ customer: Customer; invoices: Invoice[]; payments: Payment[] } | null>(null);

  const [form, setForm] = useState({
    name: '',
    email: '',
    phone: '',
    address: '',
    category: 'regular' as Customer['category'],
    followUpDate: '',
    notes: '',
  });

  const loadCustomers = useCallback(async () => {
    setLoading(true);
    try {
      const list = await apiRequest<Customer[]>('/api/customers');
      setCustomers(list);
    } catch (err) {
      toast('error', err instanceof Error ? err.message : 'Failed to load customers.');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadCustomers();
  }, [loadCustomers]);

  const filtered = useMemo(() => {
    const q = globalSearch.toLowerCase();
    return customers.filter((c) => {
      if (categoryFilter !== 'all' && c.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q)
      );
    });
  }, [customers, categoryFilter, globalSearch]);

  const openDetail = async (c: Customer) => {
    try {
      const res = await apiRequest<{ customer: Customer; invoices: Invoice[]; payments: Payment[] }>(`/api/customers/${c.id}`);
      setDetail(res);
    } catch (err) {
      toast('error', err instanceof Error ? err.message : 'Could not load customer history.');
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editing) {
        await apiRequest(`/api/customers/${editing.id}`, { method: 'PUT', body: JSON.stringify(form) });
        toast('success', 'Customer updated.');
      } else {
        await apiRequest('/api/customers', { method: 'POST', body: JSON.stringify(form) });
        toast('success', 'Customer added.');
      }
      setModalOpen(false);
      await loadCustomers();
    } catch (err) {
      toast('error', err instanceof Error ? err.message : 'Could not save customer.');
    }
  };

  const handleDelete = async (c: Customer) => {
    const ok = await confirmAction({
      title: `Delete ${c.name}?`,
      description: 'Customers with existing invoices are protected for accounting accuracy.',
      confirmLabel: 'Delete',
      destructive: true,
    });
    if (!ok) return;
    try {
      await apiRequest(`/api/customers/${c.id}`, { method: 'DELETE' });
      toast('success', 'Customer removed.');
      loadCustomers();
    } catch (err) {
      toast('error', err instanceof Error ? err.message : 'Cannot delete customer.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight">{t.modules.crmTitle}</h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">{t.modules.crmSub}</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() =>
              exportRowsToCsv(
                'customers-crm',
                ['Name', 'Category', 'Email', 'Phone', 'Address', 'Total Purchases', 'Total Payments', 'Outstanding', 'Follow Up'],
                filtered.map((c) => [c.name, c.category, c.email, c.phone, c.address, c.totalPurchases, c.totalPayments, c.outstandingAmount, c.followUpDate])
              )
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[var(--border-strong)] hover:bg-[var(--bg-elevated)] text-xs font-medium"
          >
            <Download className="w-3.5 h-3.5" /> {t.exportCsv}
          </button>
          <button
            type="button"
            onClick={() => {
              setEditing(null);
              setForm({ name: '', email: '', phone: '', address: '', category: 'regular', followUpDate: '', notes: '' });
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] text-white text-xs font-semibold"
          >
            <Plus className="w-4 h-4" /> Add Customer
          </button>
        </div>
      </div>

      <div className="surface-card rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap gap-2">
          {['all', 'vip', 'wholesale', 'regular', 'retail', 'lead'].map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={`px-3 py-1 rounded-md text-xs font-medium capitalize ${
                categoryFilter === cat ? 'bg-[var(--accent-primary)]/18 text-[var(--accent-primary)]' : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        {loading ? (
          <p className="py-10 text-center text-sm text-[var(--text-muted)]">{t.loading}</p>
        ) : filtered.length === 0 ? (
          <p className="py-10 text-center text-sm text-[var(--text-muted)]">{t.noData}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-[var(--text-muted)] border-b border-[var(--border-subtle)]">
                <tr>
                  <th className="py-2.5 pr-4">Customer</th>
                  <th className="py-2.5 pr-4">Contact</th>
                  <th className="py-2.5 pr-4">Category</th>
                  <th className="py-2.5 pr-4 text-right">Purchases</th>
                  <th className="py-2.5 pr-4 text-right">Outstanding</th>
                  <th className="py-2.5 pr-4">Follow-Up</th>
                  <th className="py-2.5 text-right">{t.actions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {filtered.map((c) => (
                  <tr key={c.id} className="hover:bg-[var(--bg-elevated)]/40">
                    <td className="py-3 pr-4 font-medium">{c.name}</td>
                    <td className="py-3 pr-4 text-xs text-[var(--text-secondary)]">
                      <div>{c.phone || '—'}</div>
                      <div>{c.email || ''}</div>
                    </td>
                    <td className="py-3 pr-4 text-xs capitalize text-[var(--text-secondary)]">{c.category}</td>
                    <td className="py-3 pr-4 text-right font-mono tabular-nums">{formatCurrency(c.totalPurchases, currency)}</td>
                    <td className={`py-3 pr-4 text-right font-mono tabular-nums ${c.outstandingAmount > 0 ? 'text-[var(--semantic-warning)] font-semibold' : ''}`}>
                      {formatCurrency(c.outstandingAmount, currency)}
                    </td>
                    <td className="py-3 pr-4 text-xs text-[var(--text-secondary)]">{c.followUpDate ? formatDate(c.followUpDate) : '—'}</td>
                    <td className="py-3 text-right text-xs space-x-2">
                      <button type="button" onClick={() => openDetail(c)} className="text-[var(--accent-primary)] hover:underline">History</button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditing(c);
                          setForm({
                            name: c.name,
                            email: c.email,
                            phone: c.phone,
                            address: c.address,
                            category: c.category,
                            followUpDate: c.followUpDate,
                            notes: c.notes,
                          });
                          setModalOpen(true);
                        }}
                        className="text-[var(--text-secondary)] hover:underline"
                      >
                        {t.edit}
                      </button>
                      <button type="button" onClick={() => handleDelete(c)} className="text-[var(--semantic-danger)] hover:underline">{t.delete}</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {modalOpen && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <form onSubmit={handleSave} className="surface-card rounded-2xl max-w-lg w-full p-6 space-y-4">
            <h3 className="font-display text-lg font-semibold">{editing ? 'Edit Customer' : 'Add Customer'}</h3>
            <div className="grid sm:grid-cols-2 gap-3">
              <input required placeholder="Customer Name" value={form.name} onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))} className="input-field rounded-lg px-3 py-2 text-sm" />
              <select value={form.category} onChange={(e) => setForm((p) => ({ ...p, category: e.target.value as Customer['category'] }))} className="input-field rounded-lg px-3 py-2 text-sm">
                <option value="regular">Regular</option>
                <option value="retail">Retail</option>
                <option value="wholesale">Wholesale</option>
                <option value="vip">VIP</option>
                <option value="lead">Lead</option>
              </select>
              <input placeholder="Phone" value={form.phone} onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))} className="input-field rounded-lg px-3 py-2 text-sm" />
              <input type="email" placeholder="Email" value={form.email} onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))} className="input-field rounded-lg px-3 py-2 text-sm" />
            </div>
            <input placeholder="Address" value={form.address} onChange={(e) => setForm((p) => ({ ...p, address: e.target.value }))} className="input-field w-full rounded-lg px-3 py-2 text-sm" />
            <div>
              <label className="text-[11px] text-[var(--text-muted)]">Follow-up Date (optional)</label>
              <input type="date" value={form.followUpDate} onChange={(e) => setForm((p) => ({ ...p, followUpDate: e.target.value }))} className="input-field w-full rounded-lg px-3 py-2 text-sm" />
            </div>
            <textarea rows={2} placeholder="Customer notes" value={form.notes} onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))} className="input-field w-full rounded-lg px-3 py-2 text-sm resize-none" />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 rounded-lg border border-[var(--border-strong)] text-sm">{t.cancel}</button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-[var(--accent-primary)] text-white text-sm font-semibold">{t.save}</button>
            </div>
          </form>
        </div>
      )}

      {detail && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-black/65 flex items-center justify-center p-4">
          <div className="surface-card rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-5">
            <div className="flex justify-between items-start border-b border-[var(--border-subtle)] pb-4">
              <div>
                <h3 className="font-display text-xl font-bold">{detail.customer.name}</h3>
                <p className="text-xs text-[var(--text-secondary)] mt-1">
                  {detail.customer.category} · {detail.customer.phone} · {detail.customer.email}
                </p>
              </div>
              <button type="button" onClick={() => setDetail(null)} className="text-xs text-[var(--text-secondary)] hover:underline">{t.close}</button>
            </div>
            <div className="grid grid-cols-3 gap-4 text-sm">
              <div><div className="text-xs text-[var(--text-muted)]">Total Purchases</div><div className="font-mono font-bold tabular-nums">{formatCurrency(detail.customer.totalPurchases, currency)}</div></div>
              <div><div className="text-xs text-[var(--text-muted)]">Total Paid</div><div className="font-mono font-bold tabular-nums text-[var(--semantic-success)]">{formatCurrency(detail.customer.totalPayments, currency)}</div></div>
              <div><div className="text-xs text-[var(--text-muted)]">Outstanding</div><div className="font-mono font-bold tabular-nums text-[var(--semantic-warning)]">{formatCurrency(detail.customer.outstandingAmount, currency)}</div></div>
            </div>
            <div>
              <h4 className="text-xs font-semibold text-[var(--text-secondary)] mb-2">Invoices ({detail.invoices.length})</h4>
              {detail.invoices.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)]">No invoices yet.</p>
              ) : (
                <div className="divide-y divide-[var(--border-subtle)] text-xs">
                  {detail.invoices.map((i) => (
                    <div key={i.id} className="py-2 flex justify-between">
                      <span className="font-mono">{i.invoiceNumber} · {formatDate(i.invoiceDate)}</span>
                      <span className="font-mono tabular-nums">{formatCurrency(i.total, currency)} ({i.status})</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div>
              <h4 className="text-xs font-semibold text-[var(--text-secondary)] mb-2">Payments ({detail.payments.length})</h4>
              {detail.payments.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)]">No payments recorded yet.</p>
              ) : (
                <div className="divide-y divide-[var(--border-subtle)] text-xs">
                  {detail.payments.map((p) => (
                    <div key={p.id} className="py-2 flex justify-between">
                      <span>{formatDate(p.paymentDate)} · {p.invoiceNumber} ({p.method})</span>
                      <span className="font-mono tabular-nums text-[var(--semantic-success)]">{formatCurrency(p.amount, currency)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
