import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { format } from 'date-fns';
import { Download, Plus } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useApp } from '../context/AppContext';
import { apiRequest } from '../lib/api';
import { exportRowsToCsv, formatCompactCurrency, formatCurrency, formatDate } from '../lib/format';
import type { DashboardAnalytics, ExpenseRecord, PaymentMethod } from '../types';

const EXPENSE_CATEGORIES = [
  'Rent',
  'Salaries',
  'Electricity',
  'Transportation',
  'Marketing',
  'Inventory purchases',
  'Maintenance',
  'Other expenses',
];

const CHART_COLORS = ['#7666F5', '#3B82F6', '#22C9A2', '#F5B942', '#F06474', '#8B5CF6', '#06B6D4', '#94A3B8'];

export function ExpensesPage() {
  const { business, t, globalSearch, toast, confirmAction } = useApp();
  const currency = business?.currency || 'INR';

  const [records, setRecords] = useState<ExpenseRecord[]>([]);
  const [analytics, setAnalytics] = useState<DashboardAnalytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [typeFilter, setTypeFilter] = useState<'all' | 'expense' | 'income'>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ExpenseRecord | null>(null);
  const [form, setForm] = useState({
    recordType: 'expense' as 'expense' | 'income',
    title: '',
    category: 'Rent',
    amount: 0,
    transactionDate: format(new Date(), 'yyyy-MM-dd'),
    paymentMethod: 'upi' as PaymentMethod,
    notes: '',
    receiptName: '',
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [list, anl] = await Promise.all([
        apiRequest<ExpenseRecord[]>('/api/expenses'),
        apiRequest<DashboardAnalytics>('/api/analytics?range=month'),
      ]);
      setRecords(list);
      setAnalytics(anl);
    } catch (err) {
      toast('error', err instanceof Error ? err.message : 'Failed to load expenses.');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const filtered = useMemo(() => {
    const q = globalSearch.toLowerCase();
    return records.filter((r) => {
      if (typeFilter !== 'all' && r.recordType !== typeFilter) return false;
      if (!q) return true;
      return r.title.toLowerCase().includes(q) || r.category.toLowerCase().includes(q);
    });
  }, [records, typeFilter, globalSearch]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const payload = { ...form, amount: Number(form.amount) };
      if (editing) {
        await apiRequest(`/api/expenses/${editing.id}`, { method: 'PUT', body: JSON.stringify(payload) });
        toast('success', 'Entry updated.');
      } else {
        await apiRequest('/api/expenses', { method: 'POST', body: JSON.stringify(payload) });
        toast('success', `${form.recordType === 'expense' ? 'Expense' : 'Income'} recorded.`);
      }
      setModalOpen(false);
      await loadData();
    } catch (err) {
      toast('error', err instanceof Error ? err.message : 'Could not save entry.');
    }
  };

  const handleDelete = async (r: ExpenseRecord) => {
    const ok = await confirmAction({
      title: `Delete "${r.title}"?`,
      description: 'This removes the record from your ledger.',
      confirmLabel: 'Delete',
      destructive: true,
    });
    if (!ok) return;
    try {
      await apiRequest(`/api/expenses/${r.id}`, { method: 'DELETE' });
      toast('success', 'Entry removed.');
      await loadData();
    } catch (err) {
      toast('error', err instanceof Error ? err.message : 'Failed to delete entry.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight">{t.modules.expensesTitle}</h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">{t.modules.expensesSub}</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() =>
              exportRowsToCsv(
                'expenses-income',
                ['Date', 'Type', 'Title', 'Category', 'Amount', 'Method', 'Notes'],
                filtered.map((r) => [r.transactionDate, r.recordType, r.title, r.category, r.amount, r.paymentMethod, r.notes])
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
              setForm({
                recordType: 'expense',
                title: '',
                category: 'Rent',
                amount: 0,
                transactionDate: format(new Date(), 'yyyy-MM-dd'),
                paymentMethod: 'upi',
                notes: '',
                receiptName: '',
              });
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] text-white text-xs font-semibold"
          >
            <Plus className="w-4 h-4" /> Add Entry
          </button>
        </div>
      </div>

      {/* Clear Accounting Summary */}
      {analytics && (
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="surface-card rounded-xl p-4">
            <div className="text-xs text-[var(--text-muted)]">Collected Invoice Payments (Month)</div>
            <div className="mt-1 font-display text-xl font-bold tabular-nums text-[var(--semantic-success)]">
              {formatCurrency(analytics.kpis.collectedRevenue, currency)}
            </div>
          </div>
          <div className="surface-card rounded-xl p-4">
            <div className="text-xs text-[var(--text-muted)]">Other Recorded Income (Month)</div>
            <div className="mt-1 font-display text-xl font-bold tabular-nums">
              {formatCurrency(analytics.kpis.additionalIncome, currency)}
            </div>
          </div>
          <div className="surface-card rounded-xl p-4">
            <div className="text-xs text-[var(--text-muted)]">Operating Expenses (Month)</div>
            <div className="mt-1 font-display text-xl font-bold tabular-nums text-[var(--semantic-danger)]">
              {formatCurrency(analytics.kpis.totalExpenses, currency)}
            </div>
          </div>
          <div className="surface-card rounded-xl p-4">
            <div className="text-xs text-[var(--text-muted)]">Estimated Net Cash Profit</div>
            <div className={`mt-1 font-display text-xl font-bold tabular-nums ${analytics.kpis.estimatedProfit >= 0 ? 'text-[var(--semantic-success)]' : 'text-[var(--semantic-danger)]'}`}>
              {formatCurrency(analytics.kpis.estimatedProfit, currency)}
            </div>
          </div>
        </div>
      )}

      {analytics && (
        <div className="grid lg:grid-cols-2 gap-6">
          <div className="surface-card rounded-xl p-5">
            <h2 className="font-display text-base font-semibold mb-4">Cash Collected vs Expenses (6 Months)</h2>
            <div className="h-[240px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={analytics.monthlySeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.15)" />
                  <XAxis dataKey="month" tick={{ fill: '#8B93A7', fontSize: 12 }} />
                  <YAxis tickFormatter={(v) => formatCompactCurrency(v, currency)} tick={{ fill: '#8B93A7', fontSize: 12 }} />
                  <Tooltip contentStyle={{ backgroundColor: '#191D2B', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 10, color: '#F5F6FA' }} formatter={(v) => formatCurrency(Number(v), currency)} />
                  <Bar dataKey="collected" name="Collected" fill="#22C9A2" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="expenses" name="Expenses" fill="#F06474" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="surface-card rounded-xl p-5">
            <h2 className="font-display text-base font-semibold mb-4">Expense Breakdown by Category</h2>
            {analytics.expenseByCategory.length === 0 ? (
              <div className="h-[240px] flex items-center justify-center text-sm text-[var(--text-muted)]">{t.noData}</div>
            ) : (
              <div className="h-[240px]">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={analytics.expenseByCategory} dataKey="amount" nameKey="category" innerRadius={52} outerRadius={88}>
                      {analytics.expenseByCategory.map((_, i) => (
                        <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip contentStyle={{ backgroundColor: '#191D2B', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 10, color: '#F5F6FA' }} formatter={(v) => formatCurrency(Number(v), currency)} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        </div>
      )}

      <div className="surface-card rounded-xl p-5 space-y-4">
        <div className="flex gap-2">
          {(['all', 'expense', 'income'] as const).map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => setTypeFilter(k)}
              className={`px-3 py-1 rounded-md text-xs font-medium capitalize ${
                typeFilter === k ? 'bg-[var(--accent-primary)]/18 text-[var(--accent-primary)]' : 'text-[var(--text-secondary)]'
              }`}
            >
              {k}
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
                  <th className="py-2.5 pr-4">Date</th>
                  <th className="py-2.5 pr-4">Title</th>
                  <th className="py-2.5 pr-4">Category</th>
                  <th className="py-2.5 pr-4">Method</th>
                  <th className="py-2.5 pr-4 text-right">Amount</th>
                  <th className="py-2.5 text-right">{t.actions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {filtered.map((r) => (
                  <tr key={r.id}>
                    <td className="py-3 pr-4 text-xs text-[var(--text-secondary)]">{formatDate(r.transactionDate)}</td>
                    <td className="py-3 pr-4 font-medium">{r.title}</td>
                    <td className="py-3 pr-4 text-xs text-[var(--text-secondary)]">{r.category}</td>
                    <td className="py-3 pr-4 text-xs capitalize text-[var(--text-secondary)]">{r.paymentMethod.replace('_', ' ')}</td>
                    <td className={`py-3 pr-4 text-right font-mono tabular-nums ${r.recordType === 'income' ? 'text-[var(--semantic-success)]' : 'text-[var(--semantic-danger)]'}`}>
                      {r.recordType === 'income' ? '+' : '-'}{formatCurrency(r.amount, currency)}
                    </td>
                    <td className="py-3 text-right text-xs space-x-2">
                      <button
                        type="button"
                        onClick={() => {
                          setEditing(r);
                          setForm({
                            recordType: r.recordType,
                            title: r.title,
                            category: r.category,
                            amount: r.amount,
                            transactionDate: r.transactionDate,
                            paymentMethod: r.paymentMethod,
                            notes: r.notes,
                            receiptName: r.receiptName,
                          });
                          setModalOpen(true);
                        }}
                        className="text-[var(--accent-primary)] hover:underline"
                      >
                        {t.edit}
                      </button>
                      <button type="button" onClick={() => handleDelete(r)} className="text-[var(--semantic-danger)] hover:underline">{t.delete}</button>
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
          <form onSubmit={handleSave} className="surface-card rounded-2xl max-w-md w-full p-6 space-y-4">
            <h3 className="font-display text-lg font-semibold">{editing ? 'Edit Entry' : 'Record Expense / Income'}</h3>
            <div className="grid grid-cols-2 gap-2">
              {(['expense', 'income'] as const).map((rt) => (
                <button
                  key={rt}
                  type="button"
                  onClick={() => setForm((p) => ({ ...p, recordType: rt, category: rt === 'income' ? 'Other Income' : 'Rent' }))}
                  className={`py-2 rounded-lg text-xs font-semibold capitalize border ${
                    form.recordType === rt
                      ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)]/14 text-[var(--text-primary)]'
                      : 'border-[var(--border-subtle)] text-[var(--text-secondary)]'
                  }`}
                >
                  {rt}
                </button>
              ))}
            </div>
            <input required placeholder="Title / description" value={form.title} onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))} className="input-field w-full rounded-lg px-3 py-2 text-sm" />
            {form.recordType === 'expense' ? (
              <select value={form.category} onChange={(e) => setForm((p) => ({ ...p, category: e.target.value }))} className="input-field w-full rounded-lg px-3 py-2 text-sm">
                {EXPENSE_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            ) : (
              <input placeholder="Income category" value={form.category} onChange={(e) => setForm((p) => ({ ...p, category: e.target.value }))} className="input-field w-full rounded-lg px-3 py-2 text-sm" />
            )}
            <div className="grid grid-cols-2 gap-3">
              <input required type="number" min={0.01} step="0.01" placeholder="Amount" value={form.amount || ''} onChange={(e) => setForm((p) => ({ ...p, amount: Number(e.target.value) }))} className="input-field rounded-lg px-3 py-2 text-sm tabular-nums" />
              <input required type="date" value={form.transactionDate} onChange={(e) => setForm((p) => ({ ...p, transactionDate: e.target.value }))} className="input-field rounded-lg px-3 py-2 text-sm" />
            </div>
            <select value={form.paymentMethod} onChange={(e) => setForm((p) => ({ ...p, paymentMethod: e.target.value as PaymentMethod }))} className="input-field w-full rounded-lg px-3 py-2 text-sm">
              <option value="upi">UPI</option>
              <option value="cash">Cash</option>
              <option value="bank_transfer">Bank Transfer</option>
              <option value="card">Card</option>
              <option value="cheque">Cheque</option>
              <option value="other">Other</option>
            </select>
            <input placeholder="Receipt reference / file name (optional)" value={form.receiptName} onChange={(e) => setForm((p) => ({ ...p, receiptName: e.target.value }))} className="input-field w-full rounded-lg px-3 py-2 text-sm" />
            <textarea rows={2} placeholder="Notes" value={form.notes} onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))} className="input-field w-full rounded-lg px-3 py-2 text-sm resize-none" />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 rounded-lg border border-[var(--border-strong)] text-sm">{t.cancel}</button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-[var(--accent-primary)] text-white text-sm font-semibold">{t.save}</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
