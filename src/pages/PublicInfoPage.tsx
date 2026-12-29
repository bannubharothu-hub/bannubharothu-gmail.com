import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, ArrowLeft } from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo';
import type { SubscriptionPlanDef } from '../platformTypes';

export type PublicPageKind = 'pricing' | 'features' | 'about' | 'contact' | 'faq' | 'privacy' | 'terms';

export function PublicInfoPage({ kind }: { kind: PublicPageKind }) {
  const [plans, setPlans] = useState<SubscriptionPlanDef[]>([]);
  const [contact, setContact] = useState({ name: '', email: '', company: '', message: '' });
  const [contactStatus, setContactStatus] = useState('');

  useEffect(() => {
    if (kind === 'pricing') {
      fetch('/api/public/plans')
        .then((r) => r.json())
        .then((j) => { if (j?.ok && Array.isArray(j.data)) setPlans(j.data); })
        .catch(() => undefined);
    }
  }, [kind]);

  const submitContact = async (e: React.FormEvent) => {
    e.preventDefault();
    setContactStatus('');
    try {
      const res = await fetch('/api/public/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(contact),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        setContactStatus(json.error || 'Could not submit inquiry.');
        return;
      }
      setContact({ name: '', email: '', company: '', message: '' });
      setContactStatus('Thank you! Your message has been recorded.');
    } catch {
      setContactStatus('Network error. Please retry.');
    }
  };

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] flex flex-col">
      <header className="border-b border-[var(--border-subtle)] px-6 py-4 flex items-center justify-between gap-4">
        <Link to="/" className="flex items-center gap-2"><BrandLogo /></Link>
        <nav className="hidden md:flex items-center gap-5 text-xs text-[var(--text-secondary)]">
          <Link to="/features" className="hover:text-[var(--text-primary)]">Features</Link>
          <Link to="/pricing" className="hover:text-[var(--text-primary)]">Pricing</Link>
          <Link to="/about" className="hover:text-[var(--text-primary)]">About</Link>
          <Link to="/faq" className="hover:text-[var(--text-primary)]">FAQ</Link>
          <Link to="/contact" className="hover:text-[var(--text-primary)]">Contact</Link>
        </nav>
        <div className="flex items-center gap-2">
          <Link to="/login" className="px-3 py-1.5 rounded-lg text-xs border border-[var(--border-subtle)]">Sign In</Link>
          <Link to="/register" className="px-3 py-1.5 rounded-lg text-xs bg-[var(--accent-primary)] text-white font-medium">Get Started</Link>
        </div>
      </header>

      <main className="flex-1 max-w-5xl w-full mx-auto px-6 py-12 space-y-8">
        <Link to="/" className="inline-flex items-center gap-1.5 text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)]">
          <ArrowLeft className="w-3.5 h-3.5" /> Back to Home
        </Link>

        {kind === 'pricing' && (
          <div className="space-y-6">
            <div><h1 className="text-3xl font-extrabold">Simple, Transparent Plans</h1><p className="text-sm text-[var(--text-secondary)] mt-2">Start free and scale smoothly as your business grows. Live billing activates only when a merchant payment gateway is connected.</p></div>
            <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-5 gap-4">
              {plans.map((p) => (
                <div key={p.code} className="surface-card rounded-xl p-4 space-y-3 flex flex-col justify-between">
                  <div>
                    <div className="font-bold">{p.name}</div>
                    <div className="text-2xl font-extrabold mt-1 tabular-nums">₹{p.monthlyPriceInr.toLocaleString('en-IN')}<span className="text-xs font-normal text-[var(--text-muted)]">/mo</span></div>
                    <p className="text-xs text-[var(--text-secondary)] mt-2">{p.description}</p>
                    <ul className="space-y-1 mt-3 text-xs text-[var(--text-secondary)]">
                      {p.features.map((f) => <li key={f} className="flex gap-1.5"><Check className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" /><span>{f}</span></li>)}
                    </ul>
                  </div>
                  <Link to="/register" className="w-full py-2 text-center rounded-lg text-xs font-semibold bg-[var(--accent-primary)] text-white">Start Free</Link>
                </div>
              ))}
            </div>
          </div>
        )}

        {kind === 'features' && (
          <div className="space-y-4">
            <h1 className="text-3xl font-extrabold">Platform Capabilities</h1>
            <div className="grid md:grid-cols-2 gap-4 text-sm">
              {[
                ['GST Billing & Payments', 'Create accurate invoices with CGST/SGST rounding, partial payments, stock restoration on cancel, and Razorpay/Stripe gateway verification.'],
                ['Inventory & Purchasing', 'Manage SKUs, low-stock alerts, suppliers, purchase orders with atomic receiving, and return adjustments.'],
                ['AI Growth Suite', 'Server-side Gemini insights for feedback sentiment, 13-section business plans, marketing copy, assistant chat, and statistical forecasting.'],
                ['Multilingual & PWA', 'Full English, Telugu (తెలుగు), and Hindi (हिन्दी) parity with dark/light themes and installable Progressive Web App support.'],
              ].map(([title, body]) => (
                <div key={title} className="surface-card rounded-xl p-5 space-y-1"><h2 className="font-bold">{title}</h2><p className="text-xs text-[var(--text-secondary)]">{body}</p></div>
              ))}
            </div>
          </div>
        )}

        {kind === 'about' && (
          <div className="space-y-4 max-w-2xl">
            <h1 className="text-3xl font-extrabold">About One Vision. Multiple Innovations.</h1>
            <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
              Built for shop owners, retailers, freelancers, startups, and growing teams who need billing, inventory, customers, operations, and AI insights under one secure, multilingual platform.
            </p>
          </div>
        )}

        {kind === 'faq' && (
          <div className="space-y-4 max-w-3xl">
            <h1 className="text-3xl font-extrabold">Frequently Asked Questions</h1>
            {[
              ['Are external payment or messaging APIs live by default?', 'No. All external integrations (Razorpay, Stripe, Resend, SendGrid, WhatsApp, SMS, PostgreSQL) remain clearly marked NOT CONNECTED until you supply and verify real credentials.'],
              ['Is my business data isolated from other businesses?', 'Yes. Every authenticated request derives businessId strictly from your verified server session token.'],
              ['Which languages are supported?', 'English, Telugu (తెలుగు), and Hindi (हिन्दी) across navigation, templates, and AI workflows.'],
            ].map(([q, a]) => (
              <div key={q} className="surface-card rounded-xl p-5"><h2 className="font-semibold text-sm">{q}</h2><p className="text-xs text-[var(--text-secondary)] mt-1">{a}</p></div>
            ))}
          </div>
        )}

        {kind === 'contact' && (
          <form onSubmit={submitContact} className="surface-card rounded-xl p-6 max-w-lg space-y-3">
            <h1 className="text-2xl font-bold">Contact Us</h1>
            {contactStatus && <div className="p-2.5 rounded text-xs bg-emerald-500/10 border border-emerald-500/30 text-emerald-300">{contactStatus}</div>}
            <input required value={contact.name} onChange={(e) => setContact({ ...contact, name: e.target.value })} placeholder="Your name" className="input-field w-full rounded-lg px-3 py-2 text-xs" />
            <input required type="email" value={contact.email} onChange={(e) => setContact({ ...contact, email: e.target.value })} placeholder="Email address" className="input-field w-full rounded-lg px-3 py-2 text-xs" />
            <input value={contact.company} onChange={(e) => setContact({ ...contact, company: e.target.value })} placeholder="Business name (optional)" className="input-field w-full rounded-lg px-3 py-2 text-xs" />
            <textarea required minLength={10} rows={4} value={contact.message} onChange={(e) => setContact({ ...contact, message: e.target.value })} placeholder="How can we help?" className="input-field w-full rounded-lg px-3 py-2 text-xs" />
            <button type="submit" className="px-4 py-2 rounded-lg text-xs font-semibold bg-[var(--accent-primary)] text-white">Send Inquiry</button>
          </form>
        )}

        {kind === 'privacy' && (
          <div className="space-y-3 max-w-3xl text-xs text-[var(--text-secondary)] leading-relaxed">
            <h1 className="text-3xl font-extrabold text-[var(--text-primary)]">Privacy Policy</h1>
            <p>Each workspace owns its business records and may export a full JSON snapshot or permanently delete its account from Settings. Sensitive provider keys are encrypted with AES-256-GCM on the server and never exposed in browser bundles.</p>
            <p>DPDP-aligned consent toggles and retention controls are provided inside the Support & Privacy module.</p>
          </div>
        )}

        {kind === 'terms' && (
          <div className="space-y-3 max-w-3xl text-xs text-[var(--text-secondary)] leading-relaxed">
            <h1 className="text-3xl font-extrabold text-[var(--text-primary)]">Terms of Service</h1>
            <p>AI forecasts, business plans, and recommendations are informational estimates and must be reviewed by qualified business owners or accountants before financial or tax filing decisions.</p>
          </div>
        )}
      </main>

      <footer className="border-t border-[var(--border-subtle)] px-6 py-4 text-xs text-[var(--text-muted)] flex flex-wrap justify-between gap-2">
        <span>One Vision. Multiple Innovations.</span>
        <div className="flex gap-4">
          <Link to="/privacy" className="hover:text-[var(--text-primary)]">Privacy</Link>
          <Link to="/terms" className="hover:text-[var(--text-primary)]">Terms</Link>
          <Link to="/contact" className="hover:text-[var(--text-primary)]">Contact</Link>
        </div>
      </footer>
    </div>
  );
}
