import React, { useEffect, useState } from 'react';
import { ShieldAlert, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { formatDate } from '../lib/format';
import type { PlanCode, SupportTicket } from '../platformTypes';

interface AdminOverview {
  totalBusinesses: number;
  activeBusinesses: number;
  suspendedBusinesses: number;
  totalUsers: number;
  totalInvoicesAggregate: number;
  totalAiCallsThisMonth: number;
  openSupportTickets: number;
  planDistribution: Record<string, number>;
  recentAuditLogs: Array<{ id: string; action: string; summary: string; createdAt: string }>;
}

interface AdminBusinessRow {
  id: string;
  businessName: string;
  category: string;
  city: string;
  status: 'active' | 'suspended';
  planCode: PlanCode;
  invoiceCount: number;
  productCount: number;
  aiCallsUsed: number;
  createdAt: string;
}

export function AdminPage() {
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [businesses, setBusinesses] = useState<AdminBusinessRow[]>([]);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [err, setErr] = useState('');
  const [notice, setNotice] = useState('');
  const [confirmBiz, setConfirmBiz] = useState<{ biz: AdminBusinessRow; next: 'active' | 'suspended' } | null>(null);
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});

  const loadAll = async () => {
    setErr('');
    try {
      const [ov, bz, tk] = await Promise.all([
        apiRequest<AdminOverview>('/api/admin/overview'),
        apiRequest<AdminBusinessRow[]>('/api/admin/businesses'),
        apiRequest<SupportTicket[]>('/api/admin/support-tickets'),
      ]);
      setOverview(ov);
      setBusinesses(bz);
      setTickets(tk);
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Super Admin access denied.');
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const handleConfirmStatus = async () => {
    if (!confirmBiz) return;
    try {
      await apiRequest(`/api/admin/businesses/${confirmBiz.biz.id}/status`, {
        method: 'PUT',
        body: JSON.stringify({ status: confirmBiz.next, reason: 'Admin governance action', confirmed: true }),
      });
      setNotice(`Workspace "${confirmBiz.biz.businessName}" set to ${confirmBiz.next}.`);
      setConfirmBiz(null);
      await loadAll();
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Status update failed.');
    }
  };

  const handlePlanChange = async (bizId: string, planCode: PlanCode) => {
    try {
      await apiRequest(`/api/admin/businesses/${bizId}/plan`, {
        method: 'PUT',
        body: JSON.stringify({ planCode }),
      });
      setNotice(`Assigned plan ${planCode}.`);
      await loadAll();
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Plan override failed.');
    }
  };

  const handleTicketReply = async (id: string, status: SupportTicket['status']) => {
    try {
      await apiRequest(`/api/admin/support-tickets/${id}`, {
        method: 'PUT',
        body: JSON.stringify({ status, adminReply: replyDrafts[id] || '' }),
      });
      setNotice('Support ticket updated.');
      await loadAll();
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Ticket update failed.');
    }
  };

  if (err && !overview) {
    return (
      <div className="surface-card rounded-xl p-8 text-center space-y-3">
        <ShieldAlert className="w-10 h-10 text-amber-400 mx-auto" />
        <h1 className="text-lg font-bold">Super Admin Restricted</h1>
        <p className="text-xs text-[var(--text-secondary)] max-w-md mx-auto">
          {err} Configure your account email in the server <code className="font-mono">SUPER_ADMIN_EMAILS</code> environment variable. No default admin password exists.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
          <ShieldAlert className="w-6 h-6 text-[var(--accent-primary)]" />
          Super Admin Dashboard
        </h1>
        <p className="text-sm text-[var(--text-secondary)] mt-1">
          Platform-wide aggregated metrics, workspace governance, plan overrides, support tickets, and audit trail — private customer PII is never exposed.
        </p>
      </div>

      {notice && (
        <div className="p-3 rounded-lg text-xs bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" /> {notice}
        </div>
      )}
      {err && (
        <div className="p-3 rounded-lg text-xs bg-rose-500/10 border border-rose-500/30 text-rose-300 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" /> {err}
        </div>
      )}

      {overview && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="surface-card rounded-xl p-4"><div className="text-xs text-[var(--text-muted)]">Businesses (Active/Susp.)</div><div className="text-2xl font-bold mt-1">{overview.totalBusinesses} <span className="text-xs text-[var(--text-muted)]">({overview.activeBusinesses}/{overview.suspendedBusinesses})</span></div></div>
          <div className="surface-card rounded-xl p-4"><div className="text-xs text-[var(--text-muted)]">Registered Users</div><div className="text-2xl font-bold mt-1">{overview.totalUsers}</div></div>
          <div className="surface-card rounded-xl p-4"><div className="text-xs text-[var(--text-muted)]">Aggregate Invoices / AI Calls</div><div className="text-2xl font-bold mt-1">{overview.totalInvoicesAggregate} / {overview.totalAiCallsThisMonth}</div></div>
          <div className="surface-card rounded-xl p-4"><div className="text-xs text-[var(--text-muted)]">Open Support Tickets</div><div className="text-2xl font-bold mt-1 text-amber-300">{overview.openSupportTickets}</div></div>
        </div>
      )}

      <div className="surface-card rounded-xl overflow-hidden">
        <div className="px-5 py-3 border-b border-[var(--border-subtle)] text-sm font-semibold">Tenant Workspaces (Aggregate Metadata Only)</div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-[var(--bg-elevated)]/60 text-[var(--text-muted)]">
              <tr>
                <th className="text-left px-4 py-2.5">Business</th>
                <th className="text-left px-4 py-2.5">Category</th>
                <th className="text-left px-4 py-2.5">Plan</th>
                <th className="text-right px-4 py-2.5">Invoices</th>
                <th className="text-right px-4 py-2.5">AI Calls</th>
                <th className="text-left px-4 py-2.5">Status</th>
                <th className="text-right px-4 py-2.5">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {businesses.map((b) => (
                <tr key={b.id}>
                  <td className="px-4 py-2.5 font-medium">{b.businessName}</td>
                  <td className="px-4 py-2.5">{b.category}</td>
                  <td className="px-4 py-2.5">
                    <select value={b.planCode} onChange={(e) => handlePlanChange(b.id, e.target.value as PlanCode)} className="input-field rounded px-2 py-1 text-xs">
                      {(['free', 'starter', 'professional', 'business', 'enterprise'] as PlanCode[]).map((pc) => (
                        <option key={pc} value={pc}>{pc}</option>
                      ))}
                    </select>
                  </td>
                  <td className="px-4 py-2.5 text-right tabular-nums">{b.invoiceCount}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums">{b.aiCallsUsed}</td>
                  <td className="px-4 py-2.5 capitalize">{b.status}</td>
                  <td className="px-4 py-2.5 text-right">
                    <button
                      type="button"
                      onClick={() => setConfirmBiz({ biz: b, next: b.status === 'suspended' ? 'active' : 'suspended' })}
                      className={b.status === 'suspended' ? 'text-emerald-400 hover:underline' : 'text-rose-400 hover:underline'}
                    >
                      {b.status === 'suspended' ? 'Activate' : 'Suspend'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="surface-card rounded-xl p-5 space-y-3">
          <h2 className="text-sm font-semibold">Support Tickets</h2>
          {tickets.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)]">No support tickets submitted yet.</p>
          ) : (
            tickets.map((t) => (
              <div key={t.id} className="p-3 rounded-lg border border-[var(--border-subtle)] space-y-2 text-xs">
                <div className="flex justify-between font-medium"><span>{t.subject}</span><span className="uppercase text-[var(--text-muted)]">{t.status}</span></div>
                <p className="text-[var(--text-secondary)]">{t.message}</p>
                <div className="flex gap-2">
                  <input type="text" value={replyDrafts[t.id] || ''} onChange={(e) => setReplyDrafts((prev) => ({ ...prev, [t.id]: e.target.value }))} placeholder="Reply message..." className="input-field flex-1 rounded px-2.5 py-1 text-xs" />
                  <button type="button" onClick={() => handleTicketReply(t.id, 'resolved')} className="px-2.5 py-1 rounded bg-emerald-600 text-white text-xs">Resolve</button>
                </div>
              </div>
            ))
          )}
        </div>

        <div className="surface-card rounded-xl p-5 space-y-3">
          <h2 className="text-sm font-semibold">Recent Admin Audit Logs</h2>
          {(overview?.recentAuditLogs || []).length === 0 ? (
            <p className="text-xs text-[var(--text-muted)]">No admin actions recorded yet.</p>
          ) : (
            <div className="space-y-2 text-xs">
              {overview!.recentAuditLogs.map((l) => (
                <div key={l.id} className="p-2.5 rounded bg-[var(--bg-elevated)]/40 flex justify-between gap-2">
                  <span>{l.summary}</span>
                  <span className="text-[var(--text-muted)] shrink-0">{formatDate(l.createdAt)}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {confirmBiz && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="surface-card rounded-xl max-w-sm w-full p-5 space-y-4">
            <h3 className="text-sm font-semibold">Confirm Workspace {confirmBiz.next === 'suspended' ? 'Suspension' : 'Activation'}</h3>
            <p className="text-xs text-[var(--text-secondary)]">Set <strong>{confirmBiz.biz.businessName}</strong> to <strong>{confirmBiz.next}</strong>? This action is recorded in the admin audit log.</p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setConfirmBiz(null)} className="px-3 py-1.5 rounded-lg text-xs border border-[var(--border-subtle)]">Cancel</button>
              <button type="button" onClick={handleConfirmStatus} className="px-3 py-1.5 rounded-lg text-xs bg-[var(--accent-primary)] text-white">Confirm</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
