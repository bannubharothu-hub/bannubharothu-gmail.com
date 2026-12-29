export type Language = 'en' | 'te' | 'hi';
export type ThemeMode = 'dark' | 'light';
export type CurrencyCode = 'INR' | 'USD' | 'EUR' | 'GBP' | 'AED';
export type InvoiceStatus = 'draft' | 'sent' | 'partial' | 'paid' | 'overdue' | 'cancelled';
export type PaymentMethod = 'cash' | 'upi' | 'card' | 'bank_transfer' | 'cheque' | 'other';
export type SentimentLabel = 'Positive' | 'Negative' | 'Neutral' | 'Mixed';
export type ReminderStatus = 'upcoming' | 'due_today' | 'overdue' | 'paid';

export interface UserPublic {
  id: string;
  businessId: string;
  ownerName: string;
  email: string;
  phone: string;
  role:
    | 'owner'
    | 'admin'
    | 'manager'
    | 'accountant'
    | 'sales_staff'
    | 'inventory_staff'
    | 'viewer'
    | 'super_admin';
  preferredLanguage: Language;
  theme: ThemeMode;
  createdAt: string;
  updatedAt: string;
}

export interface NotificationPrefs {
  lowStock: boolean;
  paymentReminders: boolean;
  invoiceActivity: boolean;
  aiUpdates: boolean;
}

export interface TaxSettings {
  taxEnabled: boolean;
  taxName: string;
  taxRate: number;
  gstNumber: string;
  includeTaxInPrice: boolean;
  allowNegativeStock: boolean;
  invoicePrefix: string;
}

export interface BusinessProfile {
  id: string;
  ownerUserId: string;
  businessName: string;
  category: string;
  location: string;
  address: string;
  city: string;
  state: string;
  postalCode: string;
  country: string;
  phone: string;
  email: string;
  currency: CurrencyCode;
  logoDataUrl: string;
  onboardingCompleted: boolean;
  onboardingStep: number;
  demoModeActive: boolean;
  taxSettings: TaxSettings;
  notificationPrefs: NotificationPrefs;
  status?: 'active' | 'suspended';
  suspendedReason?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Customer {
  id: string;
  businessId: string;
  name: string;
  email: string;
  phone: string;
  address: string;
  category: 'retail' | 'wholesale' | 'vip' | 'regular' | 'lead';
  notes: string;
  followUpDate: string;
  totalPurchases: number;
  totalPayments: number;
  outstandingAmount: number;
  invoiceCount: number;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface Product {
  id: string;
  businessId: string;
  name: string;
  category: string;
  sku: string;
  barcode: string;
  supplierName: string;
  supplierContact: string;
  purchasePrice: number;
  sellingPrice: number;
  stockQuantity: number;
  minStockLevel: number;
  unit: string;
  imageUrl: string;
  description: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface InventoryTransaction {
  id: string;
  businessId: string;
  productId: string;
  productName: string;
  type: 'stock_in' | 'stock_out' | 'sale' | 'return' | 'adjustment';
  quantity: number;
  previousStock: number;
  newStock: number;
  referenceId: string;
  referenceLabel: string;
  notes: string;
  createdBy: string;
  createdAt: string;
}

export interface InvoiceItem {
  id: string;
  productId: string | null;
  name: string;
  description: string;
  quantity: number;
  unitPrice: number;
  discountPercent: number;
  taxRate: number;
  lineSubtotal: number;
  lineTax: number;
  lineTotal: number;
}

export interface Invoice {
  id: string;
  businessId: string;
  invoiceNumber: string;
  invoiceDate: string;
  dueDate: string;
  customerId: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  customerAddress: string;
  items: InvoiceItem[];
  subtotal: number;
  discountTotal: number;
  taxTotal: number;
  cgst: number;
  sgst: number;
  total: number;
  amountPaid: number;
  balanceDue: number;
  status: InvoiceStatus;
  inventoryDeducted: boolean;
  deductedItems: Array<{ productId: string; quantity: number }>;
  cancelledAt?: string;
  cancelReason?: string;
  notes: string;
  terms: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface Payment {
  id: string;
  businessId: string;
  invoiceId: string;
  invoiceNumber: string;
  customerId: string;
  customerName: string;
  amount: number;
  method: PaymentMethod;
  reference: string;
  notes: string;
  paymentDate: string;
  createdBy: string;
  createdAt: string;
}

export type ExpenseCategory =
  | 'Rent'
  | 'Salaries'
  | 'Electricity'
  | 'Transportation'
  | 'Marketing'
  | 'Inventory purchases'
  | 'Maintenance'
  | 'Other expenses';

export interface ExpenseRecord {
  id: string;
  businessId: string;
  recordType: 'expense' | 'income';
  title: string;
  category: ExpenseCategory | string;
  amount: number;
  transactionDate: string;
  paymentMethod: PaymentMethod;
  notes: string;
  receiptName: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface FeedbackItem {
  id: string;
  businessId: string;
  customerName: string;
  productOrService: string;
  rating: number | null;
  source: 'manual' | 'csv';
  comment: string;
  sentiment: SentimentLabel | null;
  submittedAt: string;
  createdBy: string;
  createdAt: string;
}

export interface FeedbackAnalysis {
  id: string;
  businessId: string;
  language: Language;
  feedbackCount: number;
  overallSentiment: SentimentLabel;
  sentimentDistribution: {
    Positive: number;
    Negative: number;
    Neutral: number;
    Mixed: number;
  };
  keyPositivePoints: string[];
  keyNegativePoints: string[];
  commonComplaints: string[];
  frequentlyMentionedTopics: Array<{ topic: string; count: number; sentiment: SentimentLabel }>;
  improvementIdeas: string[];
  summary: string;
  itemSentiments: Array<{ feedbackId: string; sentiment: SentimentLabel }>;
  createdAt: string;
}

export interface BusinessPlanSection {
  key: string;
  title: string;
  content: string;
  isAssumption: boolean;
}

export interface BusinessPlan {
  id: string;
  businessId: string;
  businessName: string;
  category: string;
  idea: string;
  location: string;
  targetAudience: string;
  startupBudget: number;
  goals: string;
  productsOrServices: string;
  language: Language;
  sections: BusinessPlanSection[];
  assumptionsNote: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface MarketingVariation {
  id: string;
  label: string;
  headline: string;
  body: string;
  callToAction: string;
  hashtags: string[];
}

export interface MarketingContent {
  id: string;
  businessId: string;
  productName: string;
  productDescription: string;
  targetAudience: string;
  objective: string;
  platform: 'Instagram' | 'Facebook' | 'WhatsApp' | 'General Ads' | 'Product Description';
  language: Language;
  offerDetails: string;
  tone: string;
  contentType: string;
  variations: MarketingVariation[];
  campaignIdeas: string[];
  promoScript: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface Reminder {
  id: string;
  businessId: string;
  invoiceId: string;
  invoiceNumber: string;
  customerId: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  amountDue: number;
  dueDate: string;
  channel: 'manual' | 'email_draft' | 'whatsapp_draft';
  language: Language;
  message: string;
  status: 'draft' | 'approved' | 'logged' | 'cancelled';
  deliveryNote: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface NotificationItem {
  id: string;
  businessId: string;
  type: 'low_stock' | 'payment' | 'invoice' | 'reminder' | 'ai' | 'system';
  title: string;
  message: string;
  read: boolean;
  linkTo: string;
  createdAt: string;
}

export interface AiChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
  dataReferenced?: string[];
}

export interface AiConversation {
  id: string;
  businessId: string;
  title: string;
  language: Language;
  messages: AiChatMessage[];
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface AuditLog {
  id: string;
  businessId: string;
  actorId: string;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
  createdAt: string;
}

export interface DashboardAnalytics {
  range: string;
  startDate: string;
  endDate: string;
  kpis: {
    totalInvoicedSales: number;
    collectedRevenue: number;
    additionalIncome: number;
    totalExpenses: number;
    estimatedProfit: number;
    totalCustomers: number;
    totalProducts: number;
    pendingPayments: number;
    lowStockAlerts: number;
    inventoryValuation: number;
    invoiceCount: number;
    overdueCount: number;
  };
  monthlySeries: Array<{
    month: string;
    invoiced: number;
    collected: number;
    expenses: number;
    profit: number;
  }>;
  expenseByCategory: Array<{ category: string; amount: number }>;
  topProducts: Array<{
    productId: string;
    name: string;
    category: string;
    quantitySold: number;
    revenue: number;
  }>;
  slowProducts: Array<{
    productId: string;
    name: string;
    category: string;
    stockQuantity: number;
    quantitySold: number;
    valuation: number;
  }>;
  categorySales: Array<{ category: string; revenue: number }>;
  customerGrowth: Array<{ month: string; newCustomers: number; totalCustomers: number }>;
  lowStockItems: Product[];
}

export interface BackupPreview {
  exportedAt: string;
  businessName: string;
  counts: {
    customers: number;
    products: number;
    invoices: number;
    payments: number;
    expenses: number;
    inventoryTransactions: number;
    feedback: number;
    businessPlans: number;
    marketingContent: number;
    reminders: number;
    aiConversations: number;
  };
  warnings: string[];
}

export interface BackupRestoreResult {
  backupCreated: boolean;
  restoredCounts: BackupPreview['counts'];
}

export interface ApiResponse<T> {
  ok: boolean;
  data?: T;
  error?: string;
}
