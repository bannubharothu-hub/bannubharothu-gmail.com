import React, { useEffect, useState } from 'react';
import { Workflow, Play, Plug } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { formatDate } from '../lib/format';
import type { AutomationRule, AutomationRunLog } from '../platformTypes';

interface IntegrationPublic {
  id: string;
  key: string;
  label: string;
  enabled: boolean;
  connectionStatus: 'not_connected' | 'configured_unverified' | 'error';
  configuredFields: string[];
  lastSyncAt: string | null;
}

export function IntegrationsPage() {
  const [integrations, setIntegrations] = useState<IntegrationPublic[]>([]);
  const [rules, setRules] = useState<AutomationRule[]>([]);
  const [runs, setRuns] = useState<AutomationRunLog[]>([]);
  const [msg, setMsg] = useState('');
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [credInput, setCredInput] = useState('');

  const loadAll = async () => {
    const [ints, auto] = await Promise.all([
      apiRequest<IntegrationPublic[]>('/api/integrations'),
      apiRequest<{ rules: AutomationRule[]; runs: AutomationRunLog[] }>('/api/automations'),
    ]);
    setIntegrations(ints);
    setRules(auto.rules);
    setRuns(auto.runs);
  };

  useEffect(() => {
    loadAll().catch((e) => setMsg(e instanceof Error ? e.message : 'Failed to load integrations.'));
  }, []);

  const handleSaveIntegration = async (key: string) => {
    try {
      await apiRequest(`/api/integrations/${key}`, {
        method: 'PUT',
        body: JSON.stringify({ enabled: Boolean(credInput.trim()), settings: { endpointOrToken: credInput.trim() } }),
      });
      setCredInput('');
      setEditingKey(null);
      setMsg('Integration settings saved encrypted (marked unverified until live sync is activated).');
      await loadAll();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Save failed.');
    }
  };

  const handleRunRule = async (id: string) => {
    try {
      const res = await apiRequest<{ runLog: AutomationRunLog }>(`/api/automations/${id}/run`, { method: 'POST' });
      setMsg(`Executed: ${res.runLog.summary}`);
      await loadAll();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Execution failed.');
    }
  };

  const handleToggleRule = async (rule: AutomationRule) => {
    try {
      await apiRequest(`/api/automations/${rule.id}`, {
        method: 'PUT',
        body: JSON.stringify({ enabled: !rule.enabled }),
      });
      await loadAll();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Update failed.');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
          <Workflow className="w-6 h-6 text-[var(--accent-primary)]" />
          Integrations & Automation
        </h1>
        <p className="text-sm text-[var(--text-secondary)] mt-1">
          Configure external connectors securely (encrypted) and execute operational workflow rules with full run history.
        </p>
      </div>

      {msg && <div className="p-3 rounded-lg text-xs border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60">{msg}</div>}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {integrations.map((intg) => (
          <div key={intg.key} className="surface-card rounded-xl p-4 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2 font-semibold text-sm"><Plug className="w-4 h-4 text-[var(--accent-primary)]" />{intg.label}</div>
              <span className={`text-[10px] px-2 py-0.5 rounded uppercase ${intg.connectionStatus === 'not_connected' ? 'bg-slate-500/20 text-[var(--text-muted)]' : 'bg-amber-500/15 text-amber-300'}`}>
                {intg.connectionStatus.replace(/_/g, ' ')}
              </span>
            </div>
            {editingKey === intg.key ? (
              <div className="space-y-2">
                <input type="password" value={credInput} onChange={(e) => setCredInput(e.target.value)} placeholder="Token / webhook / sheet ID" className="input-field w-full rounded-lg px-2.5 py-1.5 text-xs" />
                <div className="flex gap-2">
                  <button type="button" onClick={() => handleSaveIntegration(intg.key)} className="px-3 py-1 rounded bg-[var(--accent-primary)] text-white text-xs">Save Encrypted</button>
                  <button type="button" onClick={() => setEditingKey(null)} className="px-3 py-1 rounded border border-[var(--border-subtle)] text-xs">Cancel</button>
                </div>
              </div>
            ) : (
              <button type="button" onClick={() => setEditingKey(intg.key)} className="text-xs text-[var(--accent-primary)] hover:underline">
                {intg.configuredFields.length > 0 ? 'Update Credentials' : 'Configure Connector'}
              </button>
            )}
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="surface-card rounded-xl p-5 space-y-3">
          <h2 className="text-sm font-semibold">Workflow Automation Rules</h2>
          {rules.map((r) => (
            <div key={r.id} className="p-3 rounded-lg bg-[var(--bg-elevated)]/40 flex items-center justify-between gap-3 text-xs">
              <div>
                <div className="font-semibold">{r.name} <span className="text-[var(--text-muted)] font-normal">({r.schedule})</span></div>
                <div className="text-[var(--text-muted)] mt-0.5">{r.lastResult}</div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <label className="flex items-center gap-1 cursor-pointer">
                  <input type="checkbox" checked={r.enabled} onChange={() => handleToggleRule(r)} />
                  <span>On</span>
                </label>
                <button type="button" onClick={() => handleRunRule(r.id)} className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[var(--accent-primary)] text-white">
                  <Play className="w-3 h-3" /> Run
                </button>
              </div>
            </div>
          ))}
        </div>

        <div className="surface-card rounded-xl p-5 space-y-3">
          <h2 className="text-sm font-semibold">Execution History</h2>
          {runs.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)]">No workflow runs recorded yet.</p>
          ) : (
            <div className="space-y-2 text-xs">
              {runs.map((run) => (
                <div key={run.id} className="p-2.5 rounded bg-[var(--bg-elevated)]/40">
                  <div className="flex justify-between font-medium"><span>{run.ruleName}</span><span className="text-[var(--text-muted)]">{formatDate(run.executedAt)}</span></div>
                  <div className="text-[var(--text-secondary)] mt-0.5">{run.summary}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
