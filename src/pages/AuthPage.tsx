import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, Eye, EyeOff, Loader2 } from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo';
import { useApp } from '../context/AppContext';
import { apiRequest } from '../lib/api';
import type { BusinessProfile, Language, UserPublic } from '../types';

const BUSINESS_CATEGORIES = [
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

export function AuthPage({ mode }: { mode: 'login' | 'register' }) {
  const { t, language, setLanguage, setSession, toast } = useApp();
  const navigate = useNavigate();

  const [showPass, setShowPass] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [showForgot, setShowForgot] = useState(false);
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotMessage, setForgotMessage] = useState('');

  const [loginForm, setLoginForm] = useState({ email: '', password: '' });
  const [regForm, setRegForm] = useState({
    ownerName: '',
    businessName: '',
    email: '',
    phone: '',
    password: '',
    confirmPassword: '',
    category: BUSINESS_CATEGORIES[0],
    preferredLanguage: language as Language,
  });

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!loginForm.email.includes('@')) {
      setError(t.auth.invalidEmail);
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiRequest<{ token: string; user: UserPublic; business: BusinessProfile }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify(loginForm),
      });
      setSession(res.token, res.user, res.business);
      toast('success', `Welcome back, ${res.user.ownerName}.`);
      navigate(res.business.onboardingCompleted ? '/dashboard' : '/onboarding');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!regForm.email.includes('@')) {
      setError(t.auth.invalidEmail);
      return;
    }
    if (regForm.password.length < 8) {
      setError(t.auth.passwordShort);
      return;
    }
    if (regForm.password !== regForm.confirmPassword) {
      setError(t.auth.passwordMismatch);
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiRequest<{ token: string; user: UserPublic; business: BusinessProfile }>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          ownerName: regForm.ownerName,
          businessName: regForm.businessName,
          email: regForm.email,
          phone: regForm.phone,
          password: regForm.password,
          category: regForm.category,
          preferredLanguage: regForm.preferredLanguage,
        }),
      });
      setSession(res.token, res.user, res.business);
      toast('success', 'Your private business workspace is ready.');
      navigate('/onboarding');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgot = async (e: React.FormEvent) => {
    e.preventDefault();
    setForgotMessage('');
    try {
      const res = await apiRequest<{ message: string }>('/api/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email: forgotEmail }),
      });
      setForgotMessage(res.message);
    } catch (err) {
      setForgotMessage(err instanceof Error ? err.message : 'Could not submit reset request.');
    }
  };

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] grid lg:grid-cols-12">
      {/* Left Brand Panel */}
      <div className="hidden lg:flex lg:col-span-5 flex-col justify-between p-12 border-r border-[var(--border-subtle)] bg-[var(--bg-sidebar)]">
        <div>
          <Link to="/" className="inline-flex items-center gap-2 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] mb-10">
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to home</span>
          </Link>
          <BrandLogo />
          <h1 className="mt-10 font-display text-3xl font-bold leading-tight tracking-tight text-[var(--text-primary)]">
            One platform. Infinite business possibilities.
          </h1>
          <p className="mt-4 text-sm leading-relaxed text-[var(--text-secondary)]">
            Register an individual workspace for your business. Invoices, inventory, customers, expenses, and AI conversations stay isolated to your account.
          </p>
        </div>

        <div className="space-y-4 text-xs text-[var(--text-secondary)] border-t border-[var(--border-subtle)] pt-6">
          <div className="flex items-center justify-between">
            <span>Supported Languages</span>
            <span className="text-[var(--text-primary)] font-medium">English · తెలుగు · हिन्दी</span>
          </div>
          <div className="flex items-center justify-between">
            <span>Password Protection</span>
            <span className="text-[var(--text-primary)] font-medium">Scrypt Salted Hash</span>
          </div>
          <div className="flex items-center justify-between">
            <span>Storage Mode</span>
            <span className="text-[var(--text-primary)] font-medium">Private Local Server DB</span>
          </div>
        </div>
      </div>

      {/* Right Form Panel */}
      <div className="lg:col-span-7 flex flex-col justify-center items-center p-6 sm:p-12">
        <div className="w-full max-w-lg">
          <div className="flex items-center justify-between mb-8">
            <div className="lg:hidden">
              <Link to="/">
                <BrandLogo />
              </Link>
            </div>
            <div className="flex items-center gap-1 p-1 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] ml-auto">
              {(['en', 'te', 'hi'] as Language[]).map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => {
                    setLanguage(code);
                    setRegForm((p) => ({ ...p, preferredLanguage: code }));
                  }}
                  className={`px-2.5 py-1 rounded text-xs font-medium transition-colors whitespace-nowrap ${
                    language === code
                      ? 'bg-[var(--accent-primary)] text-white'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {code === 'en' ? 'EN' : code === 'te' ? 'తెలుగు' : 'हिन्दी'}
                </button>
              ))}
            </div>
          </div>

          <h2 className="font-display text-2xl font-bold text-[var(--text-primary)]">
            {mode === 'login' ? t.auth.loginTitle : t.auth.registerTitle}
          </h2>
          <p className="mt-1.5 text-sm text-[var(--text-secondary)]">
            {mode === 'login' ? t.auth.loginSubtitle : t.auth.registerSubtitle}
          </p>

          {error && (
            <div className="mt-5 rounded-lg border border-[#F06474]/40 bg-[#F06474]/10 px-4 py-3 text-sm text-[#F06474]">
              {error}
            </div>
          )}

          {mode === 'login' ? (
            <form onSubmit={handleLogin} className="mt-6 space-y-4">
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">{t.auth.email}</label>
                <input
                  type="email"
                  required
                  value={loginForm.email}
                  onChange={(e) => setLoginForm((p) => ({ ...p, email: e.target.value }))}
                  className="input-field w-full rounded-lg px-3.5 py-2.5 text-sm"
                  placeholder="owner@yourbusiness.com"
                />
              </div>
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-medium text-[var(--text-secondary)]">{t.auth.password}</label>
                  <button
                    type="button"
                    onClick={() => setShowForgot((v) => !v)}
                    className="text-xs text-[var(--accent-primary)] hover:underline"
                  >
                    {t.auth.forgotPassword}
                  </button>
                </div>
                <div className="relative">
                  <input
                    type={showPass ? 'text' : 'password'}
                    required
                    value={loginForm.password}
                    onChange={(e) => setLoginForm((p) => ({ ...p, password: e.target.value }))}
                    className="input-field w-full rounded-lg px-3.5 py-2.5 pr-10 text-sm"
                    placeholder="Enter password"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                    aria-label="Toggle password visibility"
                  >
                    {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full mt-2 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] disabled:opacity-60 text-white text-sm font-semibold transition-colors"
              >
                {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                {t.auth.signInBtn}
              </button>

              <p className="pt-2 text-center text-sm text-[var(--text-secondary)]">
                {t.auth.noAccount}{' '}
                <Link to="/register" className="text-[var(--accent-primary)] font-medium hover:underline">
                  {t.landing.getStarted}
                </Link>
              </p>
            </form>
          ) : (
            <form onSubmit={handleRegister} className="mt-6 space-y-4">
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">{t.auth.ownerName}</label>
                  <input
                    type="text"
                    required
                    value={regForm.ownerName}
                    onChange={(e) => setRegForm((p) => ({ ...p, ownerName: e.target.value }))}
                    className="input-field w-full rounded-lg px-3.5 py-2.5 text-sm"
                    placeholder="Full name"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">{t.auth.businessName}</label>
                  <input
                    type="text"
                    required
                    value={regForm.businessName}
                    onChange={(e) => setRegForm((p) => ({ ...p, businessName: e.target.value }))}
                    className="input-field w-full rounded-lg px-3.5 py-2.5 text-sm"
                    placeholder="Shop or company name"
                  />
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">{t.auth.email}</label>
                  <input
                    type="email"
                    required
                    value={regForm.email}
                    onChange={(e) => setRegForm((p) => ({ ...p, email: e.target.value }))}
                    className="input-field w-full rounded-lg px-3.5 py-2.5 text-sm"
                    placeholder="you@business.com"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">{t.auth.phone}</label>
                  <input
                    type="tel"
                    value={regForm.phone}
                    onChange={(e) => setRegForm((p) => ({ ...p, phone: e.target.value }))}
                    className="input-field w-full rounded-lg px-3.5 py-2.5 text-sm"
                    placeholder="+91 98765 43210"
                  />
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">{t.auth.category}</label>
                  <select
                    value={regForm.category}
                    onChange={(e) => setRegForm((p) => ({ ...p, category: e.target.value }))}
                    className="input-field w-full rounded-lg px-3.5 py-2.5 text-sm"
                  >
                    {BUSINESS_CATEGORIES.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">{t.language}</label>
                  <select
                    value={regForm.preferredLanguage}
                    onChange={(e) => {
                      const val = e.target.value as Language;
                      setRegForm((p) => ({ ...p, preferredLanguage: val }));
                      setLanguage(val);
                    }}
                    className="input-field w-full rounded-lg px-3.5 py-2.5 text-sm"
                  >
                    <option value="en">English</option>
                    <option value="te">తెలుగు (Telugu)</option>
                    <option value="hi">हिन्दी (Hindi)</option>
                  </select>
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">{t.auth.password}</label>
                  <input
                    type={showPass ? 'text' : 'password'}
                    required
                    minLength={8}
                    value={regForm.password}
                    onChange={(e) => setRegForm((p) => ({ ...p, password: e.target.value }))}
                    className="input-field w-full rounded-lg px-3.5 py-2.5 text-sm"
                    placeholder="Min. 8 characters"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">{t.auth.confirmPassword}</label>
                  <input
                    type={showPass ? 'text' : 'password'}
                    required
                    minLength={8}
                    value={regForm.confirmPassword}
                    onChange={(e) => setRegForm((p) => ({ ...p, confirmPassword: e.target.value }))}
                    className="input-field w-full rounded-lg px-3.5 py-2.5 text-sm"
                    placeholder="Repeat password"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full mt-2 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] disabled:opacity-60 text-white text-sm font-semibold transition-colors"
              >
                {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                {t.auth.createAccountBtn}
              </button>

              <p className="pt-2 text-center text-sm text-[var(--text-secondary)]">
                {t.auth.haveAccount}{' '}
                <Link to="/login" className="text-[var(--accent-primary)] font-medium hover:underline">
                  {t.landing.signIn}
                </Link>
              </p>
            </form>
          )}

          {showForgot && mode === 'login' && (
            <form onSubmit={handleForgot} className="mt-6 surface-card rounded-xl p-4 space-y-3">
              <div className="text-xs font-semibold text-[var(--text-primary)]">{t.auth.forgotPassword}</div>
              <div className="flex gap-2">
                <input
                  type="email"
                  required
                  value={forgotEmail}
                  onChange={(e) => setForgotEmail(e.target.value)}
                  className="input-field flex-1 rounded-lg px-3 py-2 text-sm"
                  placeholder="Enter your account email"
                />
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-strong)] text-xs font-medium text-[var(--text-primary)]"
                >
                  Check
                </button>
              </div>
              {forgotMessage && (
                <p className="text-xs text-[var(--text-secondary)] leading-relaxed">{forgotMessage}</p>
              )}
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
