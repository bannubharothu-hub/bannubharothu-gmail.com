import type { CurrencyCode, Language, PaymentMethod } from './types';

export type PaymentProvider = 'razorpay' | 'stripe';
export type GatewayConnectionStatus = 'not_connected' | 'test_configured' | 'live_configured' | 'error';

export interface PaymentGatewayConfig {
  id: string;
  businessId: string;
  provider: PaymentProvider;
  testMode: boolean;
  liveEnabled: boolean;
  publicKeyMasked: string;
  secretEncrypted: string;
  secretConfigured: boolean;
  webhookSecretEncrypted: string;
  webhookConfigured: boolean;
  connectionStatus: GatewayConnectionStatus;
  lastTestedAt: string | null;
  lastError: string;
  updatedAt: string;
}

export interface GatewayOrder {
  id: string;
  businessId: string;
  invoiceId: string;
  invoiceNumber: string;
  customerId: string;
  customerName: string;
  provider: PaymentProvider;
  providerOrderId: string;
  providerPaymentId: string | null;
  amount: number;
  currency: CurrencyCode;
  isTestMode: boolean;
  status: 'created' | 'pending' | 'succeeded' | 'failed' | 'cancelled' | 'refunded';
  refundedAmount: number;
  idempotencyKey: string;
  reconciled: boolean;
  failureReason: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface WebhookEventRecord {
  id: string;
  provider: PaymentProvider;
  eventId: string;
  eventType: string;
  businessId: string;
  processedAt: string;
}

export type CommChannel = 'email' | 'whatsapp' | 'sms';
export type CommProviderName = 'resend' | 'sendgrid' | 'whatsapp_business' | 'sms_provider';

export interface CommProviderConfig {
  id: string;
  businessId: string;
  channel: CommChannel;
  provider: CommProviderName;
  senderIdentity: string;
  apiKeyEncrypted: string;
  apiKeyConfigured: boolean;
  enabled: boolean;
  connectionStatus: 'not_connected' | 'configured_unverified' | 'error';
  updatedAt: string;
}

export interface CommPreferences {
  businessId: string;
  emailOptIn: boolean;
  whatsappOptIn: boolean;
  smsOptIn: boolean;
  autoPaymentReminders: boolean;
  autoLowStockAlerts: boolean;
  autoRenewalReminders: boolean;
  updatedAt: string;
}

export interface NotificationDelivery {
  id: string;
  businessId: string;
  channel: CommChannel;
  templateKey: string;
  recipient: string;
  subject: string;
  body: string;
  language: Language;
  status: 'draft' | 'queued' | 'sent' | 'failed' | 'not_connected' | 'skipped_opt_out';
  provider: CommProviderName | 'none';
  providerMessageId: string | null;
  attempts: number;
  errorMessage: string;
  dedupKey: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export type PlanCode = 'free' | 'starter' | 'professional' | 'business' | 'enterprise';

export interface PlanLimits {
  maxInvoices: number;
  maxCustomers: number;
  maxProducts: number;
  maxEmployees: number;
  maxAiCallsPerMonth: number;
  maxStorageMb: number;
  maxBranches: number;
}

export interface SubscriptionPlanDef {
  code: PlanCode;
  name: string;
  monthlyPriceInr: number;
  annualPriceInr: number;
  description: string;
  features: string[];
  limits: PlanLimits;
  isActive: boolean;
}

export interface SubscriptionBillingEvent {
  id: string;
  planCode: PlanCode;
  billingCycle: 'monthly' | 'annual';
  amount: number;
  currency: CurrencyCode;
  status: 'trial' | 'pending_payment' | 'paid' | 'failed' | 'refunded' | 'cancelled';
  paymentReference: string;
  isTestMode: boolean;
  createdAt: string;
}

export interface BusinessSubscription {
  id: string;
  businessId: string;
  planCode: PlanCode;
  billingCycle: 'monthly' | 'annual';
  status: 'trialing' | 'active' | 'past_due' | 'grace_period' | 'cancelled' | 'suspended';
  trialEndsAt: string | null;
  currentPeriodStart: string;
  currentPeriodEnd: string | null;
  graceEndsAt: string | null;
  cancelAtPeriodEnd: boolean;
  aiCallsUsedThisMonth: number;
  usageMonth: string;
  billingHistory: SubscriptionBillingEvent[];
  updatedAt: string;
}

export interface AiInsightReport {
  id: string;
  businessId: string;
  language: Language;
  source: 'statistical_estimate' | 'gemini_with_estimates';
  salesForecastNextMonth: number;
  projectedExpensesNextMonth: number;
  projectedCashFlowNextMonth: number;
  retentionRatePercent: number;
  summary: string;
  recommendations: string[];
  assumptionsNote: string;
  insufficientData: boolean;
  createdBy: string;
  createdAt: string;
}

export type StaffRole =
  | 'owner'
  | 'admin'
  | 'manager'
  | 'accountant'
  | 'sales_staff'
  | 'inventory_staff'
  | 'viewer';

export interface BranchRecord {
  id: string;
  businessId: string;
  name: string;
  code: string;
  city: string;
  address: string;
  phone: string;
  managerName: string;
  isDefault: boolean;
  status: 'active' | 'inactive';
  createdAt: string;
  updatedAt: string;
}

export interface EmployeeRecord {
  id: string;
  businessId: string;
  name: string;
  email: string;
  phone: string;
  role: StaffRole;
  branchId: string;
  permissions: string[];
  status: 'invited' | 'active' | 'revoked';
  invitedBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface SupplierRecord {
  id: string;
  businessId: string;
  name: string;
  contactName: string;
  email: string;
  phone: string;
  address: string;
  gstNumber: string;
  outstandingBalance: number;
  totalPurchased: number;
  totalPaid: number;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface PurchaseItemInput {
  productId: string | null;
  name: string;
  quantity: number;
  unitCost: number;
  taxRate: number;
}

export interface PurchaseOrder {
  id: string;
  businessId: string;
  purchaseNumber: string;
  supplierId: string;
  supplierName: string;
  branchId: string;
  purchaseDate: string;
  items: PurchaseItemInput[];
  subtotal: number;
  taxTotal: number;
  total: number;
  amountPaid: number;
  balanceDue: number;
  status: 'ordered' | 'received' | 'partial' | 'paid' | 'returned' | 'cancelled';
  paymentMethod: PaymentMethod | null;
  inventoryUpdated: boolean;
  notes: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface RecurringInvoiceRule {
  id: string;
  businessId: string;
  customerId: string;
  customerName: string;
  frequency: 'weekly' | 'monthly' | 'quarterly' | 'annual';
  nextRunDate: string;
  templateName: string;
  items: Array<{
    productId: string | null;
    name: string;
    quantity: number;
    unitPrice: number;
    taxRate: number;
  }>;
  estimatedTotal: number;
  status: 'active' | 'paused';
  lastGeneratedAt: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface InvoiceAdjustmentNote {
  id: string;
  businessId: string;
  noteNumber: string;
  noteType: 'credit_note' | 'debit_note';
  invoiceId: string;
  invoiceNumber: string;
  customerName: string;
  amount: number;
  taxAmount: number;
  reason: string;
  noteDate: string;
  createdBy: string;
  createdAt: string;
}

export interface IntegrationConfig {
  id: string;
  businessId: string;
  key: 'google_sheets' | 'accounting_export' | 'calendar' | 'email_provider' | 'whatsapp_business' | 'payment_gateway' | 'cloud_backup';
  label: string;
  enabled: boolean;
  connectionStatus: 'not_connected' | 'configured_unverified' | 'error';
  settingsEncrypted: string;
  configuredFields: string[];
  lastSyncAt: string | null;
  updatedAt: string;
}

export interface AutomationRule {
  id: string;
  businessId: string;
  type:
    | 'low_stock_alert'
    | 'payment_reminder'
    | 'recurring_invoice'
    | 'daily_sales_summary'
    | 'weekly_report'
    | 'monthly_expense_report'
    | 'customer_follow_up'
    | 'renewal_reminder';
  name: string;
  schedule: 'manual' | 'daily' | 'weekly' | 'monthly';
  enabled: boolean;
  lastRunAt: string | null;
  lastResult: string;
  createdAt: string;
  updatedAt: string;
}

export interface AutomationRunLog {
  id: string;
  businessId: string;
  ruleId: string;
  ruleName: string;
  status: 'completed' | 'skipped' | 'failed';
  summary: string;
  affectedCount: number;
  executedBy: string;
  executedAt: string;
}

export interface PrivacySettings {
  businessId: string;
  analyticsConsent: boolean;
  marketingConsent: boolean;
  aiProcessingConsent: boolean;
  dataRetentionDays: number;
  updatedAt: string;
}

export interface SupportTicket {
  id: string;
  businessId: string;
  userId: string;
  userName: string;
  subject: string;
  category: 'technical' | 'billing' | 'ai' | 'account' | 'feature';
  priority: 'low' | 'normal' | 'high';
  message: string;
  status: 'open' | 'in_progress' | 'resolved' | 'closed';
  adminReply: string;
  createdAt: string;
  updatedAt: string;
}

export interface PublicContactSubmission {
  id: string;
  name: string;
  email: string;
  company: string;
  message: string;
  createdAt: string;
}
