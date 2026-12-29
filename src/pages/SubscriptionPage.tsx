import React, { useEffect, useState } from 'react';
import { Crown, Check, AlertCircle } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { formatDate } from '../lib/format';
import type { BusinessSubscription, PlanCode, SubscriptionPlanDef } from '../platformTypes';

interface UsageData {
  planCode: PlanCode;
  planName: string;
  usageMonth: string;
  usage: Record<string, { used: number; limit: number }>;
}

export function SubscriptionPage() {
  const [plans, setPlans] = useState<SubscriptionPlanDef[]>([]);
  const [sub, setSub] = useState<BusinessSubscription | null>(null);
  const [usage, setUsage] = useState<UsageData | null>(null);
  const [cycle, setCycle] = useState<'monthly' | 'annual'>('monthly');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [cancelModal, setCancelModal] = useState(false);

  const loadAll = async () => {
    try {
      const [p, c, u] = await Promise.all([
        apiRequest<SubscriptionPlanDef[]>('/api/subscriptions/plans'),
        apiRequest<{ subscription: BusinessSubscription }>('/api/subscriptions/current'),
        apiRequest<UsageData>('/api/subscriptions/usage'),
      ]);
      setPlans(p);
      setSub(c.subscription);
      setUsage(u);
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : 'Failed to load subscription.' });
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const handleSelectPlan = async (plan: SubscriptionPlanDef, startTrial: boolean) => {
    setMsg(null);
    try {
      await apiRequest('/api/subscriptions/change-plan', {
        method: 'POST',
        body: JSON.stringify({ planCode: plan.code, billingCycle: cycle, startTrial }),
      });
      setMsg({ ok: true, text: `Updated workspace to ${plan.name} (${startTrial ? '14-day trial' : cycle}).` });
      await loadAll();
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : 'Could not change plan.' });
    }
  };

  const handleCancel = async () => {
    try {
      await apiRequest('/api/subscriptions/cancel', { method: 'POST' });
      setCancelModal(false);
      setMsg({ ok: true, text: 'Subscription renewal cancelled.' });
      await loadAll();
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : 'Cancel failed.' });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <Crown className="w-6 h-6 text-[var(--accent-primary)]" />
            Subscription & Billing
          </h1>
          <p className="text-sm text-[var(--text-secondary)] mt-1">
            Server-enforced plan quotas, monthly/annual billing options, 14-day trials, and billing history.
          </p>
        </div>
        <div className="flex items-center gap-2 bg-[var(--bg-elevated)] p-1 rounded-lg">
          <button type="button" onClick={() => setCycle('monthly')} className={`px-3 py-1.5 rounded-md text-xs font-medium ${cycle === 'monthly' ? 'bg-[var(--accent-primary)] text-white' : 'text-[var(--text-secondary)]'}`}>Monthly</button>
          <button type="button" onClick={() => setCycle('annual')} className={`px-3 py-1.5 rounded-md text-xs font-medium ${cycle === 'annual' ? 'bg-[var(--accent-primary)] text-white' : 'text-[var(--text-secondary)]'}`}>Annual</button>
        </div>
      </div>

      {msg && (
        <div className={`p-3 rounded-lg text-xs border flex items-center gap-2 ${msg.ok ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300' : 'bg-amber-500/10 border-amber-500/30 text-amber-200'}`}>
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{msg.text}</span>
        </div>
      )}

      {usage && sub && (
        <div className="surface-card rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-xs text-[var(--text-muted)]">Current Plan</div>
              <div className="text-lg font-bold capitalize">{usage.planName} · <span className="text-sm font-medium text-emerald-400">{sub.status}</span></div>
            </div>
            {sub.planCode !== 'free' && sub.status !== 'cancelled' && (
              <button type="button" onClick={() => setCancelModal(true)} className="px-3 py-1.5 rounded-lg text-xs text-rose-400 border border-rose-500/30 hover:bg-rose-500/10">
                Cancel Renewal
              </button>
            )}
          </div>
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
            {Object.entries(usage.usage).map(([key, stat]) => {
              const pct = Math.min(100, Math.round((stat.used / Math.max(1, stat.limit)) * 100));
              return (
                <div key={key} className="p-3 rounded-lg bg-[var(--bg-elevated)]/50 border border-[var(--border-subtle)]">
                  <div className="text-[11px] uppercase text-[var(--text-muted)]">{key}</div>
                  <div className="text-sm font-semibold tabular-nums mt-0.5">{stat.used} / {stat.limit}</div>
                  <div className="h-1.5 bg-[var(--bg-canvas)] rounded-full mt-2 overflow-hidden">
                    <div className={`h-full rounded-full ${pct >= 90 ? 'bg-rose-500' : 'bg-[var(--accent-primary)]'}`} style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-4">
        {plans.map((p) => {
          const isCurrent = sub?.planCode === p.code;
          const price = cycle === 'annual' ? p.annualPriceInr : p.monthlyPriceInr;
          return (
            <div key={p.code} className={`surface-card rounded-xl p-4 flex flex-col justify-between gap-4 ${isCurrent ? 'ring-2 ring-[var(--accent-primary)]' : ''}`}>
              <div className="space-y-2">
                <div className="font-bold text-base">{p.name}</div>
                <div className="text-2xl font-extrabold tabular-nums">₹{price.toLocaleString('en-IN')}<span className="text-xs font-normal text-[var(--text-muted)]">/{cycle === 'annual' ? 'yr' : 'mo'}</span></div>
                <p className="text-xs text-[var(--text-secondary)]">{p.description}</p>
                <ul className="space-y-1.5 pt-2 text-xs text-[var(--text-secondary)]">
                  {p.features.map((f) => (
                    <li key={f} className="flex items-start gap-1.5"><Check className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" /><span>{f}</span></li>
                  ))}
                </ul>
              </div>
              <div className="space-y-2">
                {isCurrent ? (
                  <div className="w-full py-2 text-center rounded-lg text-xs font-semibold bg-[var(--bg-elevated)] text-[var(--text-muted)]">Current Plan</div>
                ) : price === 0 ? (
                  <button type="button" onClick={() => handleSelectPlan(p, false)} className="w-full py-2 rounded-lg text-xs font-semibold border border-[var(--border-subtle)] hover:bg-[var(--bg-elevated)]">Switch to Free</button>
                ) : (
                  <button type="button" onClick={() => handleSelectPlan(p, true)} className="w-full py-2 rounded-lg text-xs font-semibold bg-[var(--accent-primary)] text-white">Start 14-Day Trial</button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {sub && (
        <div className="surface-card rounded-xl overflow-hidden">
          <div className="px-5 py-3 border-b border-[var(--border-subtle)] text-sm font-semibold">Billing History</div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-[var(--bg-elevated)]/60 text-[var(--text-muted)]">
                <tr>
                  <th className="text-left px-4 py-2.5">Plan</th>
                  <th className="text-left px-4 py-2.5">Cycle</th>
                  <th className="text-right px-4 py-2.5">Amount</th>
                  <th className="text-left px-4 py-2.5">Status</th>
                  <th className="text-left px-4 py-2.5">Reference</th>
                  <th className="text-left px-4 py-2.5">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {sub.billingHistory.length === 0 ? (
                  <tr><td colSpan={6} className="px-4 py-5 text-center text-[var(--text-muted)]">No billing events yet.</td></tr>
                ) : (
                  sub.billingHistory.map((ev) => (
                    <tr key={ev.id}>
                      <td className="px-4 py-2.5 capitalize">{ev.planCode}</td>
                      <td className="px-4 py-2.5 capitalize">{ev.billingCycle}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums">₹{ev.amount.toLocaleString('en-IN')}</td>
                      <td className="px-4 py-2.5 capitalize">{ev.status}</td>
                      <td className="px-4 py-2.5 font-mono text-[11px]">{ev.paymentReference}</td>
                      <td className="px-4 py-2.5">{formatDate(ev.createdAt)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {cancelModal && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="surface-card rounded-xl max-w-sm w-full p-5 space-y-4">
            <h3 className="text-sm font-semibold">Cancel Subscription Renewal?</h3>
            <p className="text-xs text-[var(--text-secondary)]">Your workspace records remain safe and accessible under Free tier limits.</p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setCancelModal(false)} className="px-3 py-1.5 rounded-lg text-xs border border-[var(--border-subtle)]">Keep Plan</button>
              <button type="button" onClick={handleCancel} className="px-3 py-1.5 rounded-lg text-xs bg-rose-600 text-white">Confirm Cancel</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
