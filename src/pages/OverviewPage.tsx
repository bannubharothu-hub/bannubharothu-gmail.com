import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AlertTriangle, ArrowRight, Database, Loader2, Package, ReceiptText, Users } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiRequest } from '../lib/api';
import { formatCompactCurrency, formatCurrency } from '../lib/format';
import type { DashboardAnalytics } from '../types';

export function OverviewPage() {
  const { business, t, toast, refreshMe, refreshNotifications } = useApp();
  const [range, setRange] = useState('month');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const [data, setData] = useState<DashboardAnalytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [seeding, setSeeding] = useState(false);

  const currency = business?.currency || 'INR';

  const loadAnalytics = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ range });
      if (range === 'custom' && customStart) qs.set('start', customStart);
      if (range === 'custom' && customEnd) qs.set('end', customEnd);
      const res = await apiRequest<DashboardAnalytics>(`/api/analytics?${qs.toString()}`);
      setData(res);
    } catch (err) {
      toast('error', err instanceof Error ? err.message : 'Failed to load dashboard metrics.');
    } finally {
      setLoading(false);
    }
  }, [range, customStart, customEnd, toast]);

  useEffect(() => {
    if (range === 'custom' && (!customStart || !customEnd)) return;
    loadAnalytics();
  }, [loadAnalytics, range, customStart, customEnd]);

  const handleLoadDemo = async () => {
    setSeeding(true);
    try {
      await apiRequest('/api/demo/seed', { method: 'POST' });
      toast('success', 'Demo workspace records loaded.');
      await refreshMe();
      await refreshNotifications();
      await loadAnalytics();
    } catch (err) {
      toast('error', err instanceof Error ? err.message : 'Could not load demo data.');
    } finally {
      setSeeding(false);
    }
  };

  const isEmptyWorkspace =
    data &&
    data.kpis.totalCustomers === 0 &&
    data.kpis.totalProducts === 0 &&
    data.kpis.invoiceCount === 0 &&
    data.kpis.totalExpenses === 0;

  const ranges = [
    { key: 'today', label: t.dashboard.rangeToday },
    { key: 'week', label: t.dashboard.rangeWeek },
    { key: 'month', label: t.dashboard.rangeMonth },
    { key: 'last_month', label: t.dashboard.rangeLastMonth },
    { key: 'year', label: t.dashboard.rangeYear },
    { key: 'custom', label: t.dashboard.rangeCustom },
  ];

  const kpiCards = data
    ? [
        { label: t.dashboard.totalSales, value: formatCurrency(data.kpis.totalInvoicedSales, currency), note: `${data.kpis.invoiceCount} invoices` },
        { label: t.dashboard.collectedRevenue, value: formatCurrency(data.kpis.collectedRevenue, currency), note: 'Cash received' },
        { label: t.dashboard.totalExpenses, value: formatCurrency(data.kpis.totalExpenses, currency), note: 'Operating costs' },
        {
          label: t.dashboard.estimatedProfit,
          value: formatCurrency(data.kpis.estimatedProfit, currency),
          note: 'Collected + Income - Expenses',
          accent: data.kpis.estimatedProfit >= 0 ? 'text-[var(--semantic-success)]' : 'text-[var(--semantic-danger)]',
        },
        { label: t.dashboard.totalCustomers, value: String(data.kpis.totalCustomers), note: 'CRM directory' },
        { label: t.dashboard.totalProducts, value: String(data.kpis.totalProducts), note: `Valuation ${formatCompactCurrency(data.kpis.inventoryValuation, currency)}` },
        {
          label: t.dashboard.pendingPayments,
          value: formatCurrency(data.kpis.pendingPayments, currency),
          note: `${data.kpis.overdueCount} overdue`,
          accent: data.kpis.pendingPayments > 0 ? 'text-[var(--semantic-warning)]' : undefined,
        },
        {
          label: t.dashboard.lowStockAlerts,
          value: String(data.kpis.lowStockAlerts),
          note: 'At or below minimum',
          accent: data.kpis.lowStockAlerts > 0 ? 'text-[var(--semantic-danger)]' : undefined,
        },
      ]
    : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            {t.dashboard.welcome}
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            {business?.businessName} · {business?.category}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)]">
            {ranges.map((r) => (
              <button
                key={r.key}
                type="button"
                onClick={() => setRange(r.key)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                  range === r.key
                    ? 'bg-[var(--accent-primary)] text-white'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {r.label}
              </button>
            ))}
          </div>
          {range === 'custom' && (
            <div className="flex items-center gap-2">
              <input
                type="date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                className="input-field rounded-lg px-2.5 py-1.5 text-xs"
              />
              <input
                type="date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                className="input-field rounded-lg px-2.5 py-1.5 text-xs"
              />
            </div>
          )}
        </div>
      </div>

      {loading && !data ? (
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="surface-card rounded-xl h-28 animate-pulse" />
          ))}
        </div>
      ) : (
        <>
          {/* Empty State Onboarding Card */}
          {isEmptyWorkspace && (
            <div className="surface-card rounded-2xl p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
              <div className="max-w-2xl">
                <h2 className="font-display text-xl font-semibold text-[var(--text-primary)]">
                  {t.dashboard.emptyTitle}
                </h2>
                <p className="mt-2 text-sm text-[var(--text-secondary)] leading-relaxed">
                  {t.dashboard.emptyDesc}
                </p>
                <div className="mt-5 flex flex-wrap items-center gap-3">
                  <Link
                    to="/inventory"
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] text-white text-sm font-medium"
                  >
                    <Package className="w-4 h-4" />
                    Add First Product
                  </Link>
                  <Link
                    to="/crm"
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-[var(--border-strong)] hover:bg-[var(--bg-elevated)] text-sm font-medium"
                  >
                    <Users className="w-4 h-4" />
                    Add Customer
                  </Link>
                  <Link
                    to="/billing"
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-[var(--border-strong)] hover:bg-[var(--bg-elevated)] text-sm font-medium"
                  >
                    <ReceiptText className="w-4 h-4" />
                    Create Invoice
                  </Link>
                </div>
              </div>
              <div className="shrink-0">
                <button
                  type="button"
                  onClick={handleLoadDemo}
                  disabled={seeding}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-strong)] hover:border-[var(--accent-primary)] text-sm font-medium transition-colors"
                >
                  {seeding ? <Loader2 className="w-4 h-4 animate-spin" /> : <Database className="w-4 h-4 text-[var(--accent-primary)]" />}
                  {t.loadDemo}
                </button>
              </div>
            </div>
          )}

          {/* 8 KPI Cards */}
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {kpiCards.map((card) => (
              <div key={card.label} className="surface-card rounded-xl p-5">
                <div className="text-xs font-medium text-[var(--text-secondary)]">{card.label}</div>
                <div className={`mt-2 font-display text-2xl font-bold tabular-nums tracking-tight ${card.accent || 'text-[var(--text-primary)]'}`}>
                  {card.value}
                </div>
                <div className="mt-1.5 text-xs text-[var(--text-muted)]">{card.note}</div>
              </div>
            ))}
          </div>

          {data && (
            <>
              {/* Charts Row 1 */}
              <div className="grid lg:grid-cols-2 gap-6">
                <div className="surface-card rounded-xl p-5">
                  <div className="flex items-center justify-between mb-4">
                    <h2 className="font-display text-base font-semibold">{t.dashboard.monthlyRevenue} vs {t.dashboard.monthlyExpenses}</h2>
                    <span className="text-xs text-[var(--text-muted)]">6 months</span>
                  </div>
                  <div className="h-[260px]">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={data.monthlySeries}>
                        <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.15)" />
                        <XAxis dataKey="month" tick={{ fill: '#8B93A7', fontSize: 12 }} />
                        <YAxis tickFormatter={(v) => formatCompactCurrency(v, currency)} tick={{ fill: '#8B93A7', fontSize: 12 }} />
                        <Tooltip
                          contentStyle={{ backgroundColor: '#191D2B', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 10, color: '#F5F6FA' }}
                          formatter={(value) => formatCurrency(Number(value), currency)}
                        />
                        <Area type="monotone" dataKey="invoiced" name="Invoiced" stroke="#7666F5" fill="#7666F5" fillOpacity={0.18} />
                        <Area type="monotone" dataKey="collected" name="Collected" stroke="#22C9A2" fill="#22C9A2" fillOpacity={0.14} />
                        <Area type="monotone" dataKey="expenses" name="Expenses" stroke="#F06474" fill="#F06474" fillOpacity={0.12} />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="surface-card rounded-xl p-5">
                  <div className="flex items-center justify-between mb-4">
                    <h2 className="font-display text-base font-semibold">{t.dashboard.profitTrends}</h2>
                    <span className="text-xs text-[var(--text-muted)]">Cash basis</span>
                  </div>
                  <div className="h-[260px]">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={data.monthlySeries}>
                        <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.15)" />
                        <XAxis dataKey="month" tick={{ fill: '#8B93A7', fontSize: 12 }} />
                        <YAxis tickFormatter={(v) => formatCompactCurrency(v, currency)} tick={{ fill: '#8B93A7', fontSize: 12 }} />
                        <Tooltip
                          contentStyle={{ backgroundColor: '#191D2B', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 10, color: '#F5F6FA' }}
                          formatter={(value) => formatCurrency(Number(value), currency)}
                        />
                        <Line type="monotone" dataKey="profit" name="Estimated Profit" stroke="#3B82F6" strokeWidth={2.5} dot={{ r: 3 }} />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>

              {/* Charts Row 2 */}
              <div className="grid lg:grid-cols-2 gap-6">
                <div className="surface-card rounded-xl p-5">
                  <h2 className="font-display text-base font-semibold mb-4">{t.dashboard.topProducts}</h2>
                  {data.topProducts.length === 0 ? (
                    <div className="h-[240px] flex items-center justify-center text-sm text-[var(--text-muted)]">
                      {t.noData}
                    </div>
                  ) : (
                    <div className="h-[240px]">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={data.topProducts.slice(0, 5)} layout="vertical">
                          <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.15)" />
                          <XAxis type="number" tickFormatter={(v) => formatCompactCurrency(v, currency)} tick={{ fill: '#8B93A7', fontSize: 11 }} />
                          <YAxis type="category" dataKey="name" width={130} tick={{ fill: '#A3A8B8', fontSize: 11 }} />
                          <Tooltip
                            contentStyle={{ backgroundColor: '#191D2B', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 10, color: '#F5F6FA' }}
                            formatter={(value) => formatCurrency(Number(value), currency)}
                          />
                          <Bar dataKey="revenue" fill="#7666F5" radius={[0, 6, 6, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </div>

                <div className="surface-card rounded-xl p-5">
                  <h2 className="font-display text-base font-semibold mb-4">{t.dashboard.customerGrowth}</h2>
                  <div className="h-[240px]">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={data.customerGrowth}>
                        <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.15)" />
                        <XAxis dataKey="month" tick={{ fill: '#8B93A7', fontSize: 12 }} />
                        <YAxis allowDecimals={false} tick={{ fill: '#8B93A7', fontSize: 12 }} />
                        <Tooltip contentStyle={{ backgroundColor: '#191D2B', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 10, color: '#F5F6FA' }} />
                        <Bar dataKey="newCustomers" name="New Customers" fill="#22C9A2" radius={[6, 6, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>

              {/* Low Stock Attention List */}
              {data.lowStockItems.length > 0 && (
                <div className="surface-card rounded-xl p-5">
                  <div className="flex items-center justify-between mb-4">
                    <div className="flex items-center gap-2 text-[var(--semantic-warning)]">
                      <AlertTriangle className="w-4 h-4" />
                      <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">{t.dashboard.lowStockAlerts}</h2>
                    </div>
                    <Link to="/inventory" className="text-xs font-medium text-[var(--accent-primary)] hover:underline inline-flex items-center gap-1">
                      Manage inventory <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead className="text-left text-xs text-[var(--text-muted)] border-b border-[var(--border-subtle)]">
                        <tr>
                          <th className="py-2 pr-4 font-medium">Product</th>
                          <th className="py-2 pr-4 font-medium">SKU</th>
                          <th className="py-2 pr-4 font-medium text-right">In Stock</th>
                          <th className="py-2 font-medium text-right">Min Level</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border-subtle)]">
                        {data.lowStockItems.slice(0, 6).map((item) => (
                          <tr key={item.id}>
                            <td className="py-2.5 pr-4 font-medium">{item.name}</td>
                            <td className="py-2.5 pr-4 font-mono text-xs text-[var(--text-secondary)]">{item.sku}</td>
                            <td className="py-2.5 pr-4 text-right font-mono tabular-nums text-[var(--semantic-danger)]">
                              {item.stockQuantity} {item.unit}
                            </td>
                            <td className="py-2.5 text-right font-mono tabular-nums text-[var(--text-secondary)]">
                              {item.minStockLevel} {item.unit}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}
