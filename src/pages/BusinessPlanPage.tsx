import React, { useCallback, useEffect, useState } from 'react';
import { Download, Loader2, RefreshCw, Sparkles, Trash2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiRequest } from '../lib/api';
import { downloadBusinessPlanPdf, formatDate } from '../lib/format';
import type { BusinessPlan, Language } from '../types';

export function BusinessPlanPage() {
  const { business, t, language, toast, confirmAction } = useApp();
  const [plans, setPlans] = useState<BusinessPlan[]>([]);
  const [activePlan, setActivePlan] = useState<BusinessPlan | null>(null);
  const [generating, setGenerating] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [regenKey, setRegenKey] = useState<string | null>(null);

  const [form, setForm] = useState({
    businessName: business?.businessName || '',
    category: business?.category || 'Retail',
    idea: '',
    location: business?.location || 'Hyderabad, India',
    targetAudience: '',
    startupBudget: 250000,
    goals: '',
    productsOrServices: '',
    language: language as Language,
  });

  useEffect(() => {
    setForm((p) => ({ ...p, language }));
  }, [language]);

  const loadPlans = useCallback(async () => {
    try {
      const list = await apiRequest<BusinessPlan[]>('/api/business-plans');
      setPlans(list);
      if (list.length > 0 && !activePlan) setActivePlan(list[0]);
    } catch (err) {
      toast('error', err instanceof Error ? err.message : 'Failed to load business plans.');
    }
  }, [toast, activePlan]);

  useEffect(() => {
    loadPlans();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const runGenerate = async () => {
    setGenerating(true);
    setAiError(null);
    try {
      const plan = await apiRequest<BusinessPlan>('/api/business-plans/generate', {
        method: 'POST',
        body: JSON.stringify({ ...form, startupBudget: Number(form.startupBudget) }),
      });
      setPlans((prev) => [plan, ...prev]);
      setActivePlan(plan);
      toast('success', 'Business plan generated with Gemini.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Plan generation failed.';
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

  const handleSaveEdits = async () => {
    if (!activePlan) return;
    setSaving(true);
    try {
      const updated = await apiRequest<BusinessPlan>(`/api/business-plans/${activePlan.id}`, {
        method: 'PUT',
        body: JSON.stringify({ sections: activePlan.sections }),
      });
      setActivePlan(updated);
      setPlans((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
      toast('success', 'Changes saved.');
    } catch (err) {
      toast('error', err instanceof Error ? err.message : 'Could not save plan.');
    } finally {
      setSaving(false);
    }
  };

  const handleRegenerateSection = async (sectionKey: string) => {
    if (!activePlan) return;
    setRegenKey(sectionKey);
    try {
      const updated = await apiRequest<BusinessPlan>(`/api/business-plans/${activePlan.id}/regenerate-section`, {
        method: 'POST',
        body: JSON.stringify({ sectionKey }),
      });
      setActivePlan(updated);
      setPlans((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
      toast('success', 'Section regenerated.');
    } catch (err) {
      toast('error', err instanceof Error ? err.message : 'Could not regenerate section.');
    } finally {
      setRegenKey(null);
    }
  };

  const handleDelete = async (id: string) => {
    const ok = await confirmAction({
      title: 'Delete this business plan?',
      description: 'This permanently deletes the saved plan.',
      confirmLabel: 'Delete',
      destructive: true,
    });
    if (!ok) return;
    try {
      await apiRequest(`/api/business-plans/${id}`, { method: 'DELETE' });
      const rest = plans.filter((p) => p.id !== id);
      setPlans(rest);
      if (activePlan?.id === id) setActivePlan(rest[0] || null);
      toast('success', 'Business plan deleted.');
    } catch (err) {
      toast('error', err instanceof Error ? err.message : 'Could not delete business plan.');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight">{t.modules.planTitle}</h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">{t.modules.planSub}</p>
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
        {/* Form + History */}
        <div className="lg:col-span-4 space-y-4">
          <form onSubmit={handleGenerate} className="surface-card rounded-xl p-5 space-y-3">
            <h2 className="font-display text-base font-semibold">Generate 13-Section Plan</h2>
            <input required placeholder="Business Name" value={form.businessName} onChange={(e) => setForm((p) => ({ ...p, businessName: e.target.value }))} className="input-field w-full rounded-lg px-3 py-2 text-sm" />
            <div className="grid grid-cols-2 gap-2">
              <input required placeholder="Category" value={form.category} onChange={(e) => setForm((p) => ({ ...p, category: e.target.value }))} className="input-field rounded-lg px-3 py-2 text-sm" />
              <select value={form.language} onChange={(e) => setForm((p) => ({ ...p, language: e.target.value as Language }))} className="input-field rounded-lg px-2 py-2 text-sm">
                <option value="en">English</option>
                <option value="te">తెలుగు</option>
                <option value="hi">हिन्दी</option>
              </select>
            </div>
            <input required placeholder="Location (City, State)" value={form.location} onChange={(e) => setForm((p) => ({ ...p, location: e.target.value }))} className="input-field w-full rounded-lg px-3 py-2 text-sm" />
            <input required placeholder="Target Audience" value={form.targetAudience} onChange={(e) => setForm((p) => ({ ...p, targetAudience: e.target.value }))} className="input-field w-full rounded-lg px-3 py-2 text-sm" />
            <div>
              <label className="text-[11px] text-[var(--text-muted)]">Startup Budget ({business?.currency || 'INR'})</label>
              <input required type="number" min={0} value={form.startupBudget} onChange={(e) => setForm((p) => ({ ...p, startupBudget: Number(e.target.value) }))} className="input-field w-full rounded-lg px-3 py-2 text-sm tabular-nums" />
            </div>
            <textarea required minLength={10} rows={2} placeholder="Describe your business idea..." value={form.idea} onChange={(e) => setForm((p) => ({ ...p, idea: e.target.value }))} className="input-field w-full rounded-lg px-3 py-2 text-sm resize-none" />
            <input required placeholder="Products or services" value={form.productsOrServices} onChange={(e) => setForm((p) => ({ ...p, productsOrServices: e.target.value }))} className="input-field w-full rounded-lg px-3 py-2 text-sm" />
            <textarea required rows={2} placeholder="Goals for the next 12 months..." value={form.goals} onChange={(e) => setForm((p) => ({ ...p, goals: e.target.value }))} className="input-field w-full rounded-lg px-3 py-2 text-sm resize-none" />
            <button
              type="submit"
              disabled={generating}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] disabled:opacity-60 text-white text-sm font-semibold"
            >
              {generating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
              {generating ? 'Generating 13 sections...' : 'Generate Plan'}
            </button>
          </form>

          {plans.length > 0 && (
            <div className="surface-card rounded-xl p-4 space-y-2">
              <div className="text-xs font-semibold text-[var(--text-secondary)]">Saved Plans ({plans.length})</div>
              {plans.map((p) => (
                <div
                  key={p.id}
                  className={`flex items-center justify-between gap-2 p-2.5 rounded-lg cursor-pointer transition-colors ${
                    activePlan?.id === p.id ? 'bg-[var(--accent-primary)]/14' : 'hover:bg-[var(--bg-elevated)]'
                  }`}
                  onClick={() => setActivePlan(p)}
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold truncate">{p.businessName}</div>
                    <div className="text-[11px] text-[var(--text-muted)]">{p.language.toUpperCase()} · {formatDate(p.updatedAt)}</div>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDelete(p.id);
                    }}
                    className="p-1 text-[var(--text-muted)] hover:text-[var(--semantic-danger)]"
                    aria-label="Delete plan"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Active Plan Viewer / Editor */}
        <div className="lg:col-span-8">
          {!activePlan ? (
            <div className="surface-card rounded-xl p-12 text-center text-sm text-[var(--text-muted)]">
              Fill out the form on the left to generate an editable 13-section business plan with Gemini.
            </div>
          ) : (
            <div className="surface-card rounded-xl p-6 space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] pb-4">
                <div>
                  <h2 className="font-display text-xl font-bold">{activePlan.businessName}</h2>
                  <p className="text-xs text-[var(--text-muted)] mt-0.5">
                    {activePlan.category} · {activePlan.location} · {activePlan.language.toUpperCase()}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => downloadBusinessPlanPdf(activePlan)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border-strong)] text-xs font-medium hover:bg-[var(--bg-elevated)]"
                  >
                    <Download className="w-3.5 h-3.5" /> {t.exportPdf}
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={handleSaveEdits}
                    className="px-4 py-1.5 rounded-lg bg-[var(--accent-primary)] text-white text-xs font-semibold"
                  >
                    {saving ? t.saving : t.save}
                  </button>
                </div>
              </div>

              <div className="text-xs text-[var(--semantic-warning)] bg-[var(--semantic-warning)]/10 border border-[var(--semantic-warning)]/25 rounded-lg px-4 py-2.5">
                {activePlan.assumptionsNote || t.aiGeneratedNote}
              </div>

              <div className="space-y-5">
                {activePlan.sections.map((sec, idx) => (
                  <div key={sec.key} className="pb-5 border-b border-[var(--border-subtle)] last:border-b-0 space-y-2">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <h3 className="font-display text-base font-semibold">
                          {idx + 1}. {sec.title}
                        </h3>
                        {sec.isAssumption && (
                          <span className="text-[11px] text-[var(--semantic-warning)]">
                            Includes illustrative planning assumptions
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        disabled={regenKey === sec.key}
                        onClick={() => handleRegenerateSection(sec.key)}
                        className="inline-flex items-center gap-1 text-xs text-[var(--accent-primary)] hover:underline whitespace-nowrap"
                      >
                        {regenKey === sec.key ? <Loader2 className="w-3 h-3 animate-spin" /> : <RefreshCw className="w-3 h-3" />}
                        Regenerate
                      </button>
                    </div>
                    <textarea
                      rows={4}
                      value={sec.content}
                      onChange={(e) =>
                        setActivePlan((prev) =>
                          prev
                            ? {
                                ...prev,
                                sections: prev.sections.map((s) =>
                                  s.key === sec.key ? { ...s, content: e.target.value } : s
                                ),
                              }
                            : prev
                        )
                      }
                      className="input-field w-full rounded-lg px-3 py-2 text-sm leading-relaxed"
                    />
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
