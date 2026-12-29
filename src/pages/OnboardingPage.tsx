import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Check, Loader2, Upload } from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo';
import { useApp } from '../context/AppContext';
import { apiRequest } from '../lib/api';
import type { BusinessProfile, CurrencyCode, UserPublic } from '../types';

const CATEGORIES = [
  'Retail & General Store',
  'Clothing & Apparel',
  'Electronics & Appliances',
  'Grocery & Organics',
  'Bakery / Cafe / Restaurant',
  'Health, Pharmacy & Wellness',
  'Beauty & Salon',
  'Consulting & Freelancing',
  'Home Goods & Decor',
  'Hardware & Stationery',
  'Wholesale & Distribution',
  'Other Small Business',
];

const CURRENCIES: Array<{ code: CurrencyCode; label: string }> = [
  { code: 'INR', label: 'INR (₹) — Indian Rupee' },
  { code: 'USD', label: 'USD ($) — US Dollar' },
  { code: 'EUR', label: 'EUR (€) — Euro' },
  { code: 'GBP', label: 'GBP (£) — British Pound' },
  { code: 'AED', label: 'AED — UAE Dirham' },
];

export function OnboardingPage() {
  const { user, business, t, updateBusinessLocal, updateUserLocal, toast } = useApp();
  const navigate = useNavigate();

  const [step, setStep] = useState(Math.min(Math.max(business?.onboardingStep || 1, 1), 8));
  const [saving, setSaving] = useState(false);

  const [ownerName, setOwnerName] = useState(user?.ownerName || '');
  const [phone, setPhone] = useState(business?.phone || user?.phone || '');
  const [businessName, setBusinessName] = useState(business?.businessName || '');
  const [businessEmail, setBusinessEmail] = useState(business?.email || user?.email || '');
  const [category, setCategory] = useState(business?.category || CATEGORIES[0]);
  const [address, setAddress] = useState(business?.address || '');
  const [city, setCity] = useState(business?.city || '');
  const [stateName, setStateName] = useState(business?.state || '');
  const [country, setCountry] = useState(business?.country || 'India');
  const [currency, setCurrency] = useState<CurrencyCode>(business?.currency || 'INR');
  const [taxEnabled, setTaxEnabled] = useState(business?.taxSettings.taxEnabled ?? true);
  const [taxName, setTaxName] = useState(business?.taxSettings.taxName || 'GST');
  const [taxRate, setTaxRate] = useState(business?.taxSettings.taxRate ?? 18);
  const [gstNumber, setGstNumber] = useState(business?.taxSettings.gstNumber || '');
  const [invoicePrefix, setInvoicePrefix] = useState(business?.taxSettings.invoicePrefix || 'INV');
  const [logoDataUrl, setLogoDataUrl] = useState(business?.logoDataUrl || '');

  const stepLabels = [
    t.onboarding.stepOwner,
    t.onboarding.stepBusiness,
    t.onboarding.stepCategory,
    t.onboarding.stepLocation,
    t.onboarding.stepCurrency,
    t.onboarding.stepTax,
    t.onboarding.stepLogo,
    t.onboarding.stepFinish,
  ];

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      toast('error', 'Please upload a PNG, JPEG, or WebP logo image.');
      return;
    }
    if (file.size > 1_000_000) {
      toast('error', 'Logo image must be under 1 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setLogoDataUrl(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const persistProgress = async (nextStep: number, complete = false) => {
    setSaving(true);
    try {
      if (ownerName.trim() && ownerName !== user?.ownerName) {
        const u = await apiRequest<UserPublic>('/api/auth/profile', {
          method: 'PUT',
          body: JSON.stringify({ ownerName: ownerName.trim(), phone: phone.trim() }),
        });
        updateUserLocal(u);
      }

      const updatedBiz = await apiRequest<BusinessProfile>('/api/business', {
        method: 'PUT',
        body: JSON.stringify({
          businessName: businessName.trim() || business?.businessName,
          email: businessEmail.trim(),
          phone: phone.trim(),
          category,
          address: address.trim(),
          city: city.trim(),
          state: stateName.trim(),
          location: [city.trim(), stateName.trim(), country.trim()].filter(Boolean).join(', '),
          country: country.trim(),
          currency,
          logoDataUrl,
          onboardingStep: nextStep,
          onboardingCompleted: complete,
          taxSettings: {
            taxEnabled,
            taxName: taxName.trim() || 'GST',
            taxRate: Number(taxRate) || 0,
            gstNumber: gstNumber.trim(),
            includeTaxInPrice: business?.taxSettings.includeTaxInPrice ?? false,
            allowNegativeStock: business?.taxSettings.allowNegativeStock ?? false,
            invoicePrefix: invoicePrefix.trim().toUpperCase() || 'INV',
          },
        }),
      });
      updateBusinessLocal(updatedBiz);
      if (complete) {
        toast('success', 'Workspace setup complete.');
        navigate('/dashboard');
      } else {
        setStep(nextStep);
      }
    } catch (err) {
      toast('error', err instanceof Error ? err.message : 'Failed to save setup.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] py-10 px-6">
      <div className="max-w-3xl mx-auto">
        <div className="flex items-center justify-between gap-4 mb-8">
          <BrandLogo />
          <button
            type="button"
            onClick={() => persistProgress(step, true)}
            className="text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] underline underline-offset-4"
          >
            {t.onboarding.skipForNow}
          </button>
        </div>

        <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight">{t.onboarding.title}</h1>
        <p className="mt-1.5 text-sm text-[var(--text-secondary)]">{t.onboarding.subtitle}</p>

        {/* Stepper */}
        <div className="mt-8 grid grid-cols-4 sm:grid-cols-8 gap-2">
          {stepLabels.map((label, idx) => {
            const num = idx + 1;
            const active = num === step;
            const done = num < step;
            return (
              <button
                key={label}
                type="button"
                onClick={() => setStep(num)}
                className="text-left group"
                title={label}
              >
                <div
                  className={`h-1.5 rounded-full transition-colors ${
                    done
                      ? 'bg-[var(--semantic-success)]'
                      : active
                        ? 'bg-[var(--accent-primary)]'
                        : 'bg-[var(--bg-elevated)]'
                  }`}
                />
                <div className={`mt-1.5 text-[11px] truncate ${active ? 'text-[var(--text-primary)] font-semibold' : 'text-[var(--text-muted)]'}`}>
                  {num}. {label.split(' ')[0]}
                </div>
              </button>
            );
          })}
        </div>

        <div className="mt-6 surface-card rounded-2xl p-6 sm:p-8">
          <h2 className="font-display text-xl font-semibold mb-6">
            {step}. {stepLabels[step - 1]}
          </h2>

          {step === 1 && (
            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">{t.auth.ownerName}</label>
                <input
                  type="text"
                  value={ownerName}
                  onChange={(e) => setOwnerName(e.target.value)}
                  className="input-field w-full rounded-lg px-3.5 py-2.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">{t.auth.phone}</label>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="input-field w-full rounded-lg px-3.5 py-2.5 text-sm"
                  placeholder="+91 98765 43210"
                />
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">{t.auth.businessName}</label>
                <input
                  type="text"
                  value={businessName}
                  onChange={(e) => setBusinessName(e.target.value)}
                  className="input-field w-full rounded-lg px-3.5 py-2.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">Business Email</label>
                <input
                  type="email"
                  value={businessEmail}
                  onChange={(e) => setBusinessEmail(e.target.value)}
                  className="input-field w-full rounded-lg px-3.5 py-2.5 text-sm"
                />
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="grid sm:grid-cols-2 gap-3">
              {CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategory(cat)}
                  className={`p-3.5 rounded-xl border text-left text-sm transition-colors flex items-center justify-between ${
                    category === cat
                      ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)]/12 text-[var(--text-primary)] font-medium'
                      : 'border-[var(--border-subtle)] hover:bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                  }`}
                >
                  <span>{cat}</span>
                  {category === cat && <Check className="w-4 h-4 text-[var(--accent-primary)]" />}
                </button>
              ))}
            </div>
          )}

          {step === 4 && (
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">Street Address</label>
                <input
                  type="text"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  className="input-field w-full rounded-lg px-3.5 py-2.5 text-sm"
                  placeholder="Building, street, area"
                />
              </div>
              <div className="grid sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">City</label>
                  <input
                    type="text"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="input-field w-full rounded-lg px-3.5 py-2.5 text-sm"
                    placeholder="Hyderabad"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">State</label>
                  <input
                    type="text"
                    value={stateName}
                    onChange={(e) => setStateName(e.target.value)}
                    className="input-field w-full rounded-lg px-3.5 py-2.5 text-sm"
                    placeholder="Telangana"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">Country</label>
                  <input
                    type="text"
                    value={country}
                    onChange={(e) => setCountry(e.target.value)}
                    className="input-field w-full rounded-lg px-3.5 py-2.5 text-sm"
                  />
                </div>
              </div>
            </div>
          )}

          {step === 5 && (
            <div className="space-y-3">
              {CURRENCIES.map((c) => (
                <button
                  key={c.code}
                  type="button"
                  onClick={() => setCurrency(c.code)}
                  className={`w-full p-4 rounded-xl border text-left text-sm flex items-center justify-between transition-colors ${
                    currency === c.code
                      ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)]/12 text-[var(--text-primary)] font-medium'
                      : 'border-[var(--border-subtle)] hover:bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                  }`}
                >
                  <span>{c.label}</span>
                  {currency === c.code && <Check className="w-4 h-4 text-[var(--accent-primary)]" />}
                </button>
              ))}
            </div>
          )}

          {step === 6 && (
            <div className="space-y-4">
              <label className="flex items-center gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={taxEnabled}
                  onChange={(e) => setTaxEnabled(e.target.checked)}
                  className="w-4 h-4 rounded accent-[#7666F5]"
                />
                <span className="text-sm font-medium text-[var(--text-primary)]">Enable tax / GST calculations on invoices</span>
              </label>
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">Tax Label</label>
                  <input
                    type="text"
                    value={taxName}
                    onChange={(e) => setTaxName(e.target.value)}
                    className="input-field w-full rounded-lg px-3.5 py-2.5 text-sm"
                    placeholder="GST"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">Default Tax Rate (%)</label>
                  <input
                    type="number"
                    min={0}
                    max={50}
                    value={taxRate}
                    onChange={(e) => setTaxRate(Number(e.target.value))}
                    className="input-field w-full rounded-lg px-3.5 py-2.5 text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">GSTIN / Tax Registration (Optional)</label>
                  <input
                    type="text"
                    value={gstNumber}
                    onChange={(e) => setGstNumber(e.target.value)}
                    className="input-field w-full rounded-lg px-3.5 py-2.5 text-sm font-mono"
                    placeholder="36ABCDE1234F1Z5"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">Invoice Prefix</label>
                  <input
                    type="text"
                    value={invoicePrefix}
                    onChange={(e) => setInvoicePrefix(e.target.value)}
                    className="input-field w-full rounded-lg px-3.5 py-2.5 text-sm font-mono uppercase"
                    placeholder="INV"
                  />
                </div>
              </div>
            </div>
          )}

          {step === 7 && (
            <div className="flex flex-col sm:flex-row items-center gap-6">
              <div className="w-24 h-24 rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-elevated)] flex items-center justify-center overflow-hidden shrink-0">
                {logoDataUrl ? (
                  <img src={logoDataUrl} alt="Business logo preview" className="w-full h-full object-contain p-2" />
                ) : (
                  <Upload className="w-6 h-6 text-[var(--text-muted)]" />
                )}
              </div>
              <div>
                <label className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-strong)] text-sm font-medium cursor-pointer hover:bg-[var(--accent-primary)]/10">
                  <Upload className="w-4 h-4" />
                  <span>Upload Logo (PNG/JPG/WebP)</span>
                  <input type="file" accept="image/png,image/jpeg,image/webp" onChange={handleLogoUpload} className="hidden" />
                </label>
                <p className="mt-2 text-xs text-[var(--text-muted)]">Optional. Max file size 1 MB. Shown in your dashboard and PDF invoices.</p>
                {logoDataUrl && (
                  <button
                    type="button"
                    onClick={() => setLogoDataUrl('')}
                    className="mt-2 text-xs text-[#F06474] hover:underline"
                  >
                    Remove logo
                  </button>
                )}
              </div>
            </div>
          )}

          {step === 8 && (
            <div className="space-y-4">
              <p className="text-sm text-[var(--text-secondary)]">
                Review your workspace configuration before launching your dashboard. You can change any of these anytime under Settings.
              </p>
              <dl className="grid sm:grid-cols-2 gap-4 text-sm border-t border-[var(--border-subtle)] pt-4">
                <div><dt className="text-xs text-[var(--text-muted)]">Owner</dt><dd className="font-medium">{ownerName || '—'}</dd></div>
                <div><dt className="text-xs text-[var(--text-muted)]">Business</dt><dd className="font-medium">{businessName || '—'}</dd></div>
                <div><dt className="text-xs text-[var(--text-muted)]">Category</dt><dd className="font-medium">{category}</dd></div>
                <div><dt className="text-xs text-[var(--text-muted)]">Location</dt><dd className="font-medium">{[city, stateName, country].filter(Boolean).join(', ') || '—'}</dd></div>
                <div><dt className="text-xs text-[var(--text-muted)]">Currency</dt><dd className="font-medium font-mono">{currency}</dd></div>
                <div><dt className="text-xs text-[var(--text-muted)]">Tax</dt><dd className="font-medium">{taxEnabled ? `${taxName} (${taxRate}%)` : 'Disabled'}</dd></div>
              </dl>
            </div>
          )}

          <div className="mt-8 pt-6 border-t border-[var(--border-subtle)] flex items-center justify-between">
            <button
              type="button"
              disabled={step <= 1 || saving}
              onClick={() => setStep((s) => Math.max(1, s - 1))}
              className="px-4 py-2 rounded-lg border border-[var(--border-strong)] text-sm font-medium disabled:opacity-40 hover:bg-[var(--bg-elevated)]"
            >
              {t.back}
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => (step < 8 ? persistProgress(step + 1, false) : persistProgress(8, true))}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] text-white text-sm font-semibold transition-colors disabled:opacity-60"
            >
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              {step < 8 ? t.next : t.finish}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
