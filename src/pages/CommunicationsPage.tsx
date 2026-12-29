import React, { useEffect, useState } from 'react';
import { Mail, Send, RefreshCw, AlertCircle, CheckCircle2 } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { useApp } from '../context/AppContext';
import { formatDate } from '../lib/format';
import type { Language } from '../types';
import type { CommChannel, CommPreferences, CommProviderName, NotificationDelivery } from '../platformTypes';

interface CommCfgPublic {
  id: string;
  channel: CommChannel;
  provider: CommProviderName;
  senderIdentity: string;
  apiKeyConfigured: boolean;
  enabled: boolean;
  connectionStatus: 'not_connected' | 'configured_unverified' | 'error';
}

interface TemplateItem {
  key: string;
  label: string;
  language: Language;
  subject: string;
  body: string;
}

export function CommunicationsPage() {
  const { language } = useApp();
  const [configs, setConfigs] = useState<CommCfgPublic[]>([]);
  const [templates, setTemplates] = useState<TemplateItem[]>([]);
  const [history, setHistory] = useState<NotificationDelivery[]>([]);
  const [prefs, setPrefs] = useState<CommPreferences | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const [channel, setChannel] = useState<CommChannel>('email');
  const [provider, setProvider] = useState<CommProviderName>('resend');
  const [senderIdentity, setSenderIdentity] = useState('');
  const [apiKey, setApiKey] = useState('');

  const [sendChannel, setSendChannel] = useState<CommChannel>('email');
  const [sendTemplate, setSendTemplate] = useState('payment_reminder');
  const [sendLang, setSendLang] = useState<Language>(language);
  const [recipient, setRecipient] = useState('');

  const loadAll = async () => {
    try {
      const [c, t, h, p] = await Promise.all([
        apiRequest<CommCfgPublic[]>('/api/communications/config'),
        apiRequest<TemplateItem[]>(`/api/communications/templates?language=${sendLang}`),
        apiRequest<NotificationDelivery[]>('/api/communications/history'),
        apiRequest<CommPreferences>('/api/communications/preferences'),
      ]);
      setConfigs(c);
      setTemplates(t);
      setHistory(h);
      setPrefs(p);
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : 'Failed to load communications.' });
    }
  };

  useEffect(() => {
    loadAll();
  }, [sendLang]);

  const handleSaveProvider = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    try {
      await apiRequest('/api/communications/config', {
        method: 'PUT',
        body: JSON.stringify({ channel, provider, senderIdentity, apiKey, enabled: true }),
      });
      setApiKey('');
      setMsg({ ok: true, text: `${provider} saved as configured (unverified until live dispatch is activated).` });
      await loadAll();
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : 'Save failed.' });
    }
  };

  const handleSavePrefs = async (next: CommPreferences) => {
    setPrefs(next);
    try {
      await apiRequest('/api/communications/preferences', {
        method: 'PUT',
        body: JSON.stringify({
          emailOptIn: next.emailOptIn,
          whatsappOptIn: next.whatsappOptIn,
          smsOptIn: next.smsOptIn,
          autoPaymentReminders: next.autoPaymentReminders,
          autoLowStockAlerts: next.autoLowStockAlerts,
          autoRenewalReminders: next.autoRenewalReminders,
        }),
      });
      setMsg({ ok: true, text: 'Consent & notification preferences saved.' });
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : 'Update failed.' });
    }
  };

  const handleSendDraft = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!recipient.trim()) return;
    setMsg(null);
    try {
      const rec = await apiRequest<NotificationDelivery>('/api/communications/send', {
        method: 'POST',
        body: JSON.stringify({ channel: sendChannel, templateKey: sendTemplate, recipient: recipient.trim(), language: sendLang }),
      });
      setRecipient('');
      setMsg({ ok: true, text: `Status: ${rec.status.toUpperCase()}. ${rec.errorMessage || 'Recorded in history.'}` });
      await loadAll();
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : 'Could not queue message.' });
    }
  };

  const handleRetry = async (id: string) => {
    try {
      await apiRequest(`/api/communications/history/${id}/retry`, { method: 'POST' });
      await loadAll();
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : 'Retry failed.' });
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
          <Mail className="w-6 h-6 text-[var(--accent-primary)]" />
          Communications & Templates
        </h1>
        <p className="text-sm text-[var(--text-secondary)] mt-1">
          Multilingual (EN / TE / HI) email, WhatsApp, and SMS provider settings, opt-out consent, draft queue, and honest delivery logs.
        </p>
      </div>

      {msg && (
        <div className={`p-3 rounded-lg text-xs flex items-center gap-2 border ${msg.ok ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300' : 'bg-rose-500/10 border-rose-500/30 text-rose-300'}`}>
          {msg.ok ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />}
          <span>{msg.text}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <form onSubmit={handleSaveProvider} className="surface-card rounded-xl p-5 space-y-3">
          <h2 className="text-sm font-semibold">Provider Configuration (Encrypted)</h2>
          <div className="grid grid-cols-2 gap-3">
            <select value={channel} onChange={(e) => setChannel(e.target.value as CommChannel)} className="input-field rounded-lg px-3 py-2 text-xs">
              <option value="email">Email</option>
              <option value="whatsapp">WhatsApp</option>
              <option value="sms">SMS</option>
            </select>
            <select value={provider} onChange={(e) => setProvider(e.target.value as CommProviderName)} className="input-field rounded-lg px-3 py-2 text-xs">
              <option value="resend">Resend</option>
              <option value="sendgrid">SendGrid</option>
              <option value="whatsapp_business">WhatsApp Business</option>
              <option value="sms_provider">SMS Provider</option>
            </select>
          </div>
          <input type="text" value={senderIdentity} onChange={(e) => setSenderIdentity(e.target.value)} placeholder="Sender email or phone ID" className="input-field w-full rounded-lg px-3 py-2 text-xs" />
          <input type="password" value={apiKey} onChange={(e) => setApiKey(e.target.value)} placeholder="Provider API key (stored encrypted)" className="input-field w-full rounded-lg px-3 py-2 text-xs" />
          <button type="submit" className="px-4 py-2 rounded-lg text-xs font-semibold bg-[var(--accent-primary)] text-white">Save Provider</button>
          <div className="pt-2 space-y-1.5">
            {configs.length === 0 ? (
              <div className="text-xs text-[var(--text-muted)]">No providers configured — messages save as NOT CONNECTED / DRAFT only.</div>
            ) : (
              configs.map((c) => (
                <div key={c.id} className="flex items-center justify-between text-xs p-2 rounded bg-[var(--bg-elevated)]/50">
                  <span className="capitalize">{c.channel} · {c.provider}</span>
                  <span className="text-amber-300">{c.connectionStatus}</span>
                </div>
              ))
            )}
          </div>
        </form>

        <form onSubmit={handleSendDraft} className="surface-card rounded-xl p-5 space-y-3">
          <h2 className="text-sm font-semibold flex items-center gap-2"><Send className="w-4 h-4 text-[var(--accent-primary)]" /> Queue / Draft Notification</h2>
          <div className="grid grid-cols-3 gap-2">
            <select value={sendChannel} onChange={(e) => setSendChannel(e.target.value as CommChannel)} className="input-field rounded-lg px-2.5 py-2 text-xs">
              <option value="email">Email</option>
              <option value="whatsapp">WhatsApp</option>
              <option value="sms">SMS</option>
            </select>
            <select value={sendLang} onChange={(e) => setSendLang(e.target.value as Language)} className="input-field rounded-lg px-2.5 py-2 text-xs">
              <option value="en">English</option>
              <option value="te">తెలుగు</option>
              <option value="hi">हिन्दी</option>
            </select>
            <select value={sendTemplate} onChange={(e) => setSendTemplate(e.target.value)} className="input-field rounded-lg px-2.5 py-2 text-xs">
              {templates.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
            </select>
          </div>
          <input type="text" value={recipient} onChange={(e) => setRecipient(e.target.value)} placeholder="Recipient email or phone" className="input-field w-full rounded-lg px-3 py-2 text-xs" />
          <button type="submit" disabled={!recipient.trim()} className="px-4 py-2 rounded-lg text-xs font-semibold bg-[var(--accent-primary)] text-white disabled:opacity-40">Create Draft Entry</button>

          {prefs && (
            <div className="pt-3 border-t border-[var(--border-subtle)] grid grid-cols-2 gap-2 text-xs">
              {(
                [
                  ['emailOptIn', 'Email Opt-In'],
                  ['whatsappOptIn', 'WhatsApp Opt-In'],
                  ['smsOptIn', 'SMS Opt-In'],
                  ['autoLowStockAlerts', 'Auto Low-Stock'],
                ] as Array<[keyof CommPreferences, string]>
              ).map(([key, label]) => (
                <label key={key} className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(prefs[key])}
                    onChange={(e) => handleSavePrefs({ ...prefs, [key]: e.target.checked })}
                  />
                  <span>{label}</span>
                </label>
              ))}
            </div>
          )}
        </form>
      </div>

      <div className="surface-card rounded-xl overflow-hidden">
        <div className="px-5 py-3 border-b border-[var(--border-subtle)] text-sm font-semibold">Delivery History</div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-[var(--bg-elevated)]/60 text-[var(--text-muted)]">
              <tr>
                <th className="text-left px-4 py-2.5">Channel</th>
                <th className="text-left px-4 py-2.5">Template</th>
                <th className="text-left px-4 py-2.5">Recipient</th>
                <th className="text-left px-4 py-2.5">Status</th>
                <th className="text-left px-4 py-2.5">Note</th>
                <th className="text-left px-4 py-2.5">Date</th>
                <th className="text-right px-4 py-2.5">Retry</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {history.length === 0 ? (
                <tr><td colSpan={7} className="px-4 py-6 text-center text-[var(--text-muted)]">No notifications queued yet.</td></tr>
              ) : (
                history.map((h) => (
                  <tr key={h.id}>
                    <td className="px-4 py-2.5 uppercase">{h.channel}</td>
                    <td className="px-4 py-2.5">{h.templateKey} ({h.language})</td>
                    <td className="px-4 py-2.5">{h.recipient}</td>
                    <td className="px-4 py-2.5 font-medium">{h.status}</td>
                    <td className="px-4 py-2.5 text-[var(--text-muted)] max-w-xs truncate">{h.errorMessage}</td>
                    <td className="px-4 py-2.5">{formatDate(h.createdAt)}</td>
                    <td className="px-4 py-2.5 text-right">
                      <button type="button" onClick={() => handleRetry(h.id)} className="inline-flex items-center gap-1 text-[var(--accent-primary)] hover:underline">
                        <RefreshCw className="w-3 h-3" /> Retry
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
