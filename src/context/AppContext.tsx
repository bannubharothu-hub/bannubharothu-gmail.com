import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiRequest, getAuthToken, setAuthToken, setUnauthorizedHandler } from '../lib/api';
import { getTranslation, type TranslationDict } from '../lib/i18n';
import type { BusinessProfile, Language, NotificationItem, ThemeMode, UserPublic } from '../types';

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info';
  message: string;
}

interface ConfirmOptions {
  title: string;
  description: string;
  confirmLabel?: string;
  destructive?: boolean;
}

interface AppContextValue {
  user: UserPublic | null;
  business: BusinessProfile | null;
  aiConfigured: boolean;
  authChecked: boolean;
  language: Language;
  theme: ThemeMode;
  t: TranslationDict;
  globalSearch: string;
  setGlobalSearch: (v: string) => void;
  notifications: NotificationItem[];
  unreadCount: number;
  refreshNotifications: () => Promise<void>;
  markAllNotificationsRead: () => Promise<void>;
  setSession: (token: string, user: UserPublic, business: BusinessProfile) => void;
  updateSessionToken: (token: string) => void;
  refreshMe: () => Promise<void>;
  logout: () => void;
  setLanguage: (lang: Language) => Promise<void>;
  setTheme: (mode: ThemeMode) => Promise<void>;
  updateBusinessLocal: (b: BusinessProfile) => void;
  updateUserLocal: (u: UserPublic) => void;
  toast: (type: ToastMessage['type'], message: string) => void;
  confirmAction: (opts: ConfirmOptions) => Promise<boolean>;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserPublic | null>(null);
  const [business, setBusiness] = useState<BusinessProfile | null>(null);
  const [aiConfigured, setAiConfigured] = useState(true);
  const [authChecked, setAuthChecked] = useState(false);
  const [language, setLanguageState] = useState<Language>(() => {
    const saved = typeof window !== 'undefined' ? window.localStorage.getItem('ov_lang') : null;
    return saved === 'te' || saved === 'hi' ? saved : 'en';
  });
  const [theme, setThemeState] = useState<ThemeMode>(() => {
    const saved = typeof window !== 'undefined' ? window.localStorage.getItem('ov_theme') : null;
    return saved === 'light' ? 'light' : 'dark';
  });
  const [globalSearch, setGlobalSearch] = useState('');
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [confirmState, setConfirmState] = useState<{
    opts: ConfirmOptions;
    resolve: (v: boolean) => void;
  } | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') root.classList.add('dark');
    else root.classList.remove('dark');
    window.localStorage.setItem('ov_theme', theme);
  }, [theme]);

  useEffect(() => {
    window.localStorage.setItem('ov_lang', language);
    document.documentElement.lang = language;
  }, [language]);

  useEffect(() => {
    apiRequest<{ aiConfigured: boolean }>('/api/health')
      .then((res) => setAiConfigured(res.aiConfigured))
      .catch(() => {})
      .finally(() => setAuthChecked(true));
  }, []);

  const toast = useCallback((type: ToastMessage['type'], message: string) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev, { id, type, message }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 4500);
  }, []);

  const confirmAction = useCallback((opts: ConfirmOptions) => {
    return new Promise<boolean>((resolve) => {
      setConfirmState({ opts, resolve });
    });
  }, []);

  const refreshNotifications = useCallback(async () => {
    if (!user) return;
    try {
      const list = await apiRequest<NotificationItem[]>('/api/notifications');
      setNotifications(list);
    } catch {
      // Quietly skip background bell errors
    }
  }, [user]);

  useEffect(() => {
    if (user) {
      refreshNotifications();
    } else {
      setNotifications([]);
    }
  }, [user, refreshNotifications]);

  const markAllNotificationsRead = useCallback(async () => {
    if (!user) return;
    try {
      await apiRequest('/api/notifications/read-all', { method: 'POST' });
      setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    } catch {
      toast('error', 'Failed to update notifications.');
    }
  }, [user, toast]);

  const setSession = useCallback((token: string, nextUser: UserPublic, nextBusiness: BusinessProfile) => {
    setAuthToken(token);
    setUser(nextUser);
    setBusiness(nextBusiness);
    setLanguageState(nextUser.preferredLanguage || 'en');
    setThemeState(nextUser.theme || 'dark');
  }, []);

  const refreshMe = useCallback(async () => {
    try {
      const data = await apiRequest<{ user: UserPublic; business: BusinessProfile; aiConfigured: boolean }>('/api/auth/me');
      setUser(data.user);
      setBusiness(data.business);
      setAiConfigured(data.aiConfigured);
      setLanguageState(data.user.preferredLanguage || 'en');
      setThemeState(data.user.theme || 'dark');
    } catch {
      // Keep current state unless token invalid
    }
  }, []);

  const logout = useCallback(() => {
    const token = getAuthToken();
    if (token) {
      fetch('/api/auth/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      }).catch(() => {});
    }
    setAuthToken(null);
    setUser(null);
    setBusiness(null);
    setNotifications([]);
    setGlobalSearch('');
  }, []);

  useEffect(() => {
    const dict = getTranslation(language);
    setUnauthorizedHandler(() => {
      setUser(null);
      setBusiness(null);
      setNotifications([]);
      setGlobalSearch('');
      toast('error', dict.system.sessionExpired);
    });
    return () => setUnauthorizedHandler(null);
  }, [language, toast]);

  useEffect(() => {
    if (!confirmState) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        confirmState.resolve(false);
        setConfirmState(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [confirmState]);

  const setLanguage = useCallback(
    async (lang: Language) => {
      setLanguageState(lang);
      if (user) {
        try {
          const updated = await apiRequest<UserPublic>('/api/auth/profile', {
            method: 'PUT',
            body: JSON.stringify({ preferredLanguage: lang }),
          });
          setUser(updated);
        } catch {
          toast('error', 'Could not save language preference to profile.');
        }
      }
    },
    [user, toast]
  );

  const setTheme = useCallback(
    async (mode: ThemeMode) => {
      setThemeState(mode);
      if (user) {
        try {
          const updated = await apiRequest<UserPublic>('/api/auth/profile', {
            method: 'PUT',
            body: JSON.stringify({ theme: mode }),
          });
          setUser(updated);
        } catch {
          // Local preference remains applied
        }
      }
    },
    [user]
  );

  const unreadCount = notifications.filter((n) => !n.read).length;

  return (
    <AppContext.Provider
      value={{
        user,
        business,
        aiConfigured,
        authChecked,
        language,
        theme,
        t: getTranslation(language),
        globalSearch,
        setGlobalSearch,
        notifications,
        unreadCount,
        refreshNotifications,
        markAllNotificationsRead,
        setSession,
        updateSessionToken: setAuthToken,
        refreshMe,
        logout,
        setLanguage,
        setTheme,
        updateBusinessLocal: setBusiness,
        updateUserLocal: setUser,
        toast,
        confirmAction,
      }}
    >
      {children}

      {/* Toast stack */}
      <div className="fixed bottom-5 right-5 z-[100] flex flex-col gap-2 max-w-sm w-full pointer-events-none px-4 sm:px-0">
        {toasts.map((item) => (
          <div
            key={item.id}
            role="status"
            className={`pointer-events-auto rounded-xl px-4 py-3 text-sm font-medium shadow-xl border transition-all ${
              item.type === 'success'
                ? 'bg-[#191D2B] text-[#22C9A2] border-[#22C9A2]/30'
                : item.type === 'error'
                  ? 'bg-[#191D2B] text-[#F06474] border-[#F06474]/30'
                  : 'bg-[#191D2B] text-[#F5F6FA] border-white/15'
            }`}
          >
            {item.message}
          </div>
        ))}
      </div>

      {/* Confirmation dialog */}
      {confirmState && (
        <div
          className="fixed inset-0 z-[110] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="surface-card rounded-2xl max-w-md w-full p-6 shadow-2xl">
            <h3 className="font-display text-lg font-semibold text-[var(--text-primary)]">
              {confirmState.opts.title}
            </h3>
            <p className="mt-2 text-sm text-[var(--text-secondary)] leading-relaxed">
              {confirmState.opts.description}
            </p>
            <div className="mt-6 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => {
                  confirmState.resolve(false);
                  setConfirmState(null);
                }}
                className="px-4 py-2 text-sm font-medium rounded-lg border border-[var(--border-strong)] text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition-colors whitespace-nowrap"
              >
                {getTranslation(language).cancel}
              </button>
              <button
                type="button"
                onClick={() => {
                  confirmState.resolve(true);
                  setConfirmState(null);
                }}
                className={`px-4 py-2 text-sm font-medium rounded-lg text-white transition-colors whitespace-nowrap ${
                  confirmState.opts.destructive
                    ? 'bg-[#D64556] hover:bg-[#c23a4b]'
                    : 'bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)]'
                }`}
              >
                {confirmState.opts.confirmLabel || getTranslation(language).confirm}
              </button>
            </div>
          </div>
        </div>
      )}
    </AppContext.Provider>
  );
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
