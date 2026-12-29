import React, { useCallback, useEffect, useState } from 'react';
import { Check, Copy, Loader2, Sparkles, Trash2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiRequest } from '../lib/api';
import { formatDate } from '../lib/format';
import type { Language, MarketingContent } from '../types';

export function MarketingPage() {
  const { t, language, toast } = useApp();
  const [history, setHistory] = useState<MarketingContent[]>([]);
  const [active, setActive] = useState<MarketingContent | null>(null);
  const [generating, setGenerating] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [form, setForm] = useState({
    productName: '',
    productDescription: '',
    targetAudience: '',
    objective: 'Increase inquiries and sales',
    platform: 'Instagram' as MarketingContent['platform'],
    language: language as Language,
    offerDetails: '',
    tone: 'Warm & persuasive',
    contentType: 'Social Media Caption',
  });

  useEffect(() => {
    setForm((p) => ({ ...p, language }));
  }, [language]);

  const loadHistory = useCallback(async () => {
    try {
      const list = await apiRequest<MarketingContent[]>('/api/marketing');
      setHistory(list);
      if (list.length > 0 && !active) setActive(list[0]);
    } catch (err) {
      toast('error', err instanceof Error ? err.message : 'Failed to load marketing history.');
    }
  }, [toast, active]);

  useEffect(() => {
    loadHistory();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const runGenerate = async () => {
    setGenerating(true);
    setAiError(null);
    try {
      const created = await apiRequest<MarketingContent>('/api/marketing/generate', {
        method: 'POST',
        body: JSON.stringify(form),
      });
      setHistory((prev) => [created, ...prev]);
      setActive(created);
      toast('success', 'Marketing content variations generated.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Generation failed.';
      setAiError(msg);
      toast('error', msg);
    } finally {
      setGenerating(false);
    }
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    await runGenerate();
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      toast('success', t.copied);
      window.setTimeout(() => setCopiedId(null), 1800);
    } catch {
      toast('error', 'Clipboard copy failed.');
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await apiRequest(`/api/marketing/${id}`, { method: 'DELETE' });
      const rest = history.filter((h) => h.id !== id);
      setHistory(rest);
      if (active?.id === id) setActive(rest[0] || null);
      toast('success', 'Draft deleted.');
    } catch (err) {
      toast('error', err instanceof Error ? err.message : 'Could not delete draft.');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight">{t.modules.marketingTitle}</h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">{t.modules.marketingSub}</p>
      </div>

      {aiError && (
        <div role="alert" className="rounded-xl border border-[#F06474]/35 bg-[#F06474]/10 px-4 py-3 text-xs text-[#F06474] flex flex-wrap items-center justify-between gap-3">
          <span>{aiError}</span>
          <button type="button" onClick={runGenerate} disabled={generating} className="px-3 py-1.5 rounded-lg bg-[#D64556] text-white font-semibold hover:bg-[#bf3948]">
            {t.system.retry}
          </button>
        </div>
      )}

      <div className="grid lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-4 space-y-4">
          <form onSubmit={handleGenerate} className="surface-card rounded-xl p-5 space-y-3">
            <h2 className="font-display text-base font-semibold">Content Brief</h2>
            <input required placeholder="Product or Service Name" value={form.productName} onChange={(e) => setForm((p) => ({ ...p, productName: e.target.value }))} className="input-field w-full rounded-lg px-3 py-2 text-sm" />
            <textarea required rows={3} placeholder="Product description..." value={form.productDescription} onChange={(e) => setForm((p) => ({ ...p, productDescription: e.target.value }))} className="input-field w-full rounded-lg px-3 py-2 text-sm resize-none" />
            <input required placeholder="Target audience" value={form.targetAudience} onChange={(e) => setForm((p) => ({ ...p, targetAudience: e.target.value }))} className="input-field w-full rounded-lg px-3 py-2 text-sm" />
            <div className="grid grid-cols-2 gap-2">
              <select value={form.platform} onChange={(e) => setForm((p) => ({ ...p, platform: e.target.value as MarketingContent['platform'] }))} className="input-field rounded-lg px-2 py-2 text-sm">
                <option value="Instagram">Instagram</option>
                <option value="Facebook">Facebook</option>
                <option value="WhatsApp">WhatsApp</option>
                <option value="General Ads">General Ads</option>
                <option value="Product Description">Product Description</option>
              </select>
              <select value={form.language} onChange={(e) => setForm((p) => ({ ...p, language: e.target.value as Language }))} className="input-field rounded-lg px-2 py-2 text-sm">
                <option value="en">English</option>
                <option value="te">తెలుగు</option>
                <option value="hi">हिन्दी</option>
              </select>
            </div>
            <input placeholder="Content type (e.g. Festival Promotion)" value={form.contentType} onChange={(e) => setForm((p) => ({ ...p, contentType: e.target.value }))} className="input-field w-full rounded-lg px-3 py-2 text-sm" />
            <input placeholder="Offer details (optional)" value={form.offerDetails} onChange={(e) => setForm((p) => ({ ...p, offerDetails: e.target.value }))} className="input-field w-full rounded-lg px-3 py-2 text-sm" />
            <input placeholder="Tone (e.g. Friendly, Premium)" value={form.tone} onChange={(e) => setForm((p) => ({ ...p, tone: e.target.value }))} className="input-field w-full rounded-lg px-3 py-2 text-sm" />
            <button
              type="submit"
              disabled={generating}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] disabled:opacity-60 text-white text-sm font-semibold"
            >
              {generating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
              Generate Variations
            </button>
            <p className="text-[11px] text-[var(--text-muted)]">
              Drafts are saved here for manual review and posting. No content is published externally.
            </p>
          </form>

          {history.length > 0 && (
            <div className="surface-card rounded-xl p-4 space-y-2">
              <div className="text-xs font-semibold text-[var(--text-secondary)]">Saved Drafts ({history.length})</div>
              {history.map((item) => (
                <div
                  key={item.id}
                  onClick={() => setActive(item)}
                  className={`flex items-center justify-between gap-2 p-2.5 rounded-lg cursor-pointer ${
                    active?.id === item.id ? 'bg-[var(--accent-primary)]/14' : 'hover:bg-[var(--bg-elevated)]'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold truncate">{item.productName}</div>
                    <div className="text-[11px] text-[var(--text-muted)]">{item.platform} · {item.language.toUpperCase()} · {formatDate(item.createdAt)}</div>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDelete(item.id);
                    }}
                    className="p-1 text-[var(--text-muted)] hover:text-[var(--semantic-danger)]"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-8 space-y-4">
          {!active ? (
            <div className="surface-card rounded-xl p-12 text-center text-sm text-[var(--text-muted)]">
              Fill out the brief to generate 3 marketing variations, campaign ideas, and a short promo script.
            </div>
          ) : (
            <>
              {active.variations.map((v) => {
                const fullText = `${v.headline}\n\n${v.body}\n\n${v.callToAction}\n${v.hashtags.join(' ')}`;
                return (
                  <div key={v.id} className="surface-card rounded-xl p-5 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-[var(--accent-primary)]">{v.label} · {active.platform}</span>
                      <button
                        type="button"
                        onClick={() => handleCopy(v.id, fullText)}
                        className="inline-flex items-center gap-1.5 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                      >
                        {copiedId === v.id ? <Check className="w-3.5 h-3.5 text-[var(--semantic-success)]" /> : <Copy className="w-3.5 h-3.5" />}
                        {copiedId === v.id ? t.copied : t.copy}
                      </button>
                    </div>
                    <div className="font-display text-base font-semibold">{v.headline}</div>
                    <p className="text-sm text-[var(--text-secondary)] whitespace-pre-line leading-relaxed">{v.body}</p>
                    <div className="text-xs font-medium text-[var(--text-primary)]">CTA: {v.callToAction}</div>
                    <div className="text-xs text-[var(--accent-secondary)]">{v.hashtags.join(' ')}</div>
                  </div>
                );
              })}

              <div className="grid md:grid-cols-2 gap-4">
                <div className="surface-card rounded-xl p-5">
                  <h3 className="font-display text-sm font-semibold mb-3">Campaign Ideas</h3>
                  <ul className="space-y-2 text-xs text-[var(--text-secondary)]">
                    {active.campaignIdeas.map((idea, i) => <li key={i}>• {idea}</li>)}
                  </ul>
                </div>
                <div className="surface-card rounded-xl p-5">
                  <div className="flex items-center justify-between mb-2">
                    <h3 className="font-display text-sm font-semibold">Short Promo Script</h3>
                    <button type="button" onClick={() => handleCopy('script', active.promoScript)} className="text-xs text-[var(--accent-primary)] hover:underline">
                      {t.copy}
                    </button>
                  </div>
                  <p className="text-xs text-[var(--text-secondary)] whitespace-pre-line leading-relaxed">{active.promoScript}</p>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
