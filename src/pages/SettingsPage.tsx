import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, Download, RotateCcw, Trash2, Upload } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiRequest } from '../lib/api';
import { formatDate } from '../lib/format';
import type { BackupPreview, BackupRestoreResult, BusinessProfile, CurrencyCode, Language, UserPublic } from '../types';

export function SettingsPage() {
  const {
    user,
    business,
    t,
    language,
    setLanguage,
    theme,
    setTheme,
    updateBusinessLocal,
    updateUserLocal,
    updateSessionToken,
    refreshMe,
    logout,
    toast,
    confirmAction,
  } = useApp();
  const navigate = useNavigate();

  const [tab, setTab] = useState<'profile' | 'business' | 'tax' | 'preferences' | 'security' | 'data'>('business');

  const [profileForm, setProfileForm] = useState({
    ownerName: user?.ownerName || '',
    phone: user?.phone || '',
  });

  const [bizForm, setBizForm] = useState({
    businessName: business?.businessName || '',
    category: business?.category || '',
    email: business?.email || '',
    phone: business?.phone || '',
    address: business?.address || '',
    city: business?.city || '',
    state: business?.state || '',
    country: business?.country || 'India',
    currency: (business?.currency || 'INR') as CurrencyCode,
    logoDataUrl: business?.logoDataUrl || '',
  });

  const [taxForm, setTaxForm] = useState({
    taxEnabled: business?.taxSettings.taxEnabled ?? true,
    taxName: business?.taxSettings.taxName || 'GST',
    taxRate: business?.taxSettings.taxRate ?? 18,
    gstNumber: business?.taxSettings.gstNumber || '',
    includeTaxInPrice: business?.taxSettings.includeTaxInPrice ?? false,
    allowNegativeStock: business?.taxSettings.allowNegativeStock ?? false,
    invoicePrefix: business?.taxSettings.invoicePrefix || 'INV',
  });

  const [notifPrefs, setNotifPrefs] = useState(
    business?.notificationPrefs || {
      lowStock: true,
      paymentReminders: true,
      invoiceActivity: true,
      aiUpdates: true,
    }
  );

  const [passForm, setPassForm] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [deleteConfirm, setDeleteConfirm] = useState('');
  const [backupFileJson, setBackupFileJson] = useState<unknown | null>(null);
  const [backupFileName, setBackupFileName] = useState('');
  const [restorePreview, setRestorePreview] = useState<BackupPreview | null>(null);
  const [restoring, setRestoring] = useState(false);
  const [backupHistory, setBackupHistory] = useState<Array<{ createdAt: string; reason: string; sizeBytes: number }>>([]);
  const [recoveryNotice, setRecoveryNotice] = useState<string | null>(null);

  const loadBackupHistory = useCallback(async () => {
    try {
      const res = await apiRequest<{
        backups: Array<{ createdAt: string; reason: string; sizeBytes: number }>;
        recoveryNotice: string | null;
      }>('/api/business/backups');
      setBackupHistory(res.backups);
      setRecoveryNotice(res.recoveryNotice);
    } catch {
      // Non-blocking
    }
  }, []);

  useEffect(() => {
    if (tab === 'data') loadBackupHistory();
  }, [tab, loadBackupHistory]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const updated = await apiRequest<UserPublic>('/api/auth/profile', {
        method: 'PUT',
        body: JSON.stringify(profileForm),
      });
      updateUserLocal(updated);
      toast('success', 'Personal profile saved.');
    } catch (err) {
      toast('error', err instanceof Error ? err.message : 'Update failed.');
    }
  };

  const handleSaveBusiness = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const updated = await apiRequest<BusinessProfile>('/api/business', {
        method: 'PUT',
        body: JSON.stringify({
          ...bizForm,
          location: [bizForm.city, bizForm.state, bizForm.country].filter(Boolean).join(', '),
        }),
      });
      updateBusinessLocal(updated);
      toast('success', 'Business profile updated.');
    } catch (err) {
      toast('error', err instanceof Error ? err.message : 'Update failed.');
    }
  };

  const handleSaveTax = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const updated = await apiRequest<BusinessProfile>('/api/business', {
        method: 'PUT',
        body: JSON.stringify({ taxSettings: { ...taxForm, taxRate: Number(taxForm.taxRate) } }),
      });
      updateBusinessLocal(updated);
      toast('success', 'Tax settings updated.');
    } catch (err) {
      toast('error', err instanceof Error ? err.message : 'Update failed.');
    }
  };

  const handleSaveNotifPrefs = async () => {
    try {
      const updated = await apiRequest<BusinessProfile>('/api/business', {
        method: 'PUT',
        body: JSON.stringify({ notificationPrefs: notifPrefs }),
      });
      updateBusinessLocal(updated);
      toast('success', 'Preferences saved.');
    } catch (err) {
      toast('error', err instanceof Error ? err.message : 'Failed to save preferences.');
    }
  };

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 1_000_000) {
      toast('error', 'Upload a PNG, JPEG, or WebP logo under 1 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setBizForm((p) => ({ ...p, logoDataUrl: reader.result as string }));
    };
    reader.readAsDataURL(file);
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (passForm.newPassword !== passForm.confirmPassword) {
      toast('error', 'New passwords do not match.');
      return;
    }
    try {
      const res = await apiRequest<{ updated: boolean; token?: string }>('/api/auth/password', {
        method: 'PUT',
        body: JSON.stringify({ currentPassword: passForm.currentPassword, newPassword: passForm.newPassword }),
      });
      if (res.token) updateSessionToken(res.token);
      setPassForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
      toast('success', 'Password changed and other sessions invalidated.');
    } catch (err) {
      toast('error', err instanceof Error ? err.message : 'Password change failed.');
    }
  };

  const handleExportBackup = async () => {
    try {
      const snapshot = await apiRequest<Record<string, unknown>>('/api/business/export');
      const blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${(business?.businessName || 'workspace').replace(/\s+/g, '_')}_backup.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      toast('success', 'Workspace JSON backup downloaded.');
    } catch (err) {
      toast('error', err instanceof Error ? err.message : 'Export failed.');
    }
  };

  const handleSelectBackupFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setRestorePreview(null);
    setBackupFileJson(null);
    setBackupFileName(file.name);
    if (!file.name.toLowerCase().endsWith('.json') || file.size > 4_500_000) {
      toast('error', 'Select a valid .json backup file under 4.5 MB.');
      e.target.value = '';
      return;
    }
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as unknown;
      const preview = await apiRequest<BackupPreview>('/api/business/restore/preview', {
        method: 'POST',
        body: JSON.stringify({ snapshot: parsed }),
      });
      setBackupFileJson(parsed);
      setRestorePreview(preview);
      toast('info', 'Backup validated. Review the summary before restoring.');
    } catch (err) {
      toast('error', err instanceof Error ? err.message : 'Backup file could not be validated.');
    } finally {
      e.target.value = '';
    }
  };

  const handleConfirmRestore = async () => {
    if (!backupFileJson || !restorePreview) return;
    const ok = await confirmAction({
      title: t.system.restoreConfirmBtn,
      description: t.system.restoreWarning,
      confirmLabel: t.system.restoreConfirmBtn,
      destructive: true,
    });
    if (!ok) return;
    setRestoring(true);
    try {
      await apiRequest<BackupRestoreResult>('/api/business/restore', {
        method: 'POST',
        body: JSON.stringify({ snapshot: backupFileJson, confirmed: true }),
      });
      toast('success', t.system.restoreSuccess);
      setBackupFileJson(null);
      setBackupFileName('');
      setRestorePreview(null);
      await refreshMe();
      await loadBackupHistory();
    } catch (err) {
      toast('error', err instanceof Error ? err.message : 'Restore failed.');
    } finally {
      setRestoring(false);
    }
  };

  const handleDeleteAccount = async () => {
    if (deleteConfirm !== 'DELETE') {
      toast('error', 'Type DELETE to confirm.');
      return;
    }
    const ok = await confirmAction({
      title: 'Permanently delete workspace?',
      description: 'All invoices, customers, inventory, expenses, and AI history will be permanently erased.',
      confirmLabel: 'Delete Permanently',
      destructive: true,
    });
    if (!ok) return;
    try {
      await apiRequest('/api/business', {
        method: 'DELETE',
        body: JSON.stringify({ confirmation: 'DELETE' }),
      });
      toast('success', 'Workspace deleted.');
      logout();
      navigate('/');
    } catch (err) {
      toast('error', err instanceof Error ? err.message : 'Deletion failed.');
    }
  };

  const tabs = [
    { key: 'business', label: 'Business Profile' },
    { key: 'profile', label: 'Personal Profile' },
    { key: 'tax', label: 'Tax & Currency' },
    { key: 'preferences', label: 'Language & Theme' },
    { key: 'security', label: 'Account Security' },
    { key: 'data', label: 'Data & Deletion' },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight">{t.modules.settingsTitle}</h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">{t.modules.settingsSub}</p>
      </div>

      <div className="flex flex-wrap gap-1 p-1 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] w-fit">
        {tabs.map((tb) => (
          <button
            key={tb.key}
            type="button"
            onClick={() => setTab(tb.key as typeof tab)}
            className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap ${
              tab === tb.key ? 'bg-[var(--accent-primary)] text-white' : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            {tb.label}
          </button>
        ))}
      </div>

      {tab === 'profile' && (
        <form onSubmit={handleSaveProfile} className="surface-card rounded-xl p-6 max-w-xl space-y-4">
          <h2 className="font-display text-base font-semibold">Personal Profile</h2>
          <div>
            <label className="block text-xs text-[var(--text-secondary)] mb-1">Owner Name</label>
            <input required value={profileForm.ownerName} onChange={(e) => setProfileForm((p) => ({ ...p, ownerName: e.target.value }))} className="input-field w-full rounded-lg px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="block text-xs text-[var(--text-secondary)] mb-1">Email (Account ID)</label>
            <input disabled value={user?.email || ''} className="input-field w-full rounded-lg px-3 py-2 text-sm opacity-70" />
          </div>
          <div>
            <label className="block text-xs text-[var(--text-secondary)] mb-1">Phone</label>
            <input value={profileForm.phone} onChange={(e) => setProfileForm((p) => ({ ...p, phone: e.target.value }))} className="input-field w-full rounded-lg px-3 py-2 text-sm" />
          </div>
          <button type="submit" className="px-5 py-2 rounded-lg bg-[var(--accent-primary)] text-white text-sm font-semibold">{t.save}</button>
        </form>
      )}

      {tab === 'business' && (
        <form onSubmit={handleSaveBusiness} className="surface-card rounded-xl p-6 max-w-2xl space-y-4">
          <h2 className="font-display text-base font-semibold">Business Profile &amp; Address</h2>
          <div className="flex items-center gap-4">
            <div className="w-16 h-16 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] flex items-center justify-center overflow-hidden">
              {bizForm.logoDataUrl ? <img src={bizForm.logoDataUrl} alt="Logo" className="w-full h-full object-contain p-1" /> : <Upload className="w-5 h-5 text-[var(--text-muted)]" />}
            </div>
            <label className="px-3.5 py-2 rounded-lg border border-[var(--border-strong)] text-xs font-medium cursor-pointer hover:bg-[var(--bg-elevated)]">
              Upload Logo
              <input type="file" accept="image/png,image/jpeg,image/webp" onChange={handleLogoUpload} className="hidden" />
            </label>
          </div>
          <div className="grid sm:grid-cols-2 gap-4">
            <input required placeholder="Business Name" value={bizForm.businessName} onChange={(e) => setBizForm((p) => ({ ...p, businessName: e.target.value }))} className="input-field rounded-lg px-3 py-2 text-sm" />
            <input placeholder="Category" value={bizForm.category} onChange={(e) => setBizForm((p) => ({ ...p, category: e.target.value }))} className="input-field rounded-lg px-3 py-2 text-sm" />
            <input placeholder="Business Email" value={bizForm.email} onChange={(e) => setBizForm((p) => ({ ...p, email: e.target.value }))} className="input-field rounded-lg px-3 py-2 text-sm" />
            <input placeholder="Business Phone" value={bizForm.phone} onChange={(e) => setBizForm((p) => ({ ...p, phone: e.target.value }))} className="input-field rounded-lg px-3 py-2 text-sm" />
          </div>
          <input placeholder="Street Address" value={bizForm.address} onChange={(e) => setBizForm((p) => ({ ...p, address: e.target.value }))} className="input-field w-full rounded-lg px-3 py-2 text-sm" />
          <div className="grid sm:grid-cols-3 gap-4">
            <input placeholder="City" value={bizForm.city} onChange={(e) => setBizForm((p) => ({ ...p, city: e.target.value }))} className="input-field rounded-lg px-3 py-2 text-sm" />
            <input placeholder="State" value={bizForm.state} onChange={(e) => setBizForm((p) => ({ ...p, state: e.target.value }))} className="input-field rounded-lg px-3 py-2 text-sm" />
            <input placeholder="Country" value={bizForm.country} onChange={(e) => setBizForm((p) => ({ ...p, country: e.target.value }))} className="input-field rounded-lg px-3 py-2 text-sm" />
          </div>
          <button type="submit" className="px-5 py-2 rounded-lg bg-[var(--accent-primary)] text-white text-sm font-semibold">{t.save}</button>
        </form>
      )}

      {tab === 'tax' && (
        <form onSubmit={handleSaveTax} className="surface-card rounded-xl p-6 max-w-xl space-y-4">
          <h2 className="font-display text-base font-semibold">Tax &amp; Currency Settings</h2>
          <div>
            <label className="block text-xs text-[var(--text-secondary)] mb-1">Business Currency</label>
            <select
              value={bizForm.currency}
              onChange={async (e) => {
                const currency = e.target.value as CurrencyCode;
                setBizForm((p) => ({ ...p, currency }));
                try {
                  const updated = await apiRequest<BusinessProfile>('/api/business', {
                    method: 'PUT',
                    body: JSON.stringify({ currency }),
                  });
                  updateBusinessLocal(updated);
                  toast('success', `Currency set to ${currency}.`);
                } catch (err) {
                  toast('error', err instanceof Error ? err.message : 'Could not update currency.');
                }
              }}
              className="input-field w-full rounded-lg px-3 py-2 text-sm"
            >
              <option value="INR">INR (₹) — Indian Rupee</option>
              <option value="USD">USD ($) — US Dollar</option>
              <option value="EUR">EUR (€) — Euro</option>
              <option value="GBP">GBP (£) — British Pound</option>
              <option value="AED">AED — UAE Dirham</option>
            </select>
          </div>
          <label className="flex items-center gap-3 cursor-pointer">
            <input type="checkbox" checked={taxForm.taxEnabled} onChange={(e) => setTaxForm((p) => ({ ...p, taxEnabled: e.target.checked }))} className="accent-[#7666F5]" />
            <span className="text-sm">Enable Tax / GST Calculations</span>
          </label>
          <div className="grid sm:grid-cols-2 gap-4">
            <input placeholder="Tax Label (GST)" value={taxForm.taxName} onChange={(e) => setTaxForm((p) => ({ ...p, taxName: e.target.value }))} className="input-field rounded-lg px-3 py-2 text-sm" />
            <input type="number" min={0} max={50} placeholder="Rate %" value={taxForm.taxRate} onChange={(e) => setTaxForm((p) => ({ ...p, taxRate: Number(e.target.value) }))} className="input-field rounded-lg px-3 py-2 text-sm tabular-nums" />
            <input placeholder="GSTIN / Tax ID" value={taxForm.gstNumber} onChange={(e) => setTaxForm((p) => ({ ...p, gstNumber: e.target.value }))} className="input-field rounded-lg px-3 py-2 text-sm font-mono" />
            <input placeholder="Invoice Prefix" value={taxForm.invoicePrefix} onChange={(e) => setTaxForm((p) => ({ ...p, invoicePrefix: e.target.value.toUpperCase() }))} className="input-field rounded-lg px-3 py-2 text-sm font-mono" />
          </div>
          <button type="submit" className="px-5 py-2 rounded-lg bg-[var(--accent-primary)] text-white text-sm font-semibold">{t.save}</button>
        </form>
      )}

      {tab === 'preferences' && (
        <div className="surface-card rounded-xl p-6 max-w-xl space-y-6">
          <div>
            <h2 className="font-display text-base font-semibold mb-3">Language Preference</h2>
            <div className="grid grid-cols-3 gap-3">
              {(['en', 'te', 'hi'] as Language[]).map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => setLanguage(code)}
                  className={`py-3 rounded-lg border text-sm font-medium ${
                    language === code ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)]/14' : 'border-[var(--border-subtle)]'
                  }`}
                >
                  {code === 'en' ? 'English' : code === 'te' ? 'తెలుగు' : 'हिन्दी'}
                </button>
              ))}
            </div>
          </div>

          <div>
            <h2 className="font-display text-base font-semibold mb-3">Theme</h2>
            <div className="grid grid-cols-2 gap-3">
              {(['dark', 'light'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setTheme(mode)}
                  className={`py-3 rounded-lg border text-sm font-medium capitalize ${
                    theme === mode ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)]/14' : 'border-[var(--border-subtle)]'
                  }`}
                >
                  {mode === 'dark' ? t.themeDark : t.themeLight}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-3 border-t border-[var(--border-subtle)] pt-4">
            <h2 className="font-display text-base font-semibold">Notifications</h2>
            {(['lowStock', 'paymentReminders', 'invoiceActivity', 'aiUpdates'] as const).map((k) => (
              <label key={k} className="flex items-center justify-between text-sm">
                <span className="capitalize">{k.replace(/([A-Z])/g, ' $1')}</span>
                <input
                  type="checkbox"
                  checked={notifPrefs[k]}
                  onChange={(e) => setNotifPrefs((p) => ({ ...p, [k]: e.target.checked }))}
                  className="accent-[#7666F5]"
                />
              </label>
            ))}
            <button type="button" onClick={handleSaveNotifPrefs} className="px-4 py-2 rounded-lg bg-[var(--accent-primary)] text-white text-xs font-semibold">
              Save Preferences
            </button>
          </div>
        </div>
      )}

      {tab === 'security' && (
        <form onSubmit={handleChangePassword} className="surface-card rounded-xl p-6 max-w-xl space-y-4">
          <h2 className="font-display text-base font-semibold">Change Password</h2>
          <input type="password" required placeholder="Current Password" value={passForm.currentPassword} onChange={(e) => setPassForm((p) => ({ ...p, currentPassword: e.target.value }))} className="input-field w-full rounded-lg px-3 py-2 text-sm" />
          <input type="password" required minLength={8} placeholder="New Password (min 8 chars)" value={passForm.newPassword} onChange={(e) => setPassForm((p) => ({ ...p, newPassword: e.target.value }))} className="input-field w-full rounded-lg px-3 py-2 text-sm" />
          <input type="password" required minLength={8} placeholder="Confirm New Password" value={passForm.confirmPassword} onChange={(e) => setPassForm((p) => ({ ...p, confirmPassword: e.target.value }))} className="input-field w-full rounded-lg px-3 py-2 text-sm" />
          <button type="submit" className="px-5 py-2 rounded-lg bg-[var(--accent-primary)] text-white text-sm font-semibold">Update Password</button>
        </form>
      )}

      {tab === 'data' && (
        <div className="space-y-4 max-w-2xl">
          {recoveryNotice && (
            <div className="rounded-xl border border-[var(--semantic-warning)]/40 bg-[var(--semantic-warning)]/10 p-4 text-xs text-[var(--semantic-warning)] flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{recoveryNotice}</span>
            </div>
          )}

          <div className="surface-card rounded-xl p-6 space-y-4">
            <h2 className="font-display text-base font-semibold">Workspace Storage &amp; Backup</h2>
            <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
              {t.system.localStorageNotice}
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={handleExportBackup}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] text-white text-xs font-semibold"
              >
                <Download className="w-4 h-4" /> {t.system.backupExport}
              </button>
              <label className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-[var(--border-strong)] hover:bg-[var(--bg-elevated)] text-xs font-semibold cursor-pointer">
                <RotateCcw className="w-4 h-4" /> {t.system.backupRestore}
                <input type="file" accept=".json,application/json" onChange={handleSelectBackupFile} className="hidden" />
              </label>
            </div>

            {restorePreview && (
              <div className="rounded-xl border border-[var(--accent-primary)]/35 bg-[var(--accent-primary)]/8 p-4 space-y-3 text-xs">
                <div className="font-semibold text-[var(--text-primary)]">
                  Preview: {backupFileName}
                  {restorePreview.exportedAt ? ` · ${formatDate(restorePreview.exportedAt)}` : ''}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-[var(--text-secondary)]">
                  <span>Customers: <strong className="text-[var(--text-primary)] tabular-nums">{restorePreview.counts.customers}</strong></span>
                  <span>Products: <strong className="text-[var(--text-primary)] tabular-nums">{restorePreview.counts.products}</strong></span>
                  <span>Invoices: <strong className="text-[var(--text-primary)] tabular-nums">{restorePreview.counts.invoices}</strong></span>
                  <span>Payments: <strong className="text-[var(--text-primary)] tabular-nums">{restorePreview.counts.payments}</strong></span>
                  <span>Expenses: <strong className="text-[var(--text-primary)] tabular-nums">{restorePreview.counts.expenses}</strong></span>
                  <span>Feedback: <strong className="text-[var(--text-primary)] tabular-nums">{restorePreview.counts.feedback}</strong></span>
                </div>
                {restorePreview.warnings.map((w, i) => (
                  <p key={i} className="text-[var(--semantic-warning)]">{w}</p>
                ))}
                <p className="text-[var(--text-muted)]">{t.system.restoreWarning}</p>
                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    disabled={restoring}
                    onClick={handleConfirmRestore}
                    className="px-4 py-2 rounded-lg bg-[var(--accent-primary)] text-white font-semibold disabled:opacity-60"
                  >
                    {restoring ? t.loading : t.system.restoreConfirmBtn}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setRestorePreview(null);
                      setBackupFileJson(null);
                      setBackupFileName('');
                    }}
                    className="px-4 py-2 rounded-lg border border-[var(--border-strong)]"
                  >
                    {t.cancel}
                  </button>
                </div>
              </div>
            )}

            <div className="border-t border-[var(--border-subtle)] pt-4 space-y-2">
              <h3 className="text-xs font-semibold text-[var(--text-secondary)]">{t.system.recentBackups}</h3>
              {backupHistory.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)]">{t.system.noBackups}</p>
              ) : (
                <div className="divide-y divide-[var(--border-subtle)] text-xs">
                  {backupHistory.slice(0, 6).map((b, i) => (
                    <div key={i} className="py-1.5 flex items-center justify-between gap-2 text-[var(--text-secondary)]">
                      <span>{formatDate(b.createdAt)} · {b.reason}</span>
                      <span className="font-mono tabular-nums">{Math.max(1, Math.round(b.sizeBytes / 1024))} KB</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="surface-card rounded-xl p-6 border-[#F06474]/30 space-y-3">
            <h2 className="font-display text-base font-semibold text-[#F06474]">Delete Account &amp; Workspace</h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Type <span className="font-mono font-bold">DELETE</span> to permanently erase your business records. An automatic backup snapshot is saved first before removal.
            </p>
            <input
              value={deleteConfirm}
              onChange={(e) => setDeleteConfirm(e.target.value)}
              placeholder="Type DELETE"
              className="input-field w-full rounded-lg px-3 py-2 text-sm font-mono"
            />
            <button
              type="button"
              onClick={handleDeleteAccount}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#D64556] hover:bg-[#bf3948] text-white text-xs font-semibold"
            >
              <Trash2 className="w-4 h-4" /> Permanently Delete Workspace
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
