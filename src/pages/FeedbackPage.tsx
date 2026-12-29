import React, { useCallback, useEffect, useState } from 'react';
import { Loader2, Plus, Sparkles, Upload } from 'lucide-react';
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
import { formatDate } from '../lib/format';
import type { FeedbackAnalysis, FeedbackItem, Language } from '../types';

const SENTIMENT_COLORS: Record<string, string> = {
  Positive: '#22C9A2',
  Negative: '#F06474',
  Neutral: '#94A3B8',
  Mixed: '#F5B942',
};

export function FeedbackPage() {
  const { t, language, toast, confirmAction } = useApp();
  const [items, setItems] = useState<FeedbackItem[]>([]);
  const [analyses, setAnalyses] = useState<FeedbackAnalysis[]>([]);
  const [loading, setLoading] = useState(true);
  const [analyzing, setAnalyzing] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiLang, setAiLang] = useState<Language>(language);

  useEffect(() => {
    setAiLang(language);
  }, [language]);

  const [form, setForm] = useState({ customerName: '', productOrService: '', rating: 5, comment: '' });

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ items: FeedbackItem[]; analyses: FeedbackAnalysis[] }>('/api/feedback');
      setItems(res.items);
      setAnalyses(res.analyses);
    } catch (err) {
      toast('error', err instanceof Error ? err.message : 'Failed to load feedback.');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const latest = analyses[0] || null;

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/feedback', {
        method: 'POST',
        body: JSON.stringify({ ...form, rating: Number(form.rating) || null }),
      });
      setForm({ customerName: '', productOrService: '', rating: 5, comment: '' });
      toast('success', 'Feedback added.');
      loadData();
    } catch (err) {
      toast('error', err instanceof Error ? err.message : 'Failed to add feedback.');
    }
  };

  const handleCsvUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.csv') || file.size > 2_000_000) {
      toast('error', 'Upload a valid CSV file under 2 MB.');
      return;
    }
    const text = await file.text();
    const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (lines.length < 2) {
      toast('error', 'CSV must have a header row and at least one review.');
      return;
    }
    const parseLine = (line: string) => {
      const out: string[] = [];
      let cur = '';
      let inQuotes = false;
      for (const ch of line) {
        if (ch === '"') inQuotes = !inQuotes;
        else if (ch === ',' && !inQuotes) {
          out.push(cur.trim());
          cur = '';
        } else cur += ch;
      }
      out.push(cur.trim());
      return out;
    };
    const header = parseLine(lines[0]).map((h) => h.toLowerCase());
    const commentIdx = header.findIndex((h) => h.includes('comment') || h.includes('review') || h.includes('feedback') || h.includes('text'));
    const nameIdx = header.findIndex((h) => h.includes('customer') || h.includes('name'));
    const prodIdx = header.findIndex((h) => h.includes('product') || h.includes('service'));
    const rateIdx = header.findIndex((h) => h.includes('rating') || h.includes('score'));

    const parsedItems = lines.slice(1).map((line) => {
      const cols = parseLine(line);
      const comment = cols[commentIdx >= 0 ? commentIdx : 0] || '';
      const rawRate = rateIdx >= 0 ? Number(cols[rateIdx]) : NaN;
      return {
        customerName: nameIdx >= 0 ? cols[nameIdx] || 'Customer' : 'Customer',
        productOrService: prodIdx >= 0 ? cols[prodIdx] || 'General' : 'General',
        rating: Number.isFinite(rawRate) && rawRate >= 1 && rawRate <= 5 ? Math.round(rawRate) : null,
        comment,
        source: 'csv' as const,
      };
    }).filter((x) => x.comment.length >= 3);

    if (parsedItems.length === 0) {
      toast('error', 'No valid review rows found in CSV.');
      return;
    }
    try {
      await apiRequest('/api/feedback/bulk', { method: 'POST', body: JSON.stringify({ items: parsedItems }) });
      toast('success', `Imported ${parsedItems.length} feedback rows.`);
      loadData();
    } catch (err) {
      toast('error', err instanceof Error ? err.message : 'CSV import failed.');
    } finally {
      e.target.value = '';
    }
  };

  const handleAnalyze = async () => {
    setAnalyzing(true);
    setAiError(null);
    try {
      await apiRequest<FeedbackAnalysis>('/api/feedback/analyze', {
        method: 'POST',
        body: JSON.stringify({ language: aiLang }),
      });
      toast('success', 'Customer feedback analyzed with Gemini.');
      await loadData();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'AI analysis failed.';
      setAiError(msg);
      toast('error', msg);
    } finally {
      setAnalyzing(false);
    }
  };

  const handleDelete = async (id: string) => {
    const ok = await confirmAction({
      title: 'Delete feedback entry?',
      description: 'This removes the selected customer review.',
      confirmLabel: 'Delete',
      destructive: true,
    });
    if (!ok) return;
    try {
      await apiRequest(`/api/feedback/${id}`, { method: 'DELETE' });
      toast('success', 'Feedback removed.');
      loadData();
    } catch (err) {
      toast('error', err instanceof Error ? err.message : 'Could not delete feedback.');
    }
  };

  const pieData = latest
    ? Object.entries(latest.sentimentDistribution).map(([name, value]) => ({ name, value })).filter((d) => d.value > 0)
    : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight">{t.modules.feedbackTitle}</h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">{t.modules.feedbackSub}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select value={aiLang} onChange={(e) => setAiLang(e.target.value as Language)} className="input-field rounded-lg px-2.5 py-2 text-xs">
            <option value="en">English</option>
            <option value="te">తెలుగు</option>
            <option value="hi">हिन्दी</option>
          </select>
          <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[var(--border-strong)] hover:bg-[var(--bg-elevated)] text-xs font-medium cursor-pointer">
            <Upload className="w-3.5 h-3.5" /> Import CSV
            <input type="file" accept=".csv" onChange={handleCsvUpload} className="hidden" />
          </label>
          <button
            type="button"
            disabled={analyzing || items.length === 0}
            onClick={handleAnalyze}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] disabled:opacity-50 text-white text-xs font-semibold"
          >
            {analyzing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
            Analyze Feedback ({items.length})
          </button>
        </div>
      </div>

      {aiError && (
        <div role="alert" className="rounded-xl border border-[#F06474]/35 bg-[#F06474]/10 px-4 py-3 text-xs text-[#F06474] flex flex-wrap items-center justify-between gap-3">
          <span>{aiError}</span>
          <button type="button" onClick={handleAnalyze} disabled={analyzing} className="px-3 py-1.5 rounded-lg bg-[#D64556] text-white font-semibold hover:bg-[#bf3948]">
            {t.system.retry}
          </button>
        </div>
      )}

      {/* Add Feedback Form */}
      <form onSubmit={handleAdd} className="surface-card rounded-xl p-5 grid md:grid-cols-12 gap-3 items-end">
        <div className="md:col-span-2">
          <label className="block text-[11px] text-[var(--text-muted)] mb-1">Customer</label>
          <input value={form.customerName} onChange={(e) => setForm((p) => ({ ...p, customerName: e.target.value }))} placeholder="Name" className="input-field w-full rounded-lg px-3 py-2 text-sm" />
        </div>
        <div className="md:col-span-3">
          <label className="block text-[11px] text-[var(--text-muted)] mb-1">Product / Service</label>
          <input value={form.productOrService} onChange={(e) => setForm((p) => ({ ...p, productOrService: e.target.value }))} placeholder="e.g., Coffee Pack" className="input-field w-full rounded-lg px-3 py-2 text-sm" />
        </div>
        <div className="md:col-span-1">
          <label className="block text-[11px] text-[var(--text-muted)] mb-1">Rating</label>
          <select value={form.rating} onChange={(e) => setForm((p) => ({ ...p, rating: Number(e.target.value) }))} className="input-field w-full rounded-lg px-2 py-2 text-sm">
            {[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n}/5</option>)}
          </select>
        </div>
        <div className="md:col-span-5">
          <label className="block text-[11px] text-[var(--text-muted)] mb-1">Customer Review</label>
          <input required minLength={3} value={form.comment} onChange={(e) => setForm((p) => ({ ...p, comment: e.target.value }))} placeholder="Paste actual customer feedback..." className="input-field w-full rounded-lg px-3 py-2 text-sm" />
        </div>
        <div className="md:col-span-1">
          <button type="submit" className="w-full inline-flex items-center justify-center gap-1 px-3 py-2 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-strong)] hover:border-[var(--accent-primary)] text-sm font-medium">
            <Plus className="w-4 h-4" /> Add
          </button>
        </div>
      </form>

      {/* Latest AI Analysis */}
      {latest && (
        <div className="space-y-6">
          <div className="surface-card rounded-xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-4">
              <div>
                <div className="text-xs text-[var(--text-muted)]">Latest AI Analysis · {formatDate(latest.createdAt)} · {latest.feedbackCount} reviews</div>
                <h2 className="font-display text-lg font-bold mt-1">
                  Overall Sentiment:{' '}
                  <span style={{ color: SENTIMENT_COLORS[latest.overallSentiment] || '#F5F6FA' }}>{latest.overallSentiment}</span>
                </h2>
              </div>
              <span className="text-xs text-[var(--text-muted)]">{t.aiGeneratedNote}</span>
            </div>
            <p className="text-sm text-[var(--text-secondary)] leading-relaxed">{latest.summary}</p>
            <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-5 pt-2 text-xs">
              <div>
                <h3 className="font-semibold text-[var(--semantic-success)] mb-2">Key Positive Points</h3>
                <ul className="space-y-1.5 text-[var(--text-secondary)]">{latest.keyPositivePoints.map((p, i) => <li key={i}>• {p}</li>)}</ul>
              </div>
              <div>
                <h3 className="font-semibold text-[var(--semantic-danger)] mb-2">Key Negative Points</h3>
                <ul className="space-y-1.5 text-[var(--text-secondary)]">{latest.keyNegativePoints.map((p, i) => <li key={i}>• {p}</li>)}</ul>
              </div>
              <div>
                <h3 className="font-semibold text-[var(--semantic-warning)] mb-2">Common Complaints</h3>
                <ul className="space-y-1.5 text-[var(--text-secondary)]">{latest.commonComplaints.map((p, i) => <li key={i}>• {p}</li>)}</ul>
              </div>
              <div>
                <h3 className="font-semibold text-[var(--accent-primary)] mb-2">Improvement Ideas</h3>
                <ul className="space-y-1.5 text-[var(--text-secondary)]">{latest.improvementIdeas.map((p, i) => <li key={i}>• {p}</li>)}</ul>
              </div>
            </div>
          </div>

          <div className="grid lg:grid-cols-2 gap-6">
            <div className="surface-card rounded-xl p-5">
              <h3 className="font-display text-base font-semibold mb-4">Sentiment Distribution</h3>
              <div className="h-[220px]">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={pieData} dataKey="value" nameKey="name" innerRadius={48} outerRadius={84}>
                      {pieData.map((entry) => <Cell key={entry.name} fill={SENTIMENT_COLORS[entry.name] || '#7666F5'} />)}
                    </Pie>
                    <Tooltip contentStyle={{ backgroundColor: '#191D2B', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 10, color: '#F5F6FA' }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="surface-card rounded-xl p-5">
              <h3 className="font-display text-base font-semibold mb-4">Frequently Mentioned Topics</h3>
              <div className="h-[220px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={latest.frequentlyMentionedTopics.slice(0, 6)}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.15)" />
                    <XAxis dataKey="topic" tick={{ fill: '#8B93A7', fontSize: 11 }} />
                    <YAxis allowDecimals={false} tick={{ fill: '#8B93A7', fontSize: 11 }} />
                    <Tooltip contentStyle={{ backgroundColor: '#191D2B', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 10, color: '#F5F6FA' }} />
                    <Bar dataKey="count" fill="#3B82F6" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Feedback History Table */}
      <div className="surface-card rounded-xl p-5 overflow-x-auto">
        <h3 className="font-display text-base font-semibold mb-4">Feedback Records ({items.length})</h3>
        {loading ? (
          <p className="py-8 text-center text-sm text-[var(--text-muted)]">{t.loading}</p>
        ) : items.length === 0 ? (
          <p className="py-8 text-center text-sm text-[var(--text-muted)]">Add manual feedback or upload a CSV file to get started.</p>
        ) : (
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-[var(--text-muted)] border-b border-[var(--border-subtle)]">
              <tr>
                <th className="py-2 pr-4">Date</th>
                <th className="py-2 pr-4">Customer</th>
                <th className="py-2 pr-4">Product</th>
                <th className="py-2 pr-4">Review</th>
                <th className="py-2 pr-4">Sentiment</th>
                <th className="py-2 text-right">{t.actions}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {items.map((item) => (
                <tr key={item.id}>
                  <td className="py-2.5 pr-4 text-xs text-[var(--text-secondary)] whitespace-nowrap">{formatDate(item.submittedAt)}</td>
                  <td className="py-2.5 pr-4 text-xs font-medium">{item.customerName}</td>
                  <td className="py-2.5 pr-4 text-xs text-[var(--text-secondary)]">{item.productOrService}</td>
                  <td className="py-2.5 pr-4 text-xs max-w-md">{item.comment}</td>
                  <td className="py-2.5 pr-4 text-xs font-semibold" style={{ color: item.sentiment ? SENTIMENT_COLORS[item.sentiment] : undefined }}>
                    {item.sentiment || 'Pending'}
                  </td>
                  <td className="py-2.5 text-right text-xs">
                    <button type="button" onClick={() => handleDelete(item.id)} className="text-[var(--semantic-danger)] hover:underline">
                      {t.delete}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
