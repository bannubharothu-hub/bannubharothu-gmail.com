import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  BarChart3,
  Bell,
  Bot,
  ChevronDown,
  FileSpreadsheet,
  Globe2,
  Megaphone,
  MessageSquareText,
  Package,
  ReceiptText,
  ShieldCheck,
  Sparkles,
  Users,
  Wallet,
} from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo';
import { useApp } from '../context/AppContext';
import type { Language } from '../types';
import heroImg from '../assets/images/hero_platform_command_1798549995720.jpg';
import aiImg from '../assets/images/module_ai_intelligence_1798549996341.jpg';
import studioImg from '../assets/images/multilingual_commerce_studio_1798549997101.jpg';

const HERO_IMG = heroImg;
const AI_IMG = aiImg;
const STUDIO_IMG = studioImg;

const TEN_MODULES = [
  { num: '01', title: 'Small Business Billing', desc: 'GST-ready invoices, custom line items, discounts, partial payments, PDF exports, and automatic stock deduction.', icon: ReceiptText },
  { num: '02', title: 'AI Customer Feedback Analyzer', desc: 'Paste reviews or upload CSV files to classify sentiment, surface complaints, and find product improvement ideas.', icon: MessageSquareText },
  { num: '03', title: 'AI Business Plan Generator', desc: 'Create 13-section plans in English, Telugu, or Hindi with explicit separation of assumptions and facts.', icon: FileSpreadsheet },
  { num: '04', title: 'Inventory Management', desc: 'SKUs, barcodes, supplier records, stock-in/out logs, low-stock alerts, and live cost-based valuation.', icon: Package },
  { num: '05', title: 'Expense & Income Tracker', desc: 'Record operating expenses separately from invoiced totals and collected cash for clear profit clarity.', icon: Wallet },
  { num: '06', title: 'AI Marketing Content Generator', desc: 'Draft Instagram captions, WhatsApp offers, headlines, and promo scripts with multiple editable variations.', icon: Megaphone },
  { num: '07', title: 'Customer Management (CRM)', desc: 'Centralized contact directory, purchase history, follow-up dates, notes, and real-time balance tracking.', icon: Users },
  { num: '08', title: 'Business Analytics', desc: 'Interactive revenue, expense, profit, product performance, and customer growth charts with CSV and PDF reports.', icon: BarChart3 },
  { num: '09', title: 'AI Business Assistant', desc: 'Ask questions about your sales, unpaid invoices, and top products using strictly your own workspace data.', icon: Bot },
  { num: '10', title: 'Payment Reminders', desc: 'Track upcoming, due-today, and overdue invoices with editable multilingual reminder drafts and audit logs.', icon: Bell },
];

const FAQS = [
  {
    q: 'Are my business records kept separate from other accounts?',
    a: 'Yes. Every registered user gets a unique business workspace ID enforced on the server across all invoices, customers, products, expenses, and AI conversations.',
  },
  {
    q: 'Which languages are supported?',
    a: 'English, Telugu (తెలుగు), and Hindi (हिन्दी). Switching languages updates the navigation, forms, labels, and directs AI outputs to respond in your chosen script.',
  },
  {
    q: 'Does the AI invent sales numbers or competitor stats?',
    a: 'No. The AI Business Assistant receives aggregated metrics directly from your recorded transactions, and the Business Plan Generator marks projections as assumptions.',
  },
  {
    q: 'Can I start with an empty workspace or test with sample data?',
    a: 'Every new account starts cleanly with empty states. If you want to explore charts right away, you can explicitly click Load Demo Data from the dashboard.',
  },
  {
    q: 'How are invoices and inventory connected?',
    a: 'Finalizing an invoice deducts product stock safely and records a movement entry. Editing a finalized invoice calculates only the quantity difference to prevent duplicate deductions.',
  },
];

export function LandingPage() {
  const { language, setLanguage, t, toast } = useApp();
  const navigate = useNavigate();
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [contactForm, setContactForm] = useState({ name: '', email: '', message: '' });
  const [contactSubmitted, setContactSubmitted] = useState(false);

  const handleContactSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!contactForm.name.trim() || !contactForm.email.includes('@') || contactForm.message.trim().length < 8) {
      toast('error', 'Please fill out your name, a valid email, and a short message.');
      return;
    }
    setContactSubmitted(true);
    toast('success', 'Inquiry noted locally. Connect an email service to forward messages externally.');
  };

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] overflow-x-hidden">
      {/* Top Bar Contract: exactly 3 zones */}
      <header className="sticky top-0 z-40 border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)]/90 backdrop-blur-md">
        <div className="max-w-[1200px] mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <a href="#top" className="shrink-0 whitespace-nowrap" aria-label="One Vision. Multiple Innovations.">
            <BrandLogo />
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[var(--text-secondary)]">
            <a href="#features" className="hover:text-[var(--text-primary)] transition-colors whitespace-nowrap shrink-0">
              {t.landing.features}
            </a>
            <a href="#modules" className="hover:text-[var(--text-primary)] transition-colors whitespace-nowrap shrink-0">
              {t.landing.modules}
            </a>
            <a href="#ai" className="hover:text-[var(--text-primary)] transition-colors whitespace-nowrap shrink-0">
              {t.landing.aiSuite}
            </a>
            <a href="#languages" className="hover:text-[var(--text-primary)] transition-colors whitespace-nowrap shrink-0">
              {t.landing.languages}
            </a>
            <a href="#faq" className="hover:text-[var(--text-primary)] transition-colors whitespace-nowrap shrink-0">
              {t.landing.faq}
            </a>
          </nav>

          <div className="shrink-0 flex items-center gap-3">
            <Link
              to="/register"
              className="px-4 py-2 rounded-lg bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0"
            >
              {t.landing.getStarted}
            </Link>
          </div>
        </div>
      </header>

      <main id="top">
        {/* Hero Section */}
        <section className="relative overflow-hidden border-b border-[var(--border-subtle)]">
          <div className="max-w-[1200px] mx-auto px-6 py-16 lg:py-24 grid lg:grid-cols-12 gap-12 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center">
              <p className="text-xs font-medium tracking-[0.06em] text-[var(--accent-primary)] mb-4">
                {t.tagline}
              </p>
              <h1
                className="font-display font-bold tracking-[-0.025em] leading-[1.08] text-[var(--text-primary)]"
                style={{ fontSize: 'clamp(2.25rem, 4vw, 3.5rem)', textWrap: 'balance' }}
              >
                {t.landing.heroHeadline}
              </h1>
              <p className="mt-5 text-base leading-[1.68] text-[var(--text-secondary)] max-w-xl">
                {t.landing.heroDescription}
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={() => navigate('/register')}
                  className="inline-flex items-center gap-2 px-6 py-3 rounded-lg bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] text-white text-sm font-semibold transition-colors whitespace-nowrap"
                >
                  {t.landing.getStarted}
                  <ArrowRight className="w-4 h-4" />
                </button>
                <a
                  href="#modules"
                  className="inline-flex items-center gap-2 px-6 py-3 rounded-lg border border-[var(--border-strong)] hover:bg-[var(--bg-elevated)] text-[var(--text-primary)] text-sm font-medium transition-colors whitespace-nowrap"
                >
                  {t.landing.exploreFeatures}
                </a>
                <Link
                  to="/login"
                  className="text-sm font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] underline underline-offset-4 transition-colors whitespace-nowrap"
                >
                  {t.landing.signIn}
                </Link>
              </div>

              <div className="mt-10 pt-6 border-t border-[var(--border-subtle)] flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-[var(--text-secondary)]">
                <span>10 Integrated Modules</span>
                <span aria-hidden="true">·</span>
                <span>English · తెలుగు · हिन्दी</span>
                <span aria-hidden="true">·</span>
                <span>GST &amp; INR Ready</span>
                <span aria-hidden="true">·</span>
                <span>Isolated Business Workspaces</span>
              </div>
            </div>

            <div className="lg:col-span-6 relative min-h-[280px] rounded-2xl overflow-hidden border border-[var(--border-subtle)] bg-[#151827]">
              <img
                src={HERO_IMG}
                alt="Floating dark glass analytics interface layers showing revenue and business trends"
                className="w-full h-full object-cover lg:h-full"
                referrerPolicy="no-referrer"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#10121B]/70 via-transparent to-transparent pointer-events-none" />
              <div className="absolute bottom-5 left-5 right-5 flex items-center justify-between text-xs text-[#F5F6FA]/90">
                <span>Unified billing, stock &amp; analytics</span>
                <span className="font-mono tabular-nums text-[#22C9A2]">One Workspace</span>
              </div>
            </div>
          </div>
        </section>

        {/* Platform Features Bento */}
        <section id="features" className="max-w-[1200px] mx-auto px-6 py-20">
          <div className="max-w-2xl">
            <h2 className="font-display text-3xl font-bold tracking-tight text-[var(--text-primary)]">
              Built for practical daily operations
            </h2>
            <p className="mt-3 text-base text-[var(--text-secondary)] leading-relaxed">
              Every module shares a single customer, product, and invoice database—eliminating manual re-entry across spreadsheets.
            </p>
          </div>

          <div className="mt-10 grid md:grid-cols-3 gap-6">
            <div className="md:col-span-2 surface-card rounded-2xl p-8 flex flex-col justify-between">
              <div>
                <div className="text-xs font-medium text-[var(--accent-primary)] mb-3">Connected Ledger</div>
                <h3 className="font-display text-xl font-semibold text-[var(--text-primary)]">
                  Billing, inventory, and CRM move together
                </h3>
                <p className="mt-3 text-sm leading-relaxed text-[var(--text-secondary)] max-w-xl">
                  When an invoice is finalized, stock quantities adjust automatically with movement logs, customer lifetime totals update immediately, and editing an invoice only applies the exact quantity delta to prevent double deductions.
                </p>
              </div>
              <div className="mt-6 pt-5 border-t border-[var(--border-subtle)] flex flex-wrap gap-x-6 gap-y-2 text-xs text-[var(--text-secondary)]">
                <span>PDF Invoice Downloads</span>
                <span aria-hidden="true">·</span>
                <span>Partial Payment Tracking</span>
                <span aria-hidden="true">·</span>
                <span>CGST &amp; SGST Breakdown</span>
              </div>
            </div>

            <div className="surface-card rounded-2xl p-8 flex flex-col justify-between">
              <div>
                <ShieldCheck className="w-6 h-6 text-[var(--semantic-success)] mb-4" />
                <h3 className="font-display text-xl font-semibold text-[var(--text-primary)]">
                  Honest accounting &amp; isolation
                </h3>
                <p className="mt-3 text-sm leading-relaxed text-[var(--text-secondary)]">
                  Invoiced totals, cash collected, outstanding balances, and operating expenses are always calculated separately—never blended into misleading profit claims.
                </p>
              </div>
              <p className="mt-6 text-xs text-[var(--text-muted)]">
                Per-business data scoping verified on every API route.
              </p>
            </div>
          </div>
        </section>

        {/* All 10 Business Modules */}
        <section id="modules" className="border-y border-[var(--border-subtle)] bg-[var(--bg-sidebar)]/50">
          <div className="max-w-[1200px] mx-auto px-6 py-20">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-12">
              <div className="max-w-xl">
                <h2 className="font-display text-3xl font-bold tracking-tight text-[var(--text-primary)]">
                  Ten integrated business modules
                </h2>
                <p className="mt-3 text-base text-[var(--text-secondary)]">
                  Everything a retailer, freelancer, or growing small business needs under one navigation bar.
                </p>
              </div>
              <Link
                to="/register"
                className="text-sm font-semibold text-[var(--accent-primary)] hover:underline whitespace-nowrap"
              >
                Open your workspace →
              </Link>
            </div>

            <div className="grid sm:grid-cols-2 lg:grid-cols-2 gap-x-10 gap-y-2">
              {TEN_MODULES.map((mod) => {
                const Icon = mod.icon;
                return (
                  <div
                    key={mod.num}
                    className="py-5 border-b border-[var(--border-subtle)] flex items-start gap-4 group"
                  >
                    <div className="mt-0.5 w-10 h-10 rounded-lg surface-elevated flex items-center justify-center shrink-0 text-[var(--accent-primary)]">
                      <Icon className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-baseline gap-2.5">
                        <span className="font-mono text-xs text-[var(--text-muted)] tabular-nums">{mod.num}.</span>
                        <h3 className="font-display text-base font-semibold text-[var(--text-primary)]">
                          {mod.title}
                        </h3>
                      </div>
                      <p className="mt-1.5 text-sm leading-relaxed text-[var(--text-secondary)]">{mod.desc}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* AI Capabilities */}
        <section id="ai" className="max-w-[1200px] mx-auto px-6 py-20">
          <div className="grid lg:grid-cols-12 gap-12 items-stretch">
            <div className="lg:col-span-5 rounded-2xl overflow-hidden border border-[var(--border-subtle)] bg-[#151827] min-h-[280px]">
              <img
                src={AI_IMG}
                alt="Precision glass prisms refracting violet and cobalt light representing unified AI intelligence"
                className="w-full h-full object-cover"
                referrerPolicy="no-referrer"
              />
            </div>
            <div className="lg:col-span-7 flex flex-col justify-center">
              <div className="inline-flex items-center gap-2 text-xs font-medium text-[var(--accent-primary)] mb-3">
                <Sparkles className="w-4 h-4" />
                <span>Server-Side Gemini Intelligence</span>
              </div>
              <h2 className="font-display text-3xl font-bold tracking-tight text-[var(--text-primary)]">
                Four practical AI tools grounded in your real inputs
              </h2>
              <p className="mt-4 text-base text-[var(--text-secondary)] leading-relaxed">
                All AI calls run securely on the server. Rather than inventing generic filler, each tool works directly on your uploaded reviews, business goals, product details, and verified workspace totals.
              </p>
              <div className="mt-8 grid sm:grid-cols-2 gap-6">
                <div>
                  <h3 className="text-sm font-semibold text-[var(--text-primary)]">Feedback Analyzer</h3>
                  <p className="mt-1 text-sm text-[var(--text-secondary)]">Sentiment breakdowns and actionable fixes from your actual customer reviews.</p>
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-[var(--text-primary)]">Business Plan Builder</h3>
                  <p className="mt-1 text-sm text-[var(--text-secondary)]">Editable 13-section plans with clear labels separating assumptions from verified facts.</p>
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-[var(--text-primary)]">Marketing Generator</h3>
                  <p className="mt-1 text-sm text-[var(--text-secondary)]">Multiple copy variations, campaign ideas, and short promo scripts ready to copy.</p>
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-[var(--text-primary)]">Business Assistant</h3>
                  <p className="mt-1 text-sm text-[var(--text-secondary)]">Conversational answers powered strictly by your authorized sales and expense metrics.</p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* How It Works */}
        <section className="border-t border-[var(--border-subtle)]">
          <div className="max-w-[1200px] mx-auto px-6 py-20">
            <h2 className="font-display text-3xl font-bold tracking-tight text-[var(--text-primary)]">
              {t.landing.howItWorks}
            </h2>
            <div className="mt-10 grid sm:grid-cols-2 lg:grid-cols-4 gap-8">
              {[
                { step: '01', title: 'Create your workspace', desc: 'Register with your business details and choose English, Telugu, or Hindi.' },
                { step: '02', title: 'Complete quick setup', desc: 'Configure location, INR or another currency, optional GST settings, and logo.' },
                { step: '03', title: 'Add real business data', desc: 'Create products, customers, invoices, and expenses—or load labeled demo records.' },
                { step: '04', title: 'Analyze & grow with AI', desc: 'Monitor profit charts, download PDFs, and run multilingual AI insights.' },
              ].map((item) => (
                <div key={item.step} className="pt-5 border-t border-[var(--border-strong)]">
                  <span className="font-mono text-xs text-[var(--accent-primary)] tabular-nums">{item.step}</span>
                  <h3 className="mt-2 font-display text-lg font-semibold text-[var(--text-primary)]">{item.title}</h3>
                  <p className="mt-2 text-sm text-[var(--text-secondary)] leading-relaxed">{item.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Supported Languages */}
        <section id="languages" className="border-y border-[var(--border-subtle)] bg-[var(--bg-sidebar)]/50">
          <div className="max-w-[1200px] mx-auto px-6 py-20 grid lg:grid-cols-12 gap-12 items-stretch">
            <div className="lg:col-span-7 flex flex-col justify-center">
              <div className="inline-flex items-center gap-2 text-xs font-medium text-[var(--accent-secondary)] mb-3">
                <Globe2 className="w-4 h-4" />
                <span>Native Script Support</span>
              </div>
              <h2 className="font-display text-3xl font-bold tracking-tight text-[var(--text-primary)]">
                Switch languages across the entire platform
              </h2>
              <p className="mt-4 text-base text-[var(--text-secondary)] leading-relaxed">
                Preview how One Vision adapts instantly in proper English, Telugu Unicode script, and Hindi Devanagari script. Your preference saves directly to your account profile.
              </p>

              <div className="mt-8 grid sm:grid-cols-3 gap-4">
                {(
                  [
                    { code: 'en' as Language, name: 'English', native: 'English', sample: 'Run your entire business.' },
                    { code: 'te' as Language, name: 'Telugu', native: 'తెలుగు', sample: 'మీ వ్యాపారాన్ని నిర్వహించండి.' },
                    { code: 'hi' as Language, name: 'Hindi', native: 'हिन्दी', sample: 'अपना व्यापार आगे बढ़ाएँ।' },
                  ]
                ).map((l) => (
                  <button
                    key={l.code}
                    type="button"
                    onClick={() => setLanguage(l.code)}
                    className={`text-left p-5 rounded-xl border transition-colors ${
                      language === l.code
                        ? 'bg-[var(--accent-primary)]/12 border-[var(--accent-primary)]'
                        : 'surface-card hover:bg-[var(--bg-elevated)]'
                    }`}
                  >
                    <div className="font-display text-lg font-bold text-[var(--text-primary)]">{l.native}</div>
                    <div className="text-xs text-[var(--text-muted)] mt-0.5">{l.name}</div>
                    <p className="mt-3 text-sm text-[var(--text-secondary)]">{l.sample}</p>
                  </button>
                ))}
              </div>
            </div>

            <div className="lg:col-span-5 rounded-2xl overflow-hidden border border-[var(--border-subtle)] bg-[#151827] min-h-[260px]">
              <img
                src={STUDIO_IMG}
                alt="Small business founder managing daily operations on a dark-mode laptop"
                className="w-full h-full object-cover"
                referrerPolicy="no-referrer"
              />
            </div>
          </div>
        </section>

        {/* Why Choose Us */}
        <section className="max-w-[1200px] mx-auto px-6 py-20">
          <h2 className="font-display text-3xl font-bold tracking-tight text-[var(--text-primary)]">
            {t.landing.whyChooseUs}
          </h2>
          <div className="mt-10 grid md:grid-cols-3 gap-6">
            {[
              {
                title: 'Zero double-counting',
                desc: 'Invoices, cash receipts, and operating expenses are tracked in distinct ledgers so analytics reflect reality.',
              },
              {
                title: 'Transparent integrations',
                desc: 'If email, WhatsApp, or cloud sync services are not connected, the app clearly says so rather than pretending messages were sent.',
              },
              {
                title: 'Export your data anytime',
                desc: 'Download CSV reports, GST invoice PDFs, business plan PDFs, and full JSON backups directly from Settings.',
              },
            ].map((item) => (
              <div key={item.title} className="surface-card rounded-2xl p-6">
                <h3 className="font-display text-lg font-semibold text-[var(--text-primary)]">{item.title}</h3>
                <p className="mt-2.5 text-sm text-[var(--text-secondary)] leading-relaxed">{item.desc}</p>
              </div>
            ))}
          </div>
        </section>

        {/* FAQ */}
        <section id="faq" className="border-t border-[var(--border-subtle)]">
          <div className="max-w-[820px] mx-auto px-6 py-20">
            <h2 className="font-display text-3xl font-bold tracking-tight text-[var(--text-primary)] text-center">
              Frequently Asked Questions
            </h2>
            <div className="mt-10 divide-y divide-[var(--border-subtle)] border-y border-[var(--border-subtle)]">
              {FAQS.map((item, idx) => {
                const open = openFaq === idx;
                return (
                  <div key={item.q}>
                    <button
                      type="button"
                      onClick={() => setOpenFaq(open ? null : idx)}
                      className="w-full py-5 flex items-center justify-between gap-4 text-left"
                      aria-expanded={open}
                    >
                      <span className="font-display text-base font-medium text-[var(--text-primary)]">{item.q}</span>
                      <ChevronDown
                        className={`w-5 h-5 text-[var(--text-muted)] shrink-0 transition-transform ${open ? 'rotate-180' : ''}`}
                      />
                    </button>
                    {open && (
                      <p className="pb-5 text-sm leading-relaxed text-[var(--text-secondary)]">{item.a}</p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Contact */}
        <section id="contact" className="border-t border-[var(--border-subtle)] bg-[var(--bg-sidebar)]/50">
          <div className="max-w-[1200px] mx-auto px-6 py-20 grid lg:grid-cols-12 gap-12">
            <div className="lg:col-span-5">
              <h2 className="font-display text-3xl font-bold tracking-tight text-[var(--text-primary)]">
                {t.landing.contact}
              </h2>
              <p className="mt-3 text-base text-[var(--text-secondary)] leading-relaxed">
                Have questions about deploying One Vision for your shop, agency, or startup? Send us a note.
              </p>
              <p className="mt-6 text-xs text-[var(--text-muted)]">
                Note: This demo environment does not connect an external mail server; inquiries are acknowledged locally.
              </p>
            </div>
            <div className="lg:col-span-7">
              {contactSubmitted ? (
                <div className="surface-card rounded-2xl p-8">
                  <h3 className="font-display text-lg font-semibold text-[var(--semantic-success)]">
                    Message validated and recorded locally
                  </h3>
                  <p className="mt-2 text-sm text-[var(--text-secondary)]">
                    Thank you, {contactForm.name}. Ready to explore the platform? Create your workspace below.
                  </p>
                  <Link
                    to="/register"
                    className="inline-flex items-center gap-2 mt-5 px-5 py-2.5 rounded-lg bg-[var(--accent-primary)] text-white text-sm font-medium"
                  >
                    {t.landing.getStarted}
                    <ArrowRight className="w-4 h-4" />
                  </Link>
                </div>
              ) : (
                <form onSubmit={handleContactSubmit} className="surface-card rounded-2xl p-6 sm:p-8 space-y-4">
                  <div className="grid sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">Name</label>
                      <input
                        type="text"
                        required
                        value={contactForm.name}
                        onChange={(e) => setContactForm((p) => ({ ...p, name: e.target.value }))}
                        className="input-field w-full rounded-lg px-3.5 py-2.5 text-sm"
                        placeholder="Your name"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">Email</label>
                      <input
                        type="email"
                        required
                        value={contactForm.email}
                        onChange={(e) => setContactForm((p) => ({ ...p, email: e.target.value }))}
                        className="input-field w-full rounded-lg px-3.5 py-2.5 text-sm"
                        placeholder="you@business.com"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">Message</label>
                    <textarea
                      required
                      rows={4}
                      value={contactForm.message}
                      onChange={(e) => setContactForm((p) => ({ ...p, message: e.target.value }))}
                      className="input-field w-full rounded-lg px-3.5 py-2.5 text-sm resize-none"
                      placeholder="Tell us about your business needs..."
                    />
                  </div>
                  <button
                    type="submit"
                    className="px-5 py-2.5 rounded-lg bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] text-white text-sm font-medium transition-colors"
                  >
                    Send Inquiry
                  </button>
                </form>
              )}
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-[var(--border-subtle)]">
        <div className="max-w-[1200px] mx-auto px-6 py-10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
          <div>
            <BrandLogo />
            <p className="mt-2 text-xs text-[var(--text-muted)]">{t.tagline}</p>
          </div>
          <div className="flex flex-wrap items-center gap-6 text-xs text-[var(--text-secondary)]">
            <a href="#features" className="hover:text-[var(--text-primary)]">{t.landing.features}</a>
            <a href="#modules" className="hover:text-[var(--text-primary)]">{t.landing.modules}</a>
            <Link to="/login" className="hover:text-[var(--text-primary)]">{t.landing.signIn}</Link>
            <Link to="/register" className="hover:text-[var(--text-primary)]">{t.landing.getStarted}</Link>
            <span>© {new Date().getFullYear()} One Vision. Multiple Innovations.</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
