import React, { useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  Bell,
  Bot,
  Building2,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  Crown,
  FileSpreadsheet,
  LayoutDashboard,
  LifeBuoy,
  LogOut,
  Mail,
  Megaphone,
  Menu,
  MessageSquareText,
  Moon,
  Package,
  ReceiptText,
  Search,
  Settings,
  ShieldAlert,
  Sparkles,
  Sun,
  Users,
  Wallet,
  Workflow,
  X,
} from 'lucide-react';
import { BrandLogo } from './BrandLogo';
import { OfflineIndicator, PWAInstallButton } from './PwaControls';
import { useApp } from '../context/AppContext';
import { apiRequest } from '../lib/api';
import type { Language } from '../types';
import { formatDate } from '../lib/format';

const SIDEBAR_GROUPS: Record<
  Language,
  { core: string; ai: string; growth: string; system: string }
> = {
  en: {
    core: 'Core Business',
    ai: 'Analytics & AI',
    growth: 'Growth & Support',
    system: 'System',
  },
  te: {
    core: 'ముఖ్య వ్యాపారం',
    ai: 'విశ్లేషణ & AI',
    growth: 'గ్రోత్ & సపోర్ట్',
    system: 'సిస్టమ్',
  },
  hi: {
    core: 'मुख्य व्यापार',
    ai: 'एनालिटिक्स और AI',
    growth: 'ग्रोथ और सपोर्ट',
    system: 'सिस्टम',
  },
};

export function DashboardLayout() {
  const {
    user,
    business,
    t,
    language,
    setLanguage,
    theme,
    setTheme,
    globalSearch,
    setGlobalSearch,
    notifications,
    unreadCount,
    markAllNotificationsRead,
    logout,
  } = useApp();
  const navigate = useNavigate();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);

  React.useEffect(() => {
    apiRequest<{ isSuperAdmin: boolean }>('/api/auth/capabilities')
      .then((cap) => setIsSuperAdmin(Boolean(cap?.isSuperAdmin)))
      .catch(() => setIsSuperAdmin(false));
  }, [user?.id]);

  const groupLabels = SIDEBAR_GROUPS[language];

  const navGroups = [
    {
      id: 'core',
      label: groupLabels.core,
      items: [
        { to: '/dashboard', label: t.nav.overview, icon: LayoutDashboard },
        { to: '/billing', label: t.nav.billing, icon: ReceiptText },
        { to: '/payments', label: t.nav.payments, icon: CreditCard },
        { to: '/inventory', label: t.nav.inventory, icon: Package },
        { to: '/expenses', label: t.nav.expenses, icon: Wallet },
        { to: '/crm', label: t.nav.crm, icon: Users },
        { to: '/operations', label: t.nav.operations, icon: Building2 },
      ],
    },
    {
      id: 'ai',
      label: groupLabels.ai,
      items: [
        { to: '/analytics', label: t.nav.analytics, icon: BarChart3 },
        { to: '/ai-insights', label: t.nav.aiInsights, icon: Sparkles },
        { to: '/feedback', label: t.nav.feedback, icon: MessageSquareText },
        { to: '/business-plan', label: t.nav.businessPlan, icon: FileSpreadsheet },
        { to: '/marketing', label: t.nav.marketing, icon: Megaphone },
        { to: '/assistant', label: t.nav.assistant, icon: Bot },
      ],
    },
    {
      id: 'growth',
      label: groupLabels.growth,
      items: [
        { to: '/reminders', label: t.nav.reminders, icon: Bell },
        { to: '/communications', label: t.nav.communications, icon: Mail },
        { to: '/integrations', label: t.nav.integrations, icon: Workflow },
        { to: '/subscription', label: t.nav.subscription, icon: Crown },
        { to: '/support', label: t.nav.support, icon: LifeBuoy },
      ],
    },
    {
      id: 'system',
      label: groupLabels.system,
      items: [
        ...(isSuperAdmin ? [{ to: '/admin', label: t.nav.admin, icon: ShieldAlert }] : []),
        { to: '/settings', label: t.nav.settings, icon: Settings },
      ],
    },
  ];

  const handleSignOut = () => {
    logout();
    navigate('/');
  };

  const renderSidebarLinks = (isMobile = false) => (
    <nav className="ov-slim-scroll flex-1 overflow-y-auto px-3 py-3 space-y-4" aria-label="Workspace navigation">
      {navGroups.map((group, groupIdx) => (
        <div key={group.id}>
          {(!collapsed || isMobile) ? (
            <div className="px-3 mb-1.5 text-[10px] font-semibold uppercase tracking-[0.09em] text-[var(--text-muted)]">
              {group.label}
            </div>
          ) : groupIdx > 0 ? (
            <div className="mx-2 my-2 border-t border-[var(--border-subtle)]" />
          ) : null}
          <div className="space-y-0.5">
            {group.items.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  onClick={() => isMobile && setMobileOpen(false)}
                  className={({ isActive }) =>
                    `flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                      isActive
                        ? 'bg-[var(--accent-primary)]/14 text-[var(--accent-primary)]'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]'
                    } ${collapsed && !isMobile ? 'justify-center px-2' : ''}`
                  }
                  title={collapsed && !isMobile ? item.label : undefined}
                >
                  <Icon className="w-[17px] h-[17px] shrink-0" />
                  {(!collapsed || isMobile) && <span className="truncate whitespace-nowrap">{item.label}</span>}
                </NavLink>
              );
            })}
          </div>
        </div>
      ))}
    </nav>
  );

  return (
    <div className="min-h-screen flex bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Desktop Sidebar */}
      <aside
        className={`hidden lg:flex flex-col border-r border-[var(--border-subtle)] bg-[var(--bg-sidebar)] shrink-0 sticky top-0 h-screen transition-all duration-200 ${
          collapsed ? 'w-[74px]' : 'w-[258px]'
        }`}
      >
        <div className={`h-16 flex items-center border-b border-[var(--border-subtle)] px-4 ${collapsed ? 'justify-center' : 'justify-between'}`}>
          <BrandLogo compact={collapsed} />
          {!collapsed && (
            <button
              type="button"
              onClick={() => setCollapsed(true)}
              className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
              aria-label="Collapse sidebar"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
          )}
        </div>
        {collapsed && (
          <button
            type="button"
            onClick={() => setCollapsed(false)}
            className="mx-auto mt-3 p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
            aria-label="Expand sidebar"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        )}
        {renderSidebarLinks(false)}
        <div className="p-3 border-t border-[var(--border-subtle)]">
          <button
            type="button"
            onClick={handleSignOut}
            title={collapsed ? t.signOut : undefined}
            className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium text-[var(--text-secondary)] hover:text-[#F06474] hover:bg-[#F06474]/10 transition-colors ${
              collapsed ? 'justify-center px-2' : ''
            }`}
          >
            <LogOut className="w-[17px] h-[17px] shrink-0" />
            {!collapsed && <span className="truncate">{t.signOut}</span>}
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setMobileOpen(false)} />
          <aside className="relative w-72 max-w-[82vw] h-full bg-[var(--bg-sidebar)] border-r border-[var(--border-subtle)] flex flex-col z-10">
            <div className="h-16 px-4 flex items-center justify-between border-b border-[var(--border-subtle)]">
              <BrandLogo />
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                aria-label="Close navigation"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {renderSidebarLinks(true)}
            <div className="p-3 border-t border-[var(--border-subtle)]">
              <button
                type="button"
                onClick={handleSignOut}
                className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium text-[var(--text-secondary)] hover:text-[#F06474] hover:bg-[#F06474]/10"
              >
                <LogOut className="w-4 h-4" />
                <span>{t.signOut}</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        <OfflineIndicator />
        {/* Dashboard Header */}
        <header className="sticky top-0 z-30 h-16 border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)]/90 backdrop-blur-md px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0 flex-1 max-w-xl">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="relative flex-1 min-w-0">
              <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={globalSearch}
                onChange={(e) => setGlobalSearch(e.target.value)}
                placeholder={t.search}
                className="input-field w-full rounded-lg pl-9 pr-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <PWAInstallButton />
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value as Language)}
              aria-label={t.language}
              className="input-field rounded-lg px-2.5 py-1.5 text-xs font-medium whitespace-nowrap"
            >
              <option value="en">EN</option>
              <option value="te">తెలుగు</option>
              <option value="hi">हिन्दी</option>
            </select>

            <button
              type="button"
              onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
              className="p-2 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition-colors"
              aria-label={theme === 'dark' ? t.themeLight : t.themeDark}
              title={theme === 'dark' ? t.themeLight : t.themeDark}
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setNotifOpen((v) => !v);
                  setProfileOpen(false);
                }}
                className="relative p-2 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition-colors"
                aria-label={t.dashboard.notifications}
              >
                <Bell className="w-4 h-4" />
                {unreadCount > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-[#F06474] text-white text-[10px] font-semibold flex items-center justify-center tabular-nums">
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                )}
              </button>
              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 max-w-[90vw] surface-card rounded-xl shadow-2xl overflow-hidden z-40">
                  <div className="px-4 py-3 border-b border-[var(--border-subtle)] flex items-center justify-between">
                    <span className="text-xs font-semibold">{t.dashboard.notifications}</span>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={markAllNotificationsRead}
                        className="text-xs text-[var(--accent-primary)] hover:underline"
                      >
                        {t.dashboard.markAllRead}
                      </button>
                    )}
                  </div>
                  <div className="max-h-72 overflow-y-auto divide-y divide-[var(--border-subtle)]">
                    {notifications.length === 0 ? (
                      <p className="p-5 text-center text-xs text-[var(--text-muted)]">{t.dashboard.noNotifications}</p>
                    ) : (
                      notifications.slice(0, 12).map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          onClick={() => {
                            setNotifOpen(false);
                            navigate(n.linkTo || '/dashboard');
                          }}
                          className={`w-full text-left px-4 py-3 hover:bg-[var(--bg-elevated)] transition-colors ${!n.read ? 'bg-[var(--accent-primary)]/6' : ''}`}
                        >
                          <div className="text-xs font-semibold text-[var(--text-primary)]">{n.title}</div>
                          <div className="mt-0.5 text-xs text-[var(--text-secondary)] line-clamp-2">{n.message}</div>
                          <div className="mt-1 text-[11px] text-[var(--text-muted)]">{formatDate(n.createdAt)}</div>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setProfileOpen((v) => !v);
                  setNotifOpen(false);
                }}
                className="flex items-center gap-2.5 pl-2 pr-2.5 py-1.5 rounded-lg hover:bg-[var(--bg-elevated)] transition-colors"
              >
                {business?.logoDataUrl ? (
                  <img
                    src={business.logoDataUrl}
                    alt={business.businessName}
                    className="w-7 h-7 rounded-lg object-cover border border-[var(--border-subtle)]"
                  />
                ) : (
                  <div className="w-7 h-7 rounded-lg bg-[var(--accent-primary)]/20 text-[var(--accent-primary)] text-xs font-bold flex items-center justify-center">
                    {(user?.ownerName || 'O').slice(0, 1).toUpperCase()}
                  </div>
                )}
                <div className="hidden md:block text-left leading-tight max-w-[140px]">
                  <div className="text-xs font-semibold text-[var(--text-primary)] truncate">{business?.businessName}</div>
                  <div className="text-[11px] text-[var(--text-muted)] truncate">{user?.ownerName}</div>
                </div>
              </button>
              {profileOpen && (
                <div className="absolute right-0 mt-2 w-56 surface-card rounded-xl shadow-2xl overflow-hidden z-40">
                  <div className="px-4 py-3 border-b border-[var(--border-subtle)]">
                    <div className="text-xs font-semibold truncate">{user?.ownerName}</div>
                    <div className="text-[11px] text-[var(--text-muted)] truncate">{user?.email}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setProfileOpen(false);
                      navigate('/settings');
                    }}
                    className="w-full text-left px-4 py-2.5 text-sm text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
                  >
                    {t.nav.settings}
                  </button>
                  <button
                    type="button"
                    onClick={handleSignOut}
                    className="w-full text-left px-4 py-2.5 text-sm text-[#F06474] hover:bg-[#F06474]/10 border-t border-[var(--border-subtle)]"
                  >
                    {t.signOut}
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Demo notice strip when explicitly loaded */}
        {business?.demoModeActive && (
          <div className="bg-[#F5B942]/12 border-b border-[#F5B942]/30 px-6 py-2 text-xs text-[#F5B942] flex items-center justify-between gap-4">
            <span>{t.demoBadge} — Sample records are active in this workspace for testing.</span>
            <NavLink to="/settings" className="underline whitespace-nowrap">Manage Data</NavLink>
          </div>
        )}

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
