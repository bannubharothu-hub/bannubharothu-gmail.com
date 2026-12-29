import React, { useEffect, useState } from 'react';
import { Sparkles, TrendingUp, AlertCircle } from 'lucide-react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid, Legend } from 'recharts';
import { apiRequest } from '../lib/api';
import { useApp } from '../context/AppContext';
import { formatCurrency, formatDate } from '../lib/format';
import type { AiInsightReport } from '../platformTypes';

interface InsightsResponse {
  isEstimate: boolean;
  insufficientData: boolean;
  aiConfigured: boolean;
  forecast: {
    salesForecastNextMonth: number;
    projectedExpensesNextMonth: number;
    projectedCashFlowNextMonth: number;
    retentionRatePercent: number;
    totalCustomers: number;
    repeatCustomers: number;
  };
  monthlySeries: Array<{ month: string; revenue: number; invoiced: number; expenses: number }>;
  inventoryDemand: Array<{
    productId: string;
    name: string;
    currentStock: number;
    minStockLevel: number;
    estimatedMonthlyDemand: number;
    suggestedReorder: number;
    priority: 'high' | 'medium' | 'low';
  }>;
  reports: AiInsightReport[];
}

export function AiInsightsPage() {
  const { business, language } = useApp();
  const currency = business?.currency || 'INR';
  const [data, setData] = useState<InsightsResponse | null>(null);
  const [generating, setGenerating] = useState(false);
  const [err, setErr] = useState('');

  const loadData = async () => {
    setErr('');
    try {
      const res = await apiRequest<InsightsResponse>('/api/ai-bi/insights');
      setData(res);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to load AI insights.');
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleGenerate = async (useGemini: boolean) => {
    setGenerating(true);
    setErr('');
    try {
      await apiRequest('/api/ai-bi/generate', {
        method: 'POST',
        body: JSON.stringify({ language, useGemini }),
      });
      await loadData();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not generate report.');
    } finally {
      setGenerating(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <Sparkles className="w-6 h-6 text-[var(--accent-primary)]" />
            AI Business Intelligence
          </h1>
          <p className="text-sm text-[var(--text-secondary)] mt-1">
            Statistical sales forecasting, cash-flow projections, retention analytics, and inventory demand estimates grounded strictly in your records.
          </p>
        </div>
        <div className="flex gap-2">
          <button type="button" disabled={generating} onClick={() => handleGenerate(false)} className="px-3 py-2 rounded-lg text-xs font-medium border border-[var(--border-subtle)] hover:bg-[var(--bg-elevated)] disabled:opacity-40">
            Statistical Summary
          </button>
          <button type="button" disabled={generating || !data?.aiConfigured} onClick={() => handleGenerate(true)} className="px-3 py-2 rounded-lg text-xs font-semibold bg-[var(--accent-primary)] text-white disabled:opacity-40">
            {generating ? 'Generating...' : 'Generate AI Report'}
          </button>
        </div>
      </div>

      <div className="p-3 rounded-lg border border-amber-500/30 bg-amber-500/10 text-amber-200 text-xs flex items-center gap-2">
        <AlertCircle className="w-4 h-4 shrink-0" />
        <span>All forecasts below are statistical estimates based on recorded workspace history — not financial guarantees.</span>
      </div>

      {err && <div className="p-3 rounded-lg border border-rose-500/30 bg-rose-500/10 text-rose-300 text-xs">{err}</div>}

      {data && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="surface-card rounded-xl p-4">
              <div className="text-xs text-[var(--text-muted)]">Next Month Revenue (Est.)</div>
              <div className="text-xl font-bold mt-1 tabular-nums text-[var(--accent-primary)]">{formatCurrency(data.forecast.salesForecastNextMonth, currency)}</div>
            </div>
            <div className="surface-card rounded-xl p-4">
              <div className="text-xs text-[var(--text-muted)]">Projected Expenses (Est.)</div>
              <div className="text-xl font-bold mt-1 tabular-nums">{formatCurrency(data.forecast.projectedExpensesNextMonth, currency)}</div>
            </div>
            <div className="surface-card rounded-xl p-4">
              <div className="text-xs text-[var(--text-muted)]">Projected Cash Flow (Est.)</div>
              <div className={`text-xl font-bold mt-1 tabular-nums ${data.forecast.projectedCashFlowNextMonth >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                {formatCurrency(data.forecast.projectedCashFlowNextMonth, currency)}
              </div>
            </div>
            <div className="surface-card rounded-xl p-4">
              <div className="text-xs text-[var(--text-muted)]">Repeat Customer Retention</div>
              <div className="text-xl font-bold mt-1 tabular-nums">{data.forecast.retentionRatePercent}% <span className="text-xs font-normal text-[var(--text-muted)]">({data.forecast.repeatCustomers}/{data.forecast.totalCustomers})</span></div>
            </div>
          </div>

          <div className="surface-card rounded-xl p-5">
            <h2 className="text-sm font-semibold mb-4 flex items-center gap-2"><TrendingUp className="w-4 h-4 text-[var(--accent-primary)]" /> Revenue vs Expenses + Next Month Estimate</h2>
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.monthlySeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.15)" />
                  <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#94A3B8' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#94A3B8' }} />
                  <Tooltip contentStyle={{ backgroundColor: '#0F172A', border: '1px solid #334155', fontSize: 12 }} />
                  <Legend />
                  <Bar dataKey="revenue" name="Revenue" fill="#7666F5" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="expenses" name="Expenses" fill="#F06474" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="surface-card rounded-xl overflow-hidden">
              <div className="px-5 py-3 border-b border-[var(--border-subtle)] text-sm font-semibold">Inventory Demand & Reorder Estimates</div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-[var(--bg-elevated)]/60 text-[var(--text-muted)]">
                    <tr>
                      <th className="text-left px-4 py-2">Product</th>
                      <th className="text-right px-4 py-2">Stock</th>
                      <th className="text-right px-4 py-2">Est./Mo</th>
                      <th className="text-right px-4 py-2">Reorder</th>
                      <th className="text-left px-4 py-2">Priority</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]">
                    {data.inventoryDemand.length === 0 ? (
                      <tr><td colSpan={5} className="px-4 py-5 text-center text-[var(--text-muted)]">Add products and invoices to compute demand.</td></tr>
                    ) : (
                      data.inventoryDemand.map((row) => (
                        <tr key={row.productId}>
                          <td className="px-4 py-2 font-medium">{row.name}</td>
                          <td className="px-4 py-2 text-right tabular-nums">{row.currentStock}</td>
                          <td className="px-4 py-2 text-right tabular-nums">{row.estimatedMonthlyDemand}</td>
                          <td className="px-4 py-2 text-right tabular-nums font-semibold">{row.suggestedReorder}</td>
                          <td className="px-4 py-2 uppercase">{row.priority}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="surface-card rounded-xl p-5 space-y-3">
              <h2 className="text-sm font-semibold">Saved Intelligence Reports</h2>
              {data.reports.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)]">No saved reports yet. Click "Statistical Summary" or "Generate AI Report".</p>
              ) : (
                data.reports.map((r) => (
                  <div key={r.id} className="p-3 rounded-lg border border-[var(--border-subtle)] space-y-2 text-xs">
                    <div className="flex justify-between text-[var(--text-muted)]">
                      <span className="uppercase">{r.source.replace(/_/g, ' ')}</span>
                      <span>{formatDate(r.createdAt)}</span>
                    </div>
                    <p className="text-[var(--text-primary)]">{r.summary}</p>
                    <ul className="list-disc pl-4 text-[var(--text-secondary)] space-y-0.5">
                      {r.recommendations.map((rec, i) => <li key={i}>{rec}</li>)}
                    </ul>
                    <div className="text-[11px] text-amber-300/80">{r.assumptionsNote}</div>
                  </div>
                ))
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
