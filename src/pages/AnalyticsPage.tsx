import React, { useCallback, useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useApp } from '../context/AppContext';
import { apiRequest } from '../lib/api';
import { downloadAnalyticsPdf, exportRowsToCsv, formatCompactCurrency, formatCurrency } from '../lib/format';
import type { DashboardAnalytics } from '../types';

const PALETTE = ['#7666F5', '#3B82F6', '#22C9A2', '#F5B942', '#F06474', '#8B5CF6'];

export function AnalyticsPage() {
  const { business, t, toast } = useApp();
  const currency = business?.currency || 'INR';
  const [range, setRange] = useState('year');
  const [data, setData] = useState<DashboardAnalytics | null>(null);
  const [loading, setLoading] = useState(true);

  const loadAnalytics = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<DashboardAnalytics>(`/api/analytics?range=${range}`);
      setData(res);
    } catch (err) {
      toast('error', err instanceof Error ? err.message : 'Failed to load analytics.');
    } finally {
      setLoading(false);
    }
  }, [range, toast]);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics]);

  const handleExportCsv = () => {
    if (!data) return;
    exportRowsToCsv(
      `analytics-${range}`,
      ['Month', 'Invoiced Sales', 'Collected Cash', 'Expenses', 'Estimated Profit'],
      data.monthlySeries.map((m) => [m.month, m.invoiced, m.collected, m.expenses, m.profit])
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight">{t.modules.analyticsTitle}</h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">{t.modules.analyticsSub}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select value={range} onChange={(e) => setRange(e.target.value)} className="input-field rounded-lg px-3 py-2 text-xs font-medium">
            <option value="month">This Month</option>
            <option value="last_month">Last Month</option>
            <option value="year">This Year</option>
            <option value="all">All Time</option>
          </select>
          <button type="button" onClick={handleExportCsv} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[var(--border-strong)] text-xs font-medium hover:bg-[var(--bg-elevated)]">
            <Download className="w-3.5 h-3.5" /> {t.exportCsv}
          </button>
          <button
            type="button"
            onClick={() => data && business && downloadAnalyticsPdf(data, business)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[var(--accent-primary)] text-white text-xs font-semibold"
          >
            <Download className="w-3.5 h-3.5" /> {t.exportPdf}
          </button>
        </div>
      </div>

      {loading || !data ? (
        <div className="py-12 text-center text-sm text-[var(--text-muted)]">{t.loading}</div>
      ) : (
        <>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="surface-card rounded-xl p-4">
              <div className="text-xs text-[var(--text-muted)]">Invoiced Sales</div>
              <div className="mt-1 font-display text-xl font-bold tabular-nums">{formatCurrency(data.kpis.totalInvoicedSales, currency)}</div>
            </div>
            <div className="surface-card rounded-xl p-4">
              <div className="text-xs text-[var(--text-muted)]">Collected Cash Revenue</div>
              <div className="mt-1 font-display text-xl font-bold tabular-nums text-[var(--semantic-success)]">{formatCurrency(data.kpis.collectedRevenue, currency)}</div>
            </div>
            <div className="surface-card rounded-xl p-4">
              <div className="text-xs text-[var(--text-muted)]">Outstanding Invoices</div>
              <div className="mt-1 font-display text-xl font-bold tabular-nums text-[var(--semantic-warning)]">{formatCurrency(data.kpis.pendingPayments, currency)}</div>
            </div>
            <div className="surface-card rounded-xl p-4">
              <div className="text-xs text-[var(--text-muted)]">Inventory Valuation (Cost)</div>
              <div className="mt-1 font-display text-xl font-bold tabular-nums">{formatCurrency(data.kpis.inventoryValuation, currency)}</div>
            </div>
          </div>

          <div className="grid lg:grid-cols-2 gap-6">
            <div className="surface-card rounded-xl p-5">
              <h2 className="font-display text-base font-semibold mb-4">Revenue Trend (Invoiced vs Collected)</h2>
              <div className="h-[250px]">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={data.monthlySeries}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.15)" />
                    <XAxis dataKey="month" tick={{ fill: '#8B93A7', fontSize: 12 }} />
                    <YAxis tickFormatter={(v) => formatCompactCurrency(v, currency)} tick={{ fill: '#8B93A7', fontSize: 12 }} />
                    <Tooltip contentStyle={{ backgroundColor: '#191D2B', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 10, color: '#F5F6FA' }} formatter={(v) => formatCurrency(Number(v), currency)} />
                    <Line type="monotone" dataKey="invoiced" name="Invoiced" stroke="#7666F5" strokeWidth={2.5} />
                    <Line type="monotone" dataKey="collected" name="Collected" stroke="#22C9A2" strokeWidth={2.5} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="surface-card rounded-xl p-5">
              <h2 className="font-display text-base font-semibold mb-4">Category-wise Sales</h2>
              {data.categorySales.length === 0 ? (
                <div className="h-[250px] flex items-center justify-center text-sm text-[var(--text-muted)]">{t.noData}</div>
              ) : (
                <div className="h-[250px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie data={data.categorySales} dataKey="revenue" nameKey="category" innerRadius={50} outerRadius={86}>
                        {data.categorySales.map((_, idx) => <Cell key={idx} fill={PALETTE[idx % PALETTE.length]} />)}
                      </Pie>
                      <Tooltip contentStyle={{ backgroundColor: '#191D2B', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 10, color: '#F5F6FA' }} formatter={(v) => formatCurrency(Number(v), currency)} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
          </div>

          <div className="grid lg:grid-cols-2 gap-6">
            <div className="surface-card rounded-xl p-5">
              <h2 className="font-display text-base font-semibold mb-4">Expense &amp; Profit Trend</h2>
              <div className="h-[240px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.monthlySeries}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.15)" />
                    <XAxis dataKey="month" tick={{ fill: '#8B93A7', fontSize: 12 }} />
                    <YAxis tickFormatter={(v) => formatCompactCurrency(v, currency)} tick={{ fill: '#8B93A7', fontSize: 12 }} />
                    <Tooltip contentStyle={{ backgroundColor: '#191D2B', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 10, color: '#F5F6FA' }} formatter={(v) => formatCurrency(Number(v), currency)} />
                    <Bar dataKey="expenses" name="Expenses" fill="#F06474" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="profit" name="Profit" fill="#3B82F6" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="surface-card rounded-xl p-5 overflow-x-auto">
              <h2 className="font-display text-base font-semibold mb-4">Slow-Moving Inventory</h2>
              {data.slowProducts.length === 0 ? (
                <p className="py-10 text-center text-sm text-[var(--text-muted)]">{t.noData}</p>
              ) : (
                <table className="w-full text-xs">
                  <thead className="text-left text-[var(--text-muted)] border-b border-[var(--border-subtle)]">
                    <tr>
                      <th className="py-2">Product</th>
                      <th className="py-2 text-right">Stock</th>
                      <th className="py-2 text-right">Sold</th>
                      <th className="py-2 text-right">Valuation</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]">
                    {data.slowProducts.map((p) => (
                      <tr key={p.productId}>
                        <td className="py-2.5 font-medium">{p.name}</td>
                        <td className="py-2.5 text-right font-mono tabular-nums">{p.stockQuantity}</td>
                        <td className="py-2.5 text-right font-mono tabular-nums">{p.quantitySold}</td>
                        <td className="py-2.5 text-right font-mono tabular-nums">{formatCurrency(p.valuation, currency)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
