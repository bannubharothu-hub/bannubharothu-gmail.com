import React, { useCallback, useEffect, useState } from 'react';
import { format } from 'date-fns';
import { Copy, Send } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiRequest } from '../lib/api';
import { formatCurrency, formatDate } from '../lib/format';
import type { Invoice, Language, Reminder } from '../types';

function buildTemplate(lang: Language, businessName: string, invoice: Invoice, currency: string): string {
  const amt = formatCurrency(invoice.balanceDue, currency as 'INR');
  const due = formatDate(invoice.dueDate);
  if (lang === 'te') {
    return `నమస్కారం ${invoice.customerName} గారు, ${businessName} నుండి ఇన్‌వాయిస్ ${invoice.invoiceNumber} కు సంబంధించిన ${amt} బకాయి చెల్లింపు గడువు ${due}. దయచేసి వీలైనంత త్వరగా చెల్లించగలరు. ధన్యవాదాలు.`;
  }
  if (lang === 'hi') {
    return `नमस्ते ${invoice.customerName} जी, ${businessName} के चालान ${invoice.invoiceNumber} की बकाया राशि ${amt} है, जिसकी देय तिथि ${due} है। कृपया समय पर भुगतान करें। धन्यवाद।`;
  }
  return `Hello ${invoice.customerName}, this is a gentle reminder from ${businessName} regarding invoice ${invoice.invoiceNumber} for ${amt}, due on ${due}. Please let us know if you have any questions. Thank you.`;
}

export function RemindersPage() {
  const { business, t, language, toast } = useApp();
  const currency = business?.currency || 'INR';

  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'all' | 'upcoming' | 'due_today' | 'overdue' | 'paid'>('all');

  const [selected, setSelected] = useState<Invoice | null>(null);
  const [channel, setChannel] = useState<'manual' | 'email_draft' | 'whatsapp_draft'>('manual');
  const [remLang, setRemLang] = useState<Language>(language);
  const [message, setMessage] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ invoices: Invoice[]; reminders: Reminder[] }>('/api/reminders');
      setInvoices(res.invoices);
      setReminders(res.reminders);
    } catch (err) {
      toast('error', err instanceof Error ? err.message : 'Failed to load payment reminders.');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const today = format(new Date(), 'yyyy-MM-dd');
  const getReminderState = (inv: Invoice) => {
    if (inv.balanceDue <= 0) return 'paid';
    if (inv.dueDate < today) return 'overdue';
    if (inv.dueDate === today) return 'due_today';
    return 'upcoming';
  };

  const filteredInvoices = invoices.filter((inv) => filter === 'all' || getReminderState(inv) === filter);

  const openReminder = (inv: Invoice) => {
    setSelected(inv);
    setRemLang(language);
    setMessage(buildTemplate(language, business?.businessName || 'Our Business', inv, currency));
  };

  const handleSaveReminder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    try {
      await apiRequest('/api/reminders', {
        method: 'POST',
        body: JSON.stringify({
          invoiceId: selected.id,
          channel,
          language: remLang,
          message,
          approveNow: true,
        }),
      });
      toast('success', 'Reminder approved and logged.');
      setSelected(null);
      loadData();
    } catch (err) {
      toast('error', err instanceof Error ? err.message : 'Could not log reminder.');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight">{t.modules.remindersTitle}</h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">{t.modules.remindersSub}</p>
      </div>

      <div className="rounded-xl border border-[var(--semantic-warning)]/30 bg-[var(--semantic-warning)]/10 px-4 py-3 text-xs text-[var(--semantic-warning)]">
        {t.reminders.noChannelNote}
      </div>

      <div className="surface-card rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap gap-2">
          {[
            { key: 'all', label: t.all },
            { key: 'overdue', label: t.reminders.overdue },
            { key: 'due_today', label: t.reminders.dueToday },
            { key: 'upcoming', label: t.reminders.upcoming },
            { key: 'paid', label: t.reminders.paid },
          ].map((f) => (
            <button
              key={f.key}
              type="button"
              onClick={() => setFilter(f.key as typeof filter)}
              className={`px-3 py-1 rounded-md text-xs font-medium ${
                filter === f.key ? 'bg-[var(--accent-primary)]/18 text-[var(--accent-primary)]' : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        {loading ? (
          <p className="py-10 text-center text-sm text-[var(--text-muted)]">{t.loading}</p>
        ) : filteredInvoices.length === 0 ? (
          <p className="py-10 text-center text-sm text-[var(--text-muted)]">{t.noData}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-[var(--text-muted)] border-b border-[var(--border-subtle)]">
                <tr>
                  <th className="py-2 pr-4">Invoice</th>
                  <th className="py-2 pr-4">Customer</th>
                  <th className="py-2 pr-4">Due Date</th>
                  <th className="py-2 pr-4 text-right">Balance Due</th>
                  <th className="py-2 pr-4">Reminder State</th>
                  <th className="py-2 text-right">{t.actions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {filteredInvoices.map((inv) => {
                  const st = getReminderState(inv);
                  return (
                    <tr key={inv.id}>
                      <td className="py-3 pr-4 font-mono text-xs">{inv.invoiceNumber}</td>
                      <td className="py-3 pr-4">{inv.customerName}</td>
                      <td className="py-3 pr-4 text-xs text-[var(--text-secondary)]">{formatDate(inv.dueDate)}</td>
                      <td className="py-3 pr-4 text-right font-mono tabular-nums">{formatCurrency(inv.balanceDue, currency)}</td>
                      <td
                        className={`py-3 pr-4 text-xs font-semibold ${
                          st === 'paid'
                            ? 'text-[var(--semantic-success)]'
                            : st === 'overdue'
                              ? 'text-[var(--semantic-danger)]'
                              : st === 'due_today'
                                ? 'text-[var(--semantic-warning)]'
                                : 'text-[var(--accent-secondary)]'
                        }`}
                      >
                        {st === 'due_today' ? t.reminders.dueToday : st === 'overdue' ? t.reminders.overdue : st === 'paid' ? t.reminders.paid : t.reminders.upcoming}
                      </td>
                      <td className="py-3 text-right">
                        {inv.balanceDue > 0 && (
                          <button
                            type="button"
                            onClick={() => openReminder(inv)}
                            className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--accent-primary)] hover:underline"
                          >
                            <Send className="w-3.5 h-3.5" /> Prepare Reminder
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Reminder History */}
      <div className="surface-card rounded-xl p-5">
        <h2 className="font-display text-base font-semibold mb-4">Reminder History ({reminders.length})</h2>
        {reminders.length === 0 ? (
          <p className="text-xs text-[var(--text-muted)]">No reminders logged yet.</p>
        ) : (
          <div className="divide-y divide-[var(--border-subtle)] space-y-2">
            {reminders.map((r) => (
              <div key={r.id} className="pt-3 first:pt-0 text-xs flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                <div className="space-y-1 max-w-2xl">
                  <div className="font-semibold">
                    {r.invoiceNumber} · {r.customerName} · {r.channel.replace('_', ' ')} ({r.language.toUpperCase()})
                  </div>
                  <p className="text-[var(--text-secondary)]">{r.message}</p>
                  <div className="text-[11px] text-[var(--text-muted)]">{r.deliveryNote}</div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-[11px] text-[var(--text-muted)]">{formatDate(r.createdAt)}</span>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(r.message);
                      toast('success', t.copied);
                    }}
                    className="p-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    title={t.copy}
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {selected && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-black/65 flex items-center justify-center p-4">
          <form onSubmit={handleSaveReminder} className="surface-card rounded-2xl max-w-lg w-full p-6 space-y-4">
            <h3 className="font-display text-lg font-semibold">{t.reminders.previewMessage}</h3>
            <p className="text-xs text-[var(--text-secondary)]">
              {selected.invoiceNumber} · {selected.customerName} · {formatCurrency(selected.balanceDue, currency)}
            </p>
            <div className="grid grid-cols-2 gap-3">
              <select value={channel} onChange={(e) => setChannel(e.target.value as typeof channel)} className="input-field rounded-lg px-3 py-2 text-sm">
                <option value="manual">{t.reminders.manualFollowUp}</option>
                <option value="email_draft">{t.reminders.emailDraft}</option>
                <option value="whatsapp_draft">{t.reminders.whatsappDraft}</option>
              </select>
              <select
                value={remLang}
                onChange={(e) => {
                  const next = e.target.value as Language;
                  setRemLang(next);
                  setMessage(buildTemplate(next, business?.businessName || 'Our Business', selected, currency));
                }}
                className="input-field rounded-lg px-3 py-2 text-sm"
              >
                <option value="en">English</option>
                <option value="te">తెలుగు</option>
                <option value="hi">हिन्दी</option>
              </select>
            </div>
            <textarea rows={4} required value={message} onChange={(e) => setMessage(e.target.value)} className="input-field w-full rounded-lg px-3 py-2 text-sm leading-relaxed" />
            <div className="flex justify-between items-center">
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(message);
                  toast('success', t.copied);
                }}
                className="text-xs text-[var(--accent-primary)] hover:underline inline-flex items-center gap-1"
              >
                <Copy className="w-3.5 h-3.5" /> Copy Message
              </button>
              <div className="flex gap-2">
                <button type="button" onClick={() => setSelected(null)} className="px-4 py-2 rounded-lg border border-[var(--border-strong)] text-sm">{t.cancel}</button>
                <button type="submit" className="px-4 py-2 rounded-lg bg-[var(--accent-primary)] text-white text-sm font-semibold">{t.reminders.approveAndLog}</button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
