import type { StoreSchema } from './store';
import { generateId, nowIso } from './store';
import type { Language } from '../src/types';
import type {
  AutomationRule,
  BranchRecord,
  BusinessSubscription,
  CommPreferences,
  IntegrationConfig,
  PlanCode,
  PrivacySettings,
  StaffRole,
  SubscriptionPlanDef,
} from '../src/platformTypes';

export const DEFAULT_PLANS: SubscriptionPlanDef[] = [
  {
    code: 'free',
    name: 'Free',
    monthlyPriceInr: 0,
    annualPriceInr: 0,
    description: 'Get started with core billing, inventory, and customer tracking.',
    features: [
      'Up to 50 invoices',
      'Up to 100 customers & 100 products',
      '20 AI requests per month',
      '1 branch & 2 team seats',
      'English, Telugu & Hindi',
    ],
    limits: {
      maxInvoices: 50,
      maxCustomers: 100,
      maxProducts: 100,
      maxEmployees: 2,
      maxAiCallsPerMonth: 20,
      maxStorageMb: 50,
      maxBranches: 1,
    },
    isActive: true,
  },
  {
    code: 'starter',
    name: 'Starter',
    monthlyPriceInr: 499,
    annualPriceInr: 4990,
    description: 'Built for solo shop owners and growing local retailers.',
    features: [
      'Up to 500 invoices',
      'Up to 1,000 customers & 1,000 products',
      '150 AI requests per month',
      '2 branches & 5 team seats',
      'Payment gateway config & draft reminders',
    ],
    limits: {
      maxInvoices: 500,
      maxCustomers: 1000,
      maxProducts: 1000,
      maxEmployees: 5,
      maxAiCallsPerMonth: 150,
      maxStorageMb: 250,
      maxBranches: 2,
    },
    isActive: true,
  },
  {
    code: 'professional',
    name: 'Professional',
    monthlyPriceInr: 1299,
    annualPriceInr: 12990,
    description: 'Full operations, AI forecasting, and automation for scaling businesses.',
    features: [
      'Up to 2,500 invoices',
      'Up to 5,000 customers & 5,000 products',
      '600 AI requests per month',
      '5 branches & 15 team seats',
      'Purchase orders, recurring invoices & GST reports',
    ],
    limits: {
      maxInvoices: 2500,
      maxCustomers: 5000,
      maxProducts: 5000,
      maxEmployees: 15,
      maxAiCallsPerMonth: 600,
      maxStorageMb: 1024,
      maxBranches: 5,
    },
    isActive: true,
  },
  {
    code: 'business',
    name: 'Business',
    monthlyPriceInr: 2999,
    annualPriceInr: 29990,
    description: 'Multi-branch governance, role permissions, and higher capacity.',
    features: [
      'Up to 10,000 invoices',
      'Up to 25,000 customers & 25,000 products',
      '2,500 AI requests per month',
      '20 branches & 50 team seats',
      'Priority support & advanced BI insights',
    ],
    limits: {
      maxInvoices: 10000,
      maxCustomers: 25000,
      maxProducts: 25000,
      maxEmployees: 50,
      maxAiCallsPerMonth: 2500,
      maxStorageMb: 5120,
      maxBranches: 20,
    },
    isActive: true,
  },
  {
    code: 'enterprise',
    name: 'Enterprise',
    monthlyPriceInr: 6999,
    annualPriceInr: 69990,
    description: 'High-volume multi-site deployments with custom integrations.',
    features: [
      '100,000 invoices',
      '100,000 customers & 100,000 products',
      '10,000 AI requests per month',
      '100 branches & 250 team seats',
      'Dedicated onboarding & security controls',
    ],
    limits: {
      maxInvoices: 100000,
      maxCustomers: 100000,
      maxProducts: 100000,
      maxEmployees: 250,
      maxAiCallsPerMonth: 10000,
      maxStorageMb: 20480,
      maxBranches: 100,
    },
    isActive: true,
  },
];

export interface CommTemplateDef {
  key: string;
  label: string;
  subjects: Record<Language, string>;
  bodies: Record<Language, string>;
}

export const COMM_TEMPLATES: CommTemplateDef[] = [
  {
    key: 'welcome',
    label: 'Welcome Message',
    subjects: {
      en: 'Welcome to {{businessName}}',
      te: '{{businessName}} కు స్వాగతం',
      hi: '{{businessName}} में आपका स्वागत है',
    },
    bodies: {
      en: 'Hello {{customerName}}, welcome to {{businessName}}. We are glad to serve you.',
      te: 'నమస్కారం {{customerName}}, {{businessName}} కు స్వాగతం. మీకు సేవ చేయడానికి సంతోషిస్తున్నాము.',
      hi: 'नमस्ते {{customerName}}, {{businessName}} में आपका स्वागत है। आपकी सेवा करके हमें खुशी हुई।',
    },
  },
  {
    key: 'email_verification',
    label: 'Email Verification',
    subjects: {
      en: 'Verify your email for {{businessName}}',
      te: '{{businessName}} కోసం మీ ఇమెయిల్ ధృవీకరించండి',
      hi: '{{businessName}} के लिए अपना ईमेल सत्यापित करें',
    },
    bodies: {
      en: 'Hello {{customerName}}, please use verification code {{code}} to confirm your email.',
      te: 'నమస్కారం {{customerName}}, మీ ఇమెయిల్ ధృవీకరించడానికి {{code}} కోడ్ ఉపయోగించండి.',
      hi: 'नमस्ते {{customerName}}, कृपया अपना ईमेल सत्यापित करने के लिए कोड {{code}} का उपयोग करें।',
    },
  },
  {
    key: 'password_reset',
    label: 'Password Reset',
    subjects: {
      en: 'Password reset request',
      te: 'పాస్‌వర్డ్ రీసెట్ అభ్యర్థన',
      hi: 'पासवर्ड रीसेट अनुरोध',
    },
    bodies: {
      en: 'Hello {{customerName}}, use reset code {{code}} to update your password. Ignore if you did not request this.',
      te: 'నమస్కారం {{customerName}}, పాస్‌వర్డ్ మార్చడానికి {{code}} ఉపయోగించండి. మీరు అభ్యర్థించకపోతే విస్మరించండి.',
      hi: 'नमस्ते {{customerName}}, पासवर्ड बदलने के लिए {{code}} का उपयोग करें। यदि आपने अनुरोध नहीं किया है तो अनदेखा करें।',
    },
  },
  {
    key: 'invoice_delivery',
    label: 'Invoice Delivery',
    subjects: {
      en: 'Invoice {{invoiceNumber}} from {{businessName}}',
      te: '{{businessName}} నుండి ఇన్‌వాయిస్ {{invoiceNumber}}',
      hi: '{{businessName}} की ओर से चालान {{invoiceNumber}}',
    },
    bodies: {
      en: 'Hello {{customerName}}, invoice {{invoiceNumber}} for {{amount}} is ready. Due date: {{dueDate}}.',
      te: 'నమస్కారం {{customerName}}, {{amount}} మొత్తంతో ఇన్‌వాయిస్ {{invoiceNumber}} సిద్ధంగా ఉంది. గడువు తేదీ: {{dueDate}}.',
      hi: 'नमस्ते {{customerName}}, {{amount}} राशि का चालान {{invoiceNumber}} तैयार है। देय तिथि: {{dueDate}}।',
    },
  },
  {
    key: 'payment_reminder',
    label: 'Payment Reminder',
    subjects: {
      en: 'Payment reminder: {{invoiceNumber}}',
      te: 'చెల్లింపు జ్ఞాపిక: {{invoiceNumber}}',
      hi: 'भुगतान अनुस्मारक: {{invoiceNumber}}',
    },
    bodies: {
      en: 'Hello {{customerName}}, a balance of {{amount}} for invoice {{invoiceNumber}} is due on {{dueDate}}.',
      te: 'నమస్కారం {{customerName}}, ఇన్‌వాయిస్ {{invoiceNumber}} కు సంబంధించిన {{amount}} బకాయి {{dueDate}} నాటికి చెల్లించాల్సి ఉంది.',
      hi: 'नमस्ते {{customerName}}, चालान {{invoiceNumber}} के लिए {{amount}} बकाया {{dueDate}} तक देय है।',
    },
  },
  {
    key: 'payment_confirmation',
    label: 'Payment Confirmation',
    subjects: {
      en: 'Payment received for {{invoiceNumber}}',
      te: '{{invoiceNumber}} చెల్లింపు అందింది',
      hi: '{{invoiceNumber}} का भुगतान प्राप्त हुआ',
    },
    bodies: {
      en: 'Thank you {{customerName}}! We received {{amount}} for invoice {{invoiceNumber}}.',
      te: 'ధన్యవాదాలు {{customerName}}! ఇన్‌వాయిస్ {{invoiceNumber}} కోసం {{amount}} అందింది.',
      hi: 'धन्यवाद {{customerName}}! चालान {{invoiceNumber}} के लिए हमें {{amount}} प्राप्त हुआ।',
    },
  },
  {
    key: 'low_stock_alert',
    label: 'Low Stock Alert',
    subjects: {
      en: 'Low stock alert: {{productName}}',
      te: 'తక్కువ స్టాక్ హెచ్చరిక: {{productName}}',
      hi: 'कम स्टॉक चेतावनी: {{productName}}',
    },
    bodies: {
      en: 'Inventory alert: {{productName}} has only {{quantity}} units left.',
      te: 'స్టాక్ హెచ్చరిక: {{productName}} లో కేవలం {{quantity}} యూనిట్లు మాత్రమే ఉన్నాయి.',
      hi: 'इन्वेंट्री चेतावनी: {{productName}} के केवल {{quantity}} यूनिट शेष हैं।',
    },
  },
  {
    key: 'renewal_reminder',
    label: 'Subscription Renewal',
    subjects: {
      en: 'Subscription renewal reminder for {{businessName}}',
      te: '{{businessName}} సబ్‌స్క్రిప్షన్ పునరుద్ధరణ జ్ఞాపిక',
      hi: '{{businessName}} सदस्यता नवीनीकरण अनुस्मारक',
    },
    bodies: {
      en: 'Hello {{customerName}}, your {{planName}} plan renews on {{dueDate}}.',
      te: 'నమస్కారం {{customerName}}, మీ {{planName}} ప్లాన్ {{dueDate}} న పునరుద్ధరించబడుతుంది.',
      hi: 'नमस्ते {{customerName}}, आपका {{planName}} प्लान {{dueDate}} को नवीनीकृत होगा।',
    },
  },
];

export const STAFF_ROLE_PERMISSIONS: Record<StaffRole, string[]> = {
  owner: ['*'],
  admin: ['billing', 'inventory', 'customers', 'expenses', 'reports', 'team', 'settings', 'integrations'],
  manager: ['billing', 'inventory', 'customers', 'expenses', 'reports', 'branches'],
  accountant: ['billing', 'payments', 'expenses', 'reports', 'gst'],
  sales_staff: ['billing', 'customers', 'reminders'],
  inventory_staff: ['inventory', 'suppliers', 'purchases'],
  viewer: ['read_only'],
};

const DEFAULT_INTEGRATION_DEFS: Array<{ key: IntegrationConfig['key']; label: string }> = [
  { key: 'google_sheets', label: 'Google Sheets' },
  { key: 'accounting_export', label: 'Accounting Export (Tally / CSV)' },
  { key: 'calendar', label: 'Calendar Sync' },
  { key: 'email_provider', label: 'Email Provider (Resend / SendGrid)' },
  { key: 'whatsapp_business', label: 'WhatsApp Business API' },
  { key: 'payment_gateway', label: 'Payment Gateways (Razorpay / Stripe)' },
  { key: 'cloud_backup', label: 'Cloud Backup Destination' },
];

const DEFAULT_AUTOMATION_DEFS: Array<{ type: AutomationRule['type']; name: string; schedule: AutomationRule['schedule'] }> = [
  { type: 'low_stock_alert', name: 'Low Stock Alerts', schedule: 'daily' },
  { type: 'payment_reminder', name: 'Overdue Payment Reminders', schedule: 'daily' },
  { type: 'recurring_invoice', name: 'Recurring Invoice Generation', schedule: 'daily' },
  { type: 'daily_sales_summary', name: 'Daily Sales Summary', schedule: 'daily' },
  { type: 'weekly_report', name: 'Weekly Business Report', schedule: 'weekly' },
  { type: 'monthly_expense_report', name: 'Monthly Expense Summary', schedule: 'monthly' },
  { type: 'customer_follow_up', name: 'Customer Follow-Up Reminders', schedule: 'daily' },
  { type: 'renewal_reminder', name: 'Subscription Renewal Reminder', schedule: 'weekly' },
];

export function getPlanCatalog(store: StoreSchema): SubscriptionPlanDef[] {
  if (!store.planCatalog || store.planCatalog.length === 0) {
    store.planCatalog = DEFAULT_PLANS.map((p) => ({ ...p, limits: { ...p.limits }, features: [...p.features] }));
  }
  return store.planCatalog;
}

export function getCurrentUsageMonth(): string {
  return new Date().toISOString().slice(0, 7);
}

export function ensureBusinessSubscription(store: StoreSchema, businessId: string): BusinessSubscription {
  getPlanCatalog(store);
  let sub = store.subscriptions.find((s) => s.businessId === businessId);
  const month = getCurrentUsageMonth();
  if (!sub) {
    const ts = nowIso();
    sub = {
      id: generateId('sub'),
      businessId,
      planCode: 'free',
      billingCycle: 'monthly',
      status: 'active',
      trialEndsAt: null,
      currentPeriodStart: ts,
      currentPeriodEnd: null,
      graceEndsAt: null,
      cancelAtPeriodEnd: false,
      aiCallsUsedThisMonth: 0,
      usageMonth: month,
      billingHistory: [],
      updatedAt: ts,
    };
    store.subscriptions.push(sub);
  } else if (sub.usageMonth !== month) {
    sub.usageMonth = month;
    sub.aiCallsUsedThisMonth = 0;
    sub.updatedAt = nowIso();
  }
  return sub;
}

export function getPlanDef(store: StoreSchema, code: PlanCode): SubscriptionPlanDef {
  const catalog = getPlanCatalog(store);
  return catalog.find((p) => p.code === code) || catalog[0] || DEFAULT_PLANS[0];
}

export function checkSubscriptionLimit(
  store: StoreSchema,
  businessId: string,
  resource: 'invoices' | 'customers' | 'products' | 'employees' | 'branches' | 'ai'
): { allowed: true; current: number; limit: number; planName: string } | { allowed: false; error: string; current: number; limit: number; planName: string } {
  const sub = ensureBusinessSubscription(store, businessId);
  const plan = getPlanDef(store, sub.planCode);
  let current = 0;
  let limit = 0;
  let label = '';

  switch (resource) {
    case 'invoices':
      current = store.invoices.filter((x) => x.businessId === businessId).length;
      limit = plan.limits.maxInvoices;
      label = 'invoices';
      break;
    case 'customers':
      current = store.customers.filter((x) => x.businessId === businessId).length;
      limit = plan.limits.maxCustomers;
      label = 'customers';
      break;
    case 'products':
      current = store.products.filter((x) => x.businessId === businessId).length;
      limit = plan.limits.maxProducts;
      label = 'products';
      break;
    case 'employees':
      current = store.employees.filter((x) => x.businessId === businessId && x.status !== 'revoked').length;
      limit = plan.limits.maxEmployees;
      label = 'active team members';
      break;
    case 'branches':
      current = store.branches.filter((x) => x.businessId === businessId && x.status === 'active').length;
      limit = plan.limits.maxBranches;
      label = 'active branches';
      break;
    case 'ai':
      current = sub.aiCallsUsedThisMonth;
      limit = plan.limits.maxAiCallsPerMonth;
      label = 'monthly AI requests';
      break;
  }

  if (sub.status === 'suspended') {
    return {
      allowed: false,
      current,
      limit,
      planName: plan.name,
      error: 'This workspace is currently suspended. Contact support to restore access.',
    };
  }

  if (current >= limit) {
    return {
      allowed: false,
      current,
      limit,
      planName: plan.name,
      error: `Your ${plan.name} plan limit of ${limit} ${label} has been reached. Upgrade your subscription to continue.`,
    };
  }
  return { allowed: true, current, limit, planName: plan.name };
}

export function incrementAiUsage(store: StoreSchema, businessId: string): void {
  const sub = ensureBusinessSubscription(store, businessId);
  sub.aiCallsUsedThisMonth += 1;
  sub.updatedAt = nowIso();
}

export function ensureDefaultBranch(store: StoreSchema, businessId: string): BranchRecord {
  const existing = store.branches.find((b) => b.businessId === businessId);
  if (existing) return existing;
  const biz = store.businesses.find((b) => b.id === businessId);
  const ts = nowIso();
  const branch: BranchRecord = {
    id: generateId('brn'),
    businessId,
    name: biz?.businessName ? `${biz.businessName} — Main` : 'Main Branch',
    code: 'MAIN',
    city: biz?.city || '',
    address: biz?.address || '',
    phone: biz?.phone || '',
    managerName: '',
    isDefault: true,
    status: 'active',
    createdAt: ts,
    updatedAt: ts,
  };
  store.branches.push(branch);
  return branch;
}

export function ensureCommPrefs(store: StoreSchema, businessId: string): CommPreferences {
  let prefs = store.commPreferences.find((p) => p.businessId === businessId);
  if (!prefs) {
    prefs = {
      businessId,
      emailOptIn: true,
      whatsappOptIn: false,
      smsOptIn: false,
      autoPaymentReminders: false,
      autoLowStockAlerts: true,
      autoRenewalReminders: true,
      updatedAt: nowIso(),
    };
    store.commPreferences.push(prefs);
  }
  return prefs;
}

export function ensurePrivacySettings(store: StoreSchema, businessId: string): PrivacySettings {
  let privacy = store.privacySettings.find((p) => p.businessId === businessId);
  if (!privacy) {
    privacy = {
      businessId,
      analyticsConsent: true,
      marketingConsent: false,
      aiProcessingConsent: true,
      dataRetentionDays: 365,
      updatedAt: nowIso(),
    };
    store.privacySettings.push(privacy);
  }
  return privacy;
}

export function ensureIntegrations(store: StoreSchema, businessId: string): IntegrationConfig[] {
  const existing = store.integrations.filter((i) => i.businessId === businessId);
  if (existing.length > 0) return existing;
  const ts = nowIso();
  const created: IntegrationConfig[] = DEFAULT_INTEGRATION_DEFS.map((def) => ({
    id: generateId('int'),
    businessId,
    key: def.key,
    label: def.label,
    enabled: false,
    connectionStatus: 'not_connected',
    settingsEncrypted: '',
    configuredFields: [],
    lastSyncAt: null,
    updatedAt: ts,
  }));
  store.integrations.push(...created);
  return created;
}

export function ensureAutomations(store: StoreSchema, businessId: string): AutomationRule[] {
  const existing = store.automationRules.filter((r) => r.businessId === businessId);
  if (existing.length > 0) return existing;
  const ts = nowIso();
  const created: AutomationRule[] = DEFAULT_AUTOMATION_DEFS.map((def) => ({
    id: generateId('aut'),
    businessId,
    type: def.type,
    name: def.name,
    schedule: def.schedule,
    enabled: def.type === 'low_stock_alert',
    lastRunAt: null,
    lastResult: 'Not run yet',
    createdAt: ts,
    updatedAt: ts,
  }));
  store.automationRules.push(...created);
  return created;
}

export function renderTemplate(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{\{(\w+)\}\}/g, (_, key: string) => {
    const val = vars[key];
    return val === undefined || val === null ? '' : String(val);
  });
}
