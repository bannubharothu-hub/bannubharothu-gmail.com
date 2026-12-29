import type { Language } from '../types';

export interface TranslationDict {
  // Brand & common
  brandShort: string;
  brandLine1: string;
  brandLine2: string;
  tagline: string;
  save: string;
  saving: string;
  cancel: string;
  delete: string;
  edit: string;
  create: string;
  add: string;
  close: string;
  search: string;
  exportCsv: string;
  exportPdf: string;
  print: string;
  download: string;
  copy: string;
  copied: string;
  confirm: string;
  back: string;
  next: string;
  finish: string;
  loading: string;
  noData: string;
  all: string;
  actions: string;
  status: string;
  date: string;
  amount: string;
  notes: string;
  language: string;
  themeDark: string;
  themeLight: string;
  aiGeneratedNote: string;
  demoBadge: string;
  loadDemo: string;
  signOut: string;

  // Navigation
  nav: {
    overview: string;
    billing: string;
    feedback: string;
    businessPlan: string;
    inventory: string;
    expenses: string;
    marketing: string;
    crm: string;
    analytics: string;
    assistant: string;
    reminders: string;
    settings: string;
    payments: string;
    communications: string;
    subscription: string;
    admin: string;
    aiInsights: string;
    operations: string;
    integrations: string;
    support: string;
  };

  // Landing
  landing: {
    features: string;
    modules: string;
    aiSuite: string;
    languages: string;
    faq: string;
    signIn: string;
    getStarted: string;
    exploreFeatures: string;
    heroHeadline: string;
    heroDescription: string;
    howItWorks: string;
    whyChooseUs: string;
    contact: string;
  };

  // Auth
  auth: {
    loginTitle: string;
    loginSubtitle: string;
    registerTitle: string;
    registerSubtitle: string;
    ownerName: string;
    businessName: string;
    email: string;
    phone: string;
    password: string;
    confirmPassword: string;
    category: string;
    forgotPassword: string;
    signInBtn: string;
    createAccountBtn: string;
    noAccount: string;
    haveAccount: string;
    passwordMismatch: string;
    invalidEmail: string;
    passwordShort: string;
  };

  // Onboarding
  onboarding: {
    title: string;
    subtitle: string;
    stepOwner: string;
    stepBusiness: string;
    stepCategory: string;
    stepLocation: string;
    stepCurrency: string;
    stepTax: string;
    stepLogo: string;
    stepFinish: string;
    skipForNow: string;
  };

  // Dashboard & KPIs
  dashboard: {
    welcome: string;
    totalSales: string;
    collectedRevenue: string;
    totalExpenses: string;
    estimatedProfit: string;
    totalCustomers: string;
    totalProducts: string;
    pendingPayments: string;
    lowStockAlerts: string;
    monthlyRevenue: string;
    monthlyExpenses: string;
    profitTrends: string;
    salesPerformance: string;
    topProducts: string;
    customerGrowth: string;
    emptyTitle: string;
    emptyDesc: string;
    rangeToday: string;
    rangeWeek: string;
    rangeMonth: string;
    rangeLastMonth: string;
    rangeYear: string;
    rangeCustom: string;
    notifications: string;
    markAllRead: string;
    noNotifications: string;
  };

  // Module headings
  modules: {
    billingTitle: string;
    billingSub: string;
    feedbackTitle: string;
    feedbackSub: string;
    planTitle: string;
    planSub: string;
    inventoryTitle: string;
    inventorySub: string;
    expensesTitle: string;
    expensesSub: string;
    marketingTitle: string;
    marketingSub: string;
    crmTitle: string;
    crmSub: string;
    analyticsTitle: string;
    analyticsSub: string;
    assistantTitle: string;
    assistantSub: string;
    remindersTitle: string;
    remindersSub: string;
    settingsTitle: string;
    settingsSub: string;
  };

  // Billing
  billing: {
    createInvoice: string;
    history: string;
    taxSettings: string;
    invoiceNumber: string;
    invoiceDate: string;
    dueDate: string;
    customer: string;
    addItem: string;
    customItem: string;
    subtotal: string;
    discount: string;
    tax: string;
    total: string;
    amountPaid: string;
    balanceDue: string;
    saveDraft: string;
    finalizeInvoice: string;
    recordPayment: string;
    paid: string;
    unpaid: string;
    partial: string;
    overdue: string;
    draft: string;
  };

  // Status labels
  reminders: {
    upcoming: string;
    dueToday: string;
    overdue: string;
    paid: string;
    previewMessage: string;
    approveAndLog: string;
    manualFollowUp: string;
    emailDraft: string;
    whatsappDraft: string;
    noChannelNote: string;
  };

  // Security, Backup & Recovery, Actions
  system: {
    sessionExpired: string;
    retry: string;
    cancelInvoice: string;
    cancelled: string;
    view: string;
    pay: string;
    backupExport: string;
    backupRestore: string;
    restorePreviewBtn: string;
    restoreConfirmBtn: string;
    restoreSuccess: string;
    restoreWarning: string;
    recentBackups: string;
    noBackups: string;
    localStorageNotice: string;
  };

  pwa: {
    installApp: string;
    installHintIos: string;
    offlineBanner: string;
  };
}

export const TRANSLATIONS: Record<Language, TranslationDict> = {
  en: {
    brandShort: 'One Vision',
    brandLine1: 'ONE VISION.',
    brandLine2: 'MULTIPLE INNOVATIONS.',
    tagline: 'One Platform. Infinite Business Possibilities.',
    save: 'Save',
    saving: 'Saving...',
    cancel: 'Cancel',
    delete: 'Delete',
    edit: 'Edit',
    create: 'Create',
    add: 'Add',
    close: 'Close',
    search: 'Search customers, invoices, products...',
    exportCsv: 'Export CSV',
    exportPdf: 'Download PDF',
    print: 'Print',
    download: 'Download',
    copy: 'Copy',
    copied: 'Copied',
    confirm: 'Confirm',
    back: 'Back',
    next: 'Continue',
    finish: 'Launch Dashboard',
    loading: 'Loading...',
    noData: 'No records yet',
    all: 'All',
    actions: 'Actions',
    status: 'Status',
    date: 'Date',
    amount: 'Amount',
    notes: 'Notes',
    language: 'Language',
    themeDark: 'Dark',
    themeLight: 'Light',
    aiGeneratedNote: 'AI-generated guidance. Verify figures and assumptions before making business decisions.',
    demoBadge: 'Demo Workspace Active',
    loadDemo: 'Load Demo Data',
    signOut: 'Sign Out',
    nav: {
      overview: 'Overview',
      billing: 'Billing & Invoices',
      feedback: 'Feedback Analyzer',
      businessPlan: 'Business Plan AI',
      inventory: 'Inventory',
      expenses: 'Expense Tracker',
      marketing: 'Marketing AI',
      crm: 'Customers (CRM)',
      analytics: 'Analytics',
      assistant: 'AI Assistant',
      reminders: 'Payment Reminders',
      settings: 'Settings',
      payments: 'Payment Gateways',
      communications: 'Communications',
      subscription: 'Subscription',
      admin: 'Super Admin',
      aiInsights: 'AI Insights',
      operations: 'Operations',
      integrations: 'Integrations',
      support: 'Support & Privacy',
    },
    landing: {
      features: 'Platform',
      modules: 'Modules',
      aiSuite: 'AI Tools',
      languages: 'Languages',
      faq: 'FAQ',
      signIn: 'Sign In',
      getStarted: 'Get Started',
      exploreFeatures: 'Explore Features',
      heroHeadline: 'Run Your Entire Business. From One Intelligent Platform.',
      heroDescription:
        'Manage billing, inventory, customers, finances, marketing, and business growth with one unified platform built for English, Telugu, and Hindi teams.',
      howItWorks: 'How It Works',
      whyChooseUs: 'Why Choose One Vision',
      contact: 'Contact',
    },
    auth: {
      loginTitle: 'Sign in to your workspace',
      loginSubtitle: 'Access your private business dashboard, invoices, and AI tools.',
      registerTitle: 'Create your business account',
      registerSubtitle: 'Each registration creates an isolated workspace for your business.',
      ownerName: 'Owner Name',
      businessName: 'Business Name',
      email: 'Email Address',
      phone: 'Phone Number',
      password: 'Password',
      confirmPassword: 'Confirm Password',
      category: 'Business Category',
      forgotPassword: 'Forgot password?',
      signInBtn: 'Sign In',
      createAccountBtn: 'Create Workspace',
      noAccount: 'New to One Vision?',
      haveAccount: 'Already have an account?',
      passwordMismatch: 'Passwords do not match.',
      invalidEmail: 'Enter a valid email address.',
      passwordShort: 'Password must be at least 8 characters.',
    },
    onboarding: {
      title: 'Set up your business workspace',
      subtitle: 'Configure your essentials in a few quick steps.',
      stepOwner: 'Owner Information',
      stepBusiness: 'Business Details',
      stepCategory: 'Business Category',
      stepLocation: 'Location & Address',
      stepCurrency: 'Currency Selection',
      stepTax: 'Tax & GST Settings',
      stepLogo: 'Business Logo',
      stepFinish: 'Dashboard Setup',
      skipForNow: 'Complete later',
    },
    dashboard: {
      welcome: 'Business Overview',
      totalSales: 'Total Invoiced Sales',
      collectedRevenue: 'Collected Revenue',
      totalExpenses: 'Total Expenses',
      estimatedProfit: 'Estimated Profit',
      totalCustomers: 'Total Customers',
      totalProducts: 'Total Products',
      pendingPayments: 'Pending Payments',
      lowStockAlerts: 'Low Stock Alerts',
      monthlyRevenue: 'Monthly Revenue',
      monthlyExpenses: 'Monthly Expenses',
      profitTrends: 'Profit Trends',
      salesPerformance: 'Sales Performance',
      topProducts: 'Top-Selling Products',
      customerGrowth: 'Customer Growth',
      emptyTitle: 'Your business workspace is ready',
      emptyDesc:
        'Start by adding your first product, customer, or invoice. Want to explore the charts right away? Load clearly labeled sample records into this workspace.',
      rangeToday: 'Today',
      rangeWeek: 'This Week',
      rangeMonth: 'This Month',
      rangeLastMonth: 'Last Month',
      rangeYear: 'This Year',
      rangeCustom: 'Custom Range',
      notifications: 'Notifications',
      markAllRead: 'Mark all read',
      noNotifications: 'No notifications yet',
    },
    modules: {
      billingTitle: 'Billing & Invoices',
      billingSub: 'Create GST-ready invoices, deduct inventory safely, and track payments.',
      feedbackTitle: 'AI Customer Feedback Analyzer',
      feedbackSub: 'Upload CSV reviews or add entries manually to analyze real customer sentiment.',
      planTitle: 'AI Business Plan Generator',
      planSub: 'Generate 13 structured business plan sections with transparent assumptions.',
      inventoryTitle: 'Inventory Management',
      inventorySub: 'Track products, stock movements, minimum thresholds, and valuation.',
      expensesTitle: 'Expense & Income Tracker',
      expensesSub: 'Track operating costs separately from invoiced sales and collected cash.',
      marketingTitle: 'AI Marketing Content Generator',
      marketingSub: 'Draft captions, WhatsApp messages, ad headlines, and promo scripts in 3 languages.',
      crmTitle: 'Customer Management (CRM)',
      crmSub: 'Manage customer relationships, follow-ups, purchase history, and balances.',
      analyticsTitle: 'Business Analytics',
      analyticsSub: 'Real-time financial insights calculated directly from your recorded transactions.',
      assistantTitle: 'AI Business Assistant',
      assistantSub: 'Ask questions grounded strictly in your verified business records.',
      remindersTitle: 'Payment Reminders',
      remindersSub: 'Preview and approve multilingual reminders for upcoming and overdue invoices.',
      settingsTitle: 'Settings & Business Profile',
      settingsSub: 'Manage business identity, GST, currency, language, theme, and data backup.',
    },
    billing: {
      createInvoice: 'Create Invoice',
      history: 'Invoice History',
      taxSettings: 'Tax Settings',
      invoiceNumber: 'Invoice Number',
      invoiceDate: 'Invoice Date',
      dueDate: 'Due Date',
      customer: 'Customer',
      addItem: 'Add Product',
      customItem: 'Add Custom Line',
      subtotal: 'Subtotal',
      discount: 'Discount',
      tax: 'Tax (GST)',
      total: 'Total',
      amountPaid: 'Amount Paid',
      balanceDue: 'Balance Due',
      saveDraft: 'Save Draft',
      finalizeInvoice: 'Finalize Invoice',
      recordPayment: 'Record Payment',
      paid: 'Paid',
      unpaid: 'Unpaid',
      partial: 'Partial',
      overdue: 'Overdue',
      draft: 'Draft',
    },
    reminders: {
      upcoming: 'Upcoming',
      dueToday: 'Due Today',
      overdue: 'Overdue',
      paid: 'Paid',
      previewMessage: 'Preview Message',
      approveAndLog: 'Approve & Log Reminder',
      manualFollowUp: 'Manual Follow-Up',
      emailDraft: 'Email Draft',
      whatsappDraft: 'WhatsApp Draft',
      noChannelNote: 'External Email and WhatsApp APIs are not connected. Approved reminders are saved as ready-to-send drafts and logged in history.',
    },
    system: {
      sessionExpired: 'Your session expired or was signed out. Please sign in again.',
      retry: 'Retry',
      cancelInvoice: 'Cancel Invoice',
      cancelled: 'Cancelled',
      view: 'View',
      pay: 'Pay',
      backupExport: 'Export Full Workspace JSON',
      backupRestore: 'Restore from JSON Backup',
      restorePreviewBtn: 'Validate & Preview Backup',
      restoreConfirmBtn: 'Confirm & Restore Workspace',
      restoreSuccess: 'Backup restored safely. An automatic pre-restore backup was saved.',
      restoreWarning: 'Restoring replaces only this workspace’s records. An automatic backup is created first, and other workspaces are never affected.',
      recentBackups: 'Automatic Server Backups',
      noBackups: 'No automatic backups recorded yet.',
      localStorageNotice: 'Data is stored in a local JSON server file (.data/store.json), suitable for development or controlled single-server use.',
    },
    pwa: {
      installApp: 'Install App',
      installHintIos: 'Tap Share, then "Add to Home Screen" to install One Vision.',
      offlineBanner: 'You are offline. Viewing cached shell only — payments and changes require a live connection.',
    },
  },
  te: {
    brandShort: 'వన్ విజన్',
    brandLine1: 'వన్ విజన్.',
    brandLine2: 'మల్టిపుల్ ఇన్నోవేషన్స్.',
    tagline: 'ఒకే వేదిక. అపరిమిత వ్యాపార అవకాశాలు.',
    save: 'సేవ్ చేయండి',
    saving: 'సేవ్ అవుతోంది...',
    cancel: 'రద్దు చేయండి',
    delete: 'తొలగించండి',
    edit: 'సవరించండి',
    create: 'సృష్టించండి',
    add: 'జోడించండి',
    close: 'మూసివేయండి',
    search: 'కస్టమర్లు, ఇన్‌వాయిస్‌లు, ఉత్పత్తులను వెతకండి...',
    exportCsv: 'CSV ఎగుమతి',
    exportPdf: 'PDF డౌన్‌లోడ్',
    print: 'ప్రింట్',
    download: 'డౌన్‌లోడ్',
    copy: 'కాపీ',
    copied: 'కాపీ అయింది',
    confirm: 'నిర్ధారించండి',
    back: 'వెనుకకు',
    next: 'కొనసాగండి',
    finish: 'డ్యాష్‌బోర్డ్ ప్రారంభించండి',
    loading: 'లోడ్ అవుతోంది...',
    noData: 'ఇంకా రికార్డులు లేవు',
    all: 'అన్నీ',
    actions: 'చర్యలు',
    status: 'స్థితి',
    date: 'తేదీ',
    amount: 'మొత్తం',
    notes: 'గమనికలు',
    language: 'భాష',
    themeDark: 'డార్క్',
    themeLight: 'లైట్',
    aiGeneratedNote: 'AI రూపొందించిన సూచనలు. వ్యాపార నిర్ణయాలకు ముందు వివరాలు మరియు అంచనాలను తనిఖీ చేయండి.',
    demoBadge: 'డెమో వర్క్‌స్పేస్ సక్రియంగా ఉంది',
    loadDemo: 'డెమో డేటా లోడ్ చేయండి',
    signOut: 'సైన్ అవుట్',
    nav: {
      overview: 'అవలోకనం',
      billing: 'బిల్లింగ్ & ఇన్‌వాయిస్‌లు',
      feedback: 'ఫీడ్‌బ్యాక్ విశ్లేషణ',
      businessPlan: 'వ్యాపార ప్రణాళిక AI',
      inventory: 'ఇన్వెంటరీ',
      expenses: 'ఖర్చుల ట్రాకర్',
      marketing: 'మార్కెటింగ్ AI',
      crm: 'కస్టమర్లు (CRM)',
      analytics: 'వ్యాపార విశ్లేషణలు',
      assistant: 'AI సహాయకుడు',
      reminders: 'చెల్లింపు రిమైండర్లు',
      settings: 'సెట్టింగ్‌లు',
      payments: 'పేమెంట్ గేట్‌వేలు',
      communications: 'సందేశాలు & నోటిఫికేషన్లు',
      subscription: 'సబ్‌స్క్రిప్షన్',
      admin: 'సూపర్ అడ్మిన్',
      aiInsights: 'AI విశ్లేషణలు',
      operations: 'వ్యాపార కార్యకలాపాలు',
      integrations: 'ఇంటిగ్రేషన్లు & ఆటోమేషన్',
      support: 'సహాయం & గోప్యత',
    },
    landing: {
      features: 'ప్లాట్‌ఫారమ్',
      modules: 'మాడ్యూల్స్',
      aiSuite: 'AI టూల్స్',
      languages: 'భాషలు',
      faq: 'ప్రశ్నలు',
      signIn: 'సైన్ ఇన్',
      getStarted: 'ప్రారంభించండి',
      exploreFeatures: 'ఫీచర్లు చూడండి',
      heroHeadline: 'మీ మొత్తం వ్యాపారాన్ని ఒకే తెలివైన వేదిక నుండి నిర్వహించండి.',
      heroDescription:
        'ఇంగ్లీష్, తెలుగు మరియు హిందీలో బిల్లింగ్, ఇన్వెంటరీ, కస్టమర్లు, ఆర్థిక నిర్వహణ, మార్కెటింగ్ మరియు వ్యాపార వృద్ధిని సులభంగా నిర్వహించండి.',
      howItWorks: 'ఇది ఎలా పనిచేస్తుంది',
      whyChooseUs: 'వన్ విజన్ ఎందుకు',
      contact: 'సంప్రదించండి',
    },
    auth: {
      loginTitle: 'మీ వర్క్‌స్పేస్‌లో సైన్ ఇన్ చేయండి',
      loginSubtitle: 'మీ ప్రైవేట్ వ్యాపార డ్యాష్‌బోర్డ్, ఇన్‌వాయిస్‌లు మరియు AI సాధనాలను యాక్సెస్ చేయండి.',
      registerTitle: 'మీ వ్యాపార ఖాతాను సృష్టించండి',
      registerSubtitle: 'ప్రతి నమోదు మీ వ్యాపారానికి ప్రత్యేకమైన సురక్షిత వర్క్‌స్పేస్‌ను సృష్టిస్తుంది.',
      ownerName: 'యజమాని పేరు',
      businessName: 'వ్యాపార పేరు',
      email: 'ఇమెయిల్ చిరునామా',
      phone: 'ఫోన్ నంబర్',
      password: 'పాస్‌వర్డ్',
      confirmPassword: 'పాస్‌వర్డ్ నిర్ధారించండి',
      category: 'వ్యాపార వర్గం',
      forgotPassword: 'పాస్‌వర్డ్ మర్చిపోయారా?',
      signInBtn: 'సైన్ ఇన్',
      createAccountBtn: 'వర్క్‌స్పేస్ సృష్టించండి',
      noAccount: 'కొత్త ఖాతా కావాలా?',
      haveAccount: 'ఇప్పటికే ఖాతా ఉందా?',
      passwordMismatch: 'పాస్‌వర్డ్‌లు సరిపోలడం లేదు.',
      invalidEmail: 'సరైన ఇమెయిల్ చిరునామాను నమోదు చేయండి.',
      passwordShort: 'పాస్‌వర్డ్ కనీసం 8 అక్షరాలు ఉండాలి.',
    },
    onboarding: {
      title: 'మీ వ్యాపార వర్క్‌స్పేస్‌ను సెట్ చేయండి',
      subtitle: 'కొన్ని సులభమైన దశలలో మీ ప్రాథమిక వివరాలను పూర్తి చేయండి.',
      stepOwner: 'యజమాని సమాచారం',
      stepBusiness: 'వ్యాపార వివరాలు',
      stepCategory: 'వ్యాపార వర్గం',
      stepLocation: 'ప్రాంతం & చిరునామా',
      stepCurrency: 'కరెన్సీ ఎంపిక',
      stepTax: 'పన్ను & GST సెట్టింగ్‌లు',
      stepLogo: 'వ్యాపార లోగో',
      stepFinish: 'డ్యాష్‌బోర్డ్ సెటప్',
      skipForNow: 'తర్వాత పూర్తి చేస్తాను',
    },
    dashboard: {
      welcome: 'వ్యాపార అవలోకనం',
      totalSales: 'మొత్తం ఇన్‌వాయిస్ అమ్మకాలు',
      collectedRevenue: 'వసూలైన ఆదాయం',
      totalExpenses: 'మొత్తం ఖర్చులు',
      estimatedProfit: 'అంచనా లాభం',
      totalCustomers: 'మొత్తం కస్టమర్లు',
      totalProducts: 'మొత్తం ఉత్పత్తులు',
      pendingPayments: 'పెండింగ్ చెల్లింపులు',
      lowStockAlerts: 'తక్కువ స్టాక్ హెచ్చరికలు',
      monthlyRevenue: 'నెలవారీ ఆదాయం',
      monthlyExpenses: 'నెలవారీ ఖర్చులు',
      profitTrends: 'లాభాల ధోరణులు',
      salesPerformance: 'అమ్మకాల పనితీరు',
      topProducts: 'ఎక్కువగా అమ్ముడైన ఉత్పత్తులు',
      customerGrowth: 'కస్టమర్ వృద్ధి',
      emptyTitle: 'మీ వ్యాపార వర్క్‌స్పేస్ సిద్ధంగా ఉంది',
      emptyDesc:
        'మీ మొదటి ఉత్పత్తి, కస్టమర్ లేదా ఇన్‌వాయిస్‌ను జోడించడం ద్వారా ప్రారంభించండి. చార్టులను వెంటనే చూడాలంటే డెమో డేటాను లోడ్ చేయండి.',
      rangeToday: 'ఈరోజు',
      rangeWeek: 'ఈ వారం',
      rangeMonth: 'ఈ నెల',
      rangeLastMonth: 'గత నెల',
      rangeYear: 'ఈ సంవత్సరం',
      rangeCustom: 'కస్టమ్ తేదీలు',
      notifications: 'నోటిఫికేషన్లు',
      markAllRead: 'అన్నీ చదివినట్లు గుర్తించండి',
      noNotifications: 'ఇంకా నోటిఫికేషన్లు లేవు',
    },
    modules: {
      billingTitle: 'బిల్లింగ్ & ఇన్‌వాయిస్‌లు',
      billingSub: 'GST ఇన్‌వాయిస్‌లను సృష్టించండి, స్టాక్‌ను సురక్షితంగా అప్‌డేట్ చేయండి మరియు చెల్లింపులను ట్రాక్ చేయండి.',
      feedbackTitle: 'AI కస్టమర్ ఫీడ్‌బ్యాక్ విశ్లేషణ',
      feedbackSub: 'CSV అప్‌లోడ్ చేసి లేదా సమీక్షలను జోడించి కస్టమర్ అభిప్రాయాలను విశ్లేషించండి.',
      planTitle: 'AI వ్యాపార ప్రణాళిక జనరేటర్',
      planSub: 'స్పష్టమైన అంచనాలతో 13 విభాగాల వ్యాపార ప్రణాళికను రూపొందించండి.',
      inventoryTitle: 'ఇన్వెంటరీ నిర్వహణ',
      inventorySub: 'ఉత్పత్తులు, స్టాక్ కదలికలు, కనీస స్థాయిలు మరియు విలువను ట్రాక్ చేయండి.',
      expensesTitle: 'ఖర్చులు & ఆదాయ ట్రాకర్',
      expensesSub: 'వ్యాపార ఖర్చులను ఇన్‌వాయిస్ అమ్మకాలు మరియు వసూలైన నగదు నుండి వేరుగా ట్రాక్ చేయండి.',
      marketingTitle: 'AI మార్కెటింగ్ కంటెంట్ జనరేటర్',
      marketingSub: 'ఇన్‌స్టాగ్రామ్, వాట్సాప్ మరియు ప్రకటనల కోసం 3 భాషలలో కంటెంట్ రూపొందించండి.',
      crmTitle: 'కస్టమర్ నిర్వహణ (CRM)',
      crmSub: 'కస్టమర్ వివరాలు, ఫాలో-అప్‌లు, కొనుగోలు చరిత్ర మరియు బకాయిలను నిర్వహించండి.',
      analyticsTitle: 'వ్యాపార విశ్లేషణలు',
      analyticsSub: 'మీ అసలు లావాదేవీల ఆధారంగా ప్రత్యక్ష ఆర్థిక నివేదికలు.',
      assistantTitle: 'AI వ్యాపార సహాయకుడు',
      assistantSub: 'మీ వ్యాపార డేటా ఆధారంగా ప్రశ్నలకు సమాధానాలు పొందండి.',
      remindersTitle: 'చెల్లింపు రిమైండర్లు',
      remindersSub: 'రాబోయే మరియు గడువు ముగిసిన ఇన్‌వాయిస్‌లకు బహుభాషా రిమైండర్లను సిద్ధం చేయండి.',
      settingsTitle: 'సెట్టింగ్‌లు & వ్యాపార ప్రొఫైల్',
      settingsSub: 'వ్యాపార వివరాలు, GST, కరెన్సీ, భాష, థీమ్ మరియు డేటా బ్యాకప్ నిర్వహించండి.',
    },
    billing: {
      createInvoice: 'ఇన్‌వాయిస్ సృష్టించండి',
      history: 'ఇన్‌వాయిస్ చరిత్ర',
      taxSettings: 'పన్ను సెట్టింగ్‌లు',
      invoiceNumber: 'ఇన్‌వాయిస్ సంఖ్య',
      invoiceDate: 'ఇన్‌వాయిస్ తేదీ',
      dueDate: 'చెల్లింపు గడువు తేదీ',
      customer: 'కస్టమర్',
      addItem: 'ఉత్పత్తి జోడించండి',
      customItem: 'కస్టమ్ ఐటమ్ జోడించండి',
      subtotal: 'ఉప మొత్తం',
      discount: 'తగ్గింపు',
      tax: 'పన్ను (GST)',
      total: 'మొత్తం',
      amountPaid: 'చెల్లించిన మొత్తం',
      balanceDue: 'బాకీ మొత్తం',
      saveDraft: 'డ్రాఫ్ట్ సేవ్ చేయండి',
      finalizeInvoice: 'ఇన్‌వాయిస్ ఖరారు చేయండి',
      recordPayment: 'చెల్లింపు నమోదు చేయండి',
      paid: 'చెల్లించబడింది',
      unpaid: 'చెల్లించబడలేదు',
      partial: 'పాక్షికం',
      overdue: 'గడువు ముగిసింది',
      draft: 'డ్రాఫ్ట్',
    },
    reminders: {
      upcoming: 'రాబోయేవి',
      dueToday: 'ఈరోజు గడువు',
      overdue: 'గడువు ముగిసినవి',
      paid: 'చెల్లించబడినవి',
      previewMessage: 'సందేశం చూడండి',
      approveAndLog: 'ఆమోదించి నమోదు చేయండి',
      manualFollowUp: 'మాన్యువల్ ఫాలో-అప్',
      emailDraft: 'ఇమెయిల్ డ్రాఫ్ట్',
      whatsappDraft: 'వాట్సాప్ డ్రాఫ్ట్',
      noChannelNote: 'బాహ్య ఇమెయిల్ మరియు వాట్సాప్ APIలు కనెక్ట్ చేయబడలేదు. ఆమోదించిన రిమైండర్లు డ్రాఫ్ట్‌లుగా సేవ్ చేయబడతాయి.',
    },
    system: {
      sessionExpired: 'మీ సెషన్ గడువు ముగిసింది లేదా సైన్ అవుట్ అయింది. దయచేసి మళ్ళీ సైన్ ఇన్ చేయండి.',
      retry: 'మళ్ళీ ప్రయత్నించండి',
      cancelInvoice: 'ఇన్‌వాయిస్ రద్దు చేయండి',
      cancelled: 'రద్దు చేయబడింది',
      view: 'చూడండి',
      pay: 'చెల్లించండి',
      backupExport: 'పూర్తి వర్క్‌స్పేస్ JSON ఎగుమతి',
      backupRestore: 'JSON బ్యాకప్ నుండి పునరుద్ధరించండి',
      restorePreviewBtn: 'బ్యాకప్ తనిఖీ చేసి చూడండి',
      restoreConfirmBtn: 'నిర్ధారించి పునరుద్ధరించండి',
      restoreSuccess: 'బ్యాకప్ సురక్షితంగా పునరుద్ధరించబడింది. ముందుగా ఆటోమేటిక్ బ్యాకప్ సేవ్ చేయబడింది.',
      restoreWarning: 'పునరుద్ధరణ ఈ వర్క్‌స్పేస్ రికార్డులను మాత్రమే భర్తీ చేస్తుంది. ఇతర వ్యాపారాలు ప్రభావితం కావు.',
      recentBackups: 'ఆటోమేటిక్ సర్వర్ బ్యాకప్‌లు',
      noBackups: 'ఇంకా ఆటోమేటిక్ బ్యాకప్‌లు లేవు.',
      localStorageNotice: 'డేటా లోకల్ JSON సర్వర్ ఫైల్ (.data/store.json) లో నిల్వ చేయబడుతుంది. ఇది అభివృద్ధి లేదా సింగిల్-సర్వర్ వినియోగానికి అనుకూలం.',
    },
    pwa: {
      installApp: 'యాప్ ఇన్‌స్టాల్ చేయండి',
      installHintIos: 'ఇన్‌స్టాల్ చేయడానికి Share నొక్కి "Add to Home Screen" ఎంచుకోండి.',
      offlineBanner: 'మీరు ఆఫ్‌లైన్‌లో ఉన్నారు. చెల్లింపులు మరియు మార్పులకు ఇంటర్నెట్ కనెక్షన్ అవసరం.',
    },
  },
  hi: {
    brandShort: 'वन विज़न',
    brandLine1: 'वन विज़न.',
    brandLine2: 'मल्टीपल इनोवेशंस.',
    tagline: 'एक मंच। अनंत व्यावसायिक संभावनाएँ।',
    save: 'सहेजें',
    saving: 'सहेजा जा रहा है...',
    cancel: 'रद्द करें',
    delete: 'हटाएँ',
    edit: 'संपादित करें',
    create: 'बनाएँ',
    add: 'जोड़ें',
    close: 'बंद करें',
    search: 'ग्राहक, चालान, उत्पाद खोजें...',
    exportCsv: 'CSV निर्यात',
    exportPdf: 'PDF डाउनलोड',
    print: 'प्रिंट',
    download: 'डाउनलोड',
    copy: 'कॉपी करें',
    copied: 'कॉपी हो गया',
    confirm: 'पुष्टि करें',
    back: 'पीछे',
    next: 'आगे बढ़ें',
    finish: 'डैशबोर्ड शुरू करें',
    loading: 'लोड हो रहा है...',
    noData: 'अभी कोई रिकॉर्ड नहीं है',
    all: 'सभी',
    actions: 'क्रियाएँ',
    status: 'स्थिति',
    date: 'तिथि',
    amount: 'राशि',
    notes: 'नोट्स',
    language: 'भाषा',
    themeDark: 'डार्क',
    themeLight: 'लाइट',
    aiGeneratedNote: 'AI द्वारा तैयार सुझाव। व्यावसायिक निर्णय लेने से पहले आँकड़ों और अनुमानों की जाँच करें।',
    demoBadge: 'डेमो वर्कस्पेस सक्रिय है',
    loadDemo: 'डेमो डेटा लोड करें',
    signOut: 'साइन आउट',
    nav: {
      overview: 'अवलोकन',
      billing: 'बिलिंग और चालान',
      feedback: 'फ़ीडबैक विश्लेषक',
      businessPlan: 'बिज़नेस प्लान AI',
      inventory: 'इन्वेंट्री',
      expenses: 'खर्च ट्रैकर',
      marketing: 'मार्केटिंग AI',
      crm: 'ग्राहक (CRM)',
      analytics: 'विश्लेषण',
      assistant: 'AI सहायक',
      reminders: 'भुगतान रिमाइंडर',
      settings: 'सेटिंग्स',
      payments: 'पेमेंट गेटवे',
      communications: 'संदेश व सूचनाएँ',
      subscription: 'सदस्यता प्लान',
      admin: 'सुपर एडमिन',
      aiInsights: 'AI अंतर्दृष्टि',
      operations: 'संचालन प्रबंधन',
      integrations: 'इंटीग्रेशन व ऑटोमेशन',
      support: 'सहायता व गोपनीयता',
    },
    landing: {
      features: 'प्लेटफ़ॉर्म',
      modules: 'मॉड्यूल',
      aiSuite: 'AI टूल्स',
      languages: 'भाषाएँ',
      faq: 'सवाल-जवाब',
      signIn: 'साइन इन',
      getStarted: 'शुरू करें',
      exploreFeatures: 'विशेषताएँ देखें',
      heroHeadline: 'अपने पूरे व्यापार को एक ही बुद्धिमान मंच से चलाएँ।',
      heroDescription:
        'अंग्रेज़ी, तेलुगु और हिंदी में बिलिंग, इन्वेंट्री, ग्राहक, वित्त, मार्केटिंग और व्यापार वृद्धि का प्रबंधन करें।',
      howItWorks: 'यह कैसे काम करता है',
      whyChooseUs: 'वन विज़न क्यों चुनें',
      contact: 'संपर्क करें',
    },
    auth: {
      loginTitle: 'अपने वर्कस्पेस में साइन इन करें',
      loginSubtitle: 'अपने निजी बिज़नेस डैशबोर्ड, चालान और AI टूल्स तक पहुँचें।',
      registerTitle: 'अपना बिज़नेस खाता बनाएँ',
      registerSubtitle: 'प्रत्येक पंजीकरण आपके व्यापार के लिए एक सुरक्षित अलग वर्कस्पेस बनाता है।',
      ownerName: 'मालिक का नाम',
      businessName: 'व्यवसाय का नाम',
      email: 'ईमेल पता',
      phone: 'फ़ोन नंबर',
      password: 'पासवर्ड',
      confirmPassword: 'पासवर्ड की पुष्टि करें',
      category: 'व्यवसाय श्रेणी',
      forgotPassword: 'पासवर्ड भूल गए?',
      signInBtn: 'साइन इन करें',
      createAccountBtn: 'वर्कस्पेस बनाएँ',
      noAccount: 'क्या आपका खाता नहीं है?',
      haveAccount: 'पहले से खाता है?',
      passwordMismatch: 'पासवर्ड मेल नहीं खा रहे हैं।',
      invalidEmail: 'एक मान्य ईमेल पता दर्ज करें।',
      passwordShort: 'पासवर्ड कम से कम 8 अक्षरों का होना चाहिए।',
    },
    onboarding: {
      title: 'अपना बिज़नेस वर्कस्पेस सेट करें',
      subtitle: 'कुछ सरल चरणों में अपनी आवश्यक जानकारी पूरी करें।',
      stepOwner: 'मालिक की जानकारी',
      stepBusiness: 'व्यवसाय विवरण',
      stepCategory: 'व्यवसाय श्रेणी',
      stepLocation: 'स्थान और पता',
      stepCurrency: 'मुद्रा चयन',
      stepTax: 'कर और GST सेटिंग्स',
      stepLogo: 'व्यवसाय लोगो',
      stepFinish: 'डैशबोर्ड सेटअप',
      skipForNow: 'बाद में पूरा करें',
    },
    dashboard: {
      welcome: 'व्यवसाय अवलोकन',
      totalSales: 'कुल चालान बिक्री',
      collectedRevenue: 'प्राप्त राजस्व',
      totalExpenses: 'कुल खर्च',
      estimatedProfit: 'अनुमानित लाभ',
      totalCustomers: 'कुल ग्राहक',
      totalProducts: 'कुल उत्पाद',
      pendingPayments: 'बकाया भुगतान',
      lowStockAlerts: 'कम स्टॉक अलर्ट',
      monthlyRevenue: 'मासिक राजस्व',
      monthlyExpenses: 'मासिक खर्च',
      profitTrends: 'लाभ के रुझान',
      salesPerformance: 'बिक्री प्रदर्शन',
      topProducts: 'सर्वाधिक बिकने वाले उत्पाद',
      customerGrowth: 'ग्राहक वृद्धि',
      emptyTitle: 'आपका बिज़नेस वर्कस्पेस तैयार है',
      emptyDesc:
        'अपना पहला उत्पाद, ग्राहक या चालान जोड़कर शुरुआत करें। चार्ट तुरंत देखने के लिए आप डेमो डेटा लोड कर सकते हैं।',
      rangeToday: 'आज',
      rangeWeek: 'इस सप्ताह',
      rangeMonth: 'इस महीने',
      rangeLastMonth: 'पिछले महीने',
      rangeYear: 'इस वर्ष',
      rangeCustom: 'कस्टम तिथि',
      notifications: 'सूचनाएँ',
      markAllRead: 'सभी पढ़ा हुआ चिह्नित करें',
      noNotifications: 'अभी कोई सूचना नहीं है',
    },
    modules: {
      billingTitle: 'बिलिंग और चालान',
      billingSub: 'GST-तैयार चालान बनाएँ, स्टॉक सुरक्षित रूप से अपडेट करें और भुगतान ट्रैक करें।',
      feedbackTitle: 'AI ग्राहक फ़ीडबैक विश्लेषक',
      feedbackSub: 'CSV अपलोड करें या समीक्षाएँ जोड़ें और वास्तविक ग्राहक भावनाओं का विश्लेषण करें।',
      planTitle: 'AI बिज़नेस प्लान जनरेटर',
      planSub: 'पारदर्शी अनुमानों के साथ 13 खंडों की बिज़नेस योजना बनाएँ।',
      inventoryTitle: 'इन्वेंट्री प्रबंधन',
      inventorySub: 'उत्पादों, स्टॉक मूवमेंट, न्यूनतम सीमा और मूल्यांकन को ट्रैक करें।',
      expensesTitle: 'खर्च और आय ट्रैकर',
      expensesSub: 'संचालन खर्चों को चालान बिक्री और प्राप्त नकदी से अलग ट्रैक करें।',
      marketingTitle: 'AI मार्केटिंग कंटेंट जनरेटर',
      marketingSub: '3 भाषाओं में कैप्शन, व्हाट्सएप संदेश, विज्ञापन शीर्षक और स्क्रिप्ट बनाएँ।',
      crmTitle: 'ग्राहक प्रबंधन (CRM)',
      crmSub: 'ग्राहक विवरण, फ़ॉलो-अप, खरीद इतिहास और बकाया राशि प्रबंधित करें।',
      analyticsTitle: 'व्यवसाय विश्लेषण',
      analyticsSub: 'आपके वास्तविक लेन-देन से सीधे गणना की गई वित्तीय अंतर्दृष्टि।',
      assistantTitle: 'AI बिज़नेस सहायक',
      assistantSub: 'अपने सत्यापित व्यावसायिक रिकॉर्ड पर आधारित प्रश्न पूछें।',
      remindersTitle: 'भुगतान रिमाइंडर',
      remindersSub: 'आगामी और अतिदेय चालान के लिए बहुभाषी रिमाइंडर पूर्वावलोकन और अनुमोदन करें।',
      settingsTitle: 'सेटिंग्स और बिज़नेस प्रोफ़ाइल',
      settingsSub: 'व्यवसाय पहचान, GST, मुद्रा, भाषा, थीम और डेटा बैकअप प्रबंधित करें।',
    },
    billing: {
      createInvoice: 'चालान बनाएँ',
      history: 'चालान इतिहास',
      taxSettings: 'कर सेटिंग्स',
      invoiceNumber: 'चालान संख्या',
      invoiceDate: 'चालान तिथि',
      dueDate: 'देय तिथि',
      customer: 'ग्राहक',
      addItem: 'उत्पाद जोड़ें',
      customItem: 'कस्टम आइटम जोड़ें',
      subtotal: 'उप-योग',
      discount: 'छूट',
      tax: 'कर (GST)',
      total: 'कुल',
      amountPaid: 'भुगतान राशि',
      balanceDue: 'बकाया राशि',
      saveDraft: 'ड्राफ्ट सहेजें',
      finalizeInvoice: 'चालान अंतिम करें',
      recordPayment: 'भुगतान दर्ज करें',
      paid: 'भुगतान किया गया',
      unpaid: 'बकाया',
      partial: 'आंशिक',
      overdue: 'अतिदेय',
      draft: 'ड्राफ्ट',
    },
    reminders: {
      upcoming: 'आगामी',
      dueToday: 'आज देय',
      overdue: 'अतिदेय',
      paid: 'भुगतान किया गया',
      previewMessage: 'संदेश पूर्वावलोकन',
      approveAndLog: 'अनुमोदित कर लॉग करें',
      manualFollowUp: 'मैनुअल फ़ॉलो-अप',
      emailDraft: 'ईमेल ड्राफ्ट',
      whatsappDraft: 'व्हाट्सएप ड्राफ्ट',
      noChannelNote: 'बाहरी ईमेल और व्हाट्सएप API कनेक्ट नहीं हैं। अनुमोदित रिमाइंडर ड्राफ्ट के रूप में सहेजे जाते हैं।',
    },
    system: {
      sessionExpired: 'आपका सत्र समाप्त हो गया है या साइन आउट हो गया है। कृपया पुनः साइन इन करें।',
      retry: 'पुनः प्रयास करें',
      cancelInvoice: 'चालान रद्द करें',
      cancelled: 'रद्द',
      view: 'देखें',
      pay: 'भुगतान करें',
      backupExport: 'पूरा वर्कस्पेस JSON निर्यात करें',
      backupRestore: 'JSON बैकअप से पुनर्स्थापित करें',
      restorePreviewBtn: 'बैकअप जाँचें और पूर्वावलोकन देखें',
      restoreConfirmBtn: 'पुष्टि कर पुनर्स्थापित करें',
      restoreSuccess: 'बैकअप सुरक्षित रूप से पुनर्स्थापित हो गया। पहले स्वचालित बैकअप सहेजा गया।',
      restoreWarning: 'पुनर्स्थापना केवल इस वर्कस्पेस के रिकॉर्ड बदलती है। अन्य व्यवसाय कभी प्रभावित नहीं होते।',
      recentBackups: 'स्वचालित सर्वर बैकअप',
      noBackups: 'अभी कोई स्वचालित बैकअप दर्ज नहीं है।',
      localStorageNotice: 'डेटा स्थानीय JSON सर्वर फ़ाइल (.data/store.json) में संग्रहीत है, जो विकास या एकल-सर्वर उपयोग के लिए उपयुक्त है।',
    },
    pwa: {
      installApp: 'ऐप इंस्टॉल करें',
      installHintIos: 'इंस्टॉल करने के लिए Share दबाकर "Add to Home Screen" चुनें।',
      offlineBanner: 'आप ऑफ़लाइन हैं। भुगतान और बदलाव के लिए इंटरनेट कनेक्शन आवश्यक है।',
    },
  },
};

export function getTranslation(lang: Language): TranslationDict {
  return TRANSLATIONS[lang] || TRANSLATIONS.en;
}
