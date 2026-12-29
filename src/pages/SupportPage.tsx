import React, { useEffect, useState } from 'react';
import { LifeBuoy, ShieldCheck } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { formatDate } from '../lib/format';
import type { PrivacySettings, SupportTicket } from '../platformTypes';

export function SupportPage() {
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [privacy, setPrivacy] = useState<PrivacySettings | null>(null);
  const [form, setForm] = useState({ subject: '', category: 'technical' as SupportTicket['category'], priority: 'normal' as SupportTicket['priority'], message: '' });
  const [msg, setMsg] = useState('');

  const loadAll = async () => {
    const [t, p] = await Promise.all([
      apiRequest<SupportTicket[]>('/api/support/tickets'),
      apiRequest<PrivacySettings>('/api/privacy/settings'),
    ]);
    setTickets(t);
    setPrivacy(p);
  };

  useEffect(() => {
    loadAll().catch((e) => setMsg(e instanceof Error ? e.message : 'Load failed.'));
  }, []);

  const handleSubmitTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg('');
    try {
      await apiRequest('/api/support/tickets', { method: 'POST', body: JSON.stringify(form) });
      setForm({ subject: '', category: 'technical', priority: 'normal', message: '' });
      setMsg('Support ticket submitted.');
      await loadAll();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Ticket submission failed.');
    }
  };

  const handleSavePrivacy = async () => {
    if (!privacy) return;
    setMsg('');
    try {
      await apiRequest('/api/privacy/settings', {
        method: 'PUT',
        body: JSON.stringify({
          analyticsConsent: privacy.analyticsConsent,
          marketingConsent: privacy.marketingConsent,
          aiProcessingConsent: privacy.aiProcessingConsent,
          dataRetentionDays: Number(privacy.dataRetentionDays),
        }),
      });
      setMsg('DPDP privacy and retention settings saved.');
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Save failed.');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
          <LifeBuoy className="w-6 h-6 text-[var(--accent-primary)]" />
          Support, Help Center & DPDP Privacy
        </h1>
        <p className="text-sm text-[var(--text-secondary)] mt-1">
          Submit support tickets, review platform status honesty, and manage DPDP consent and data retention controls.
        </p>
      </div>

      {msg && <div className="p-3 rounded-lg text-xs border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60">{msg}</div>}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <form onSubmit={handleSubmitTicket} className="surface-card rounded-xl p-5 space-y-3">
          <h2 className="text-sm font-semibold">Open a Support Ticket</h2>
          <input required minLength={4} value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} placeholder="Subject" className="input-field w-full rounded-lg px-3 py-2 text-xs" />
          <div className="grid grid-cols-2 gap-2">
            <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value as SupportTicket['category'] })} className="input-field rounded-lg px-3 py-2 text-xs">
              <option value="technical">Technical</option><option value="billing">Billing</option><option value="ai">AI Features</option><option value="account">Account</option><option value="feature">Feature Request</option>
            </select>
            <select value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value as SupportTicket['priority'] })} className="input-field rounded-lg px-3 py-2 text-xs">
              <option value="low">Low</option><option value="normal">Normal</option><option value="high">High</option>
            </select>
          </div>
          <textarea required minLength={10} rows={4} value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} placeholder="Describe your issue or question..." className="input-field w-full rounded-lg px-3 py-2 text-xs" />
          <button type="submit" className="px-4 py-2 rounded-lg text-xs font-semibold bg-[var(--accent-primary)] text-white">Submit Ticket</button>
        </form>

        {privacy && (
          <div className="surface-card rounded-xl p-5 space-y-4">
            <h2 className="text-sm font-semibold flex items-center gap-2"><ShieldCheck className="w-4 h-4 text-emerald-400" /> Privacy, Consent & Retention (DPDP Ready)</h2>
            <div className="space-y-2.5 text-xs">
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={privacy.analyticsConsent} onChange={(e) => setPrivacy({ ...privacy, analyticsConsent: e.target.checked })} />
                <span>Allow internal workspace analytics summaries</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={privacy.aiProcessingConsent} onChange={(e) => setPrivacy({ ...privacy, aiProcessingConsent: e.target.checked })} />
                <span>Allow server-side Gemini AI processing for requested reports</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={privacy.marketingConsent} onChange={(e) => setPrivacy({ ...privacy, marketingConsent: e.target.checked })} />
                <span>Opt in to product updates and announcements</span>
              </label>
              <div className="pt-2">
                <label className="block text-[var(--text-muted)] mb-1">Data Retention Policy (days: 30–3650)</label>
                <input type="number" min={30} max={3650} value={privacy.dataRetentionDays} onChange={(e) => setPrivacy({ ...privacy, dataRetentionDays: Number(e.target.value) })} className="input-field w-40 rounded-lg px-3 py-1.5 text-xs" />
              </div>
            </div>
            <button type="button" onClick={handleSavePrivacy} className="px-4 py-2 rounded-lg text-xs font-semibold bg-[var(--accent-primary)] text-white">Save Privacy Settings</button>
            <p className="text-[11px] text-[var(--text-muted)]">Full workspace JSON export and complete account deletion remain available in Settings.</p>
          </div>
        )}
      </div>

      <div className="surface-card rounded-xl p-5 space-y-3">
        <h2 className="text-sm font-semibold">Your Tickets ({tickets.length})</h2>
        {tickets.length === 0 ? (
          <p className="text-xs text-[var(--text-muted)]">No tickets opened yet.</p>
        ) : (
          <div className="space-y-2 text-xs">
            {tickets.map((t) => (
              <div key={t.id} className="p-3 rounded-lg bg-[var(--bg-elevated)]/40 space-y-1">
                <div className="flex justify-between font-medium"><span>{t.subject}</span><span className="uppercase text-[var(--text-muted)]">{t.status} · {formatDate(t.createdAt)}</span></div>
                <p className="text-[var(--text-secondary)]">{t.message}</p>
                {t.adminReply && <div className="mt-1 p-2 rounded bg-emerald-500/10 text-emerald-300">Admin reply: {t.adminReply}</div>}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
