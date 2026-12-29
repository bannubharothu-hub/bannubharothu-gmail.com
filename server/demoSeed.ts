import { format, subDays, subMonths } from 'date-fns';
import {
  appendAudit,
  appendNotification,
  generateId,
  nowIso,
  recomputeCustomerStats,
  roundMoney,
  type StoreSchema,
} from './store';
import type { Invoice, InvoiceItem } from '../src/types';

export function seedDemoWorkspace(store: StoreSchema, businessId: string, actorId: string): { seeded: boolean; message: string } {
  const business = store.businesses.find((b) => b.id === businessId);
  if (!business) return { seeded: false, message: 'Business not found' };

  const existingProducts = store.products.filter((p) => p.businessId === businessId).length;
  const existingInvoices = store.invoices.filter((i) => i.businessId === businessId).length;
  if (existingProducts > 0 || existingInvoices > 0 || business.demoModeActive) {
    return {
      seeded: false,
      message: 'Demo data can only be loaded into an empty workspace.',
    };
  }

  const now = new Date();
  const createdCustomers = [
    { name: 'Rao Textiles & Silks', email: 'accounts@raotextiles.example', phone: '+91 98480 11223', address: 'MG Road, Vijayawada', category: 'wholesale' as const },
    { name: 'Kavitha Organics', email: 'kavitha@organics.example', phone: '+91 98490 33445', address: 'Banjara Hills, Hyderabad', category: 'vip' as const },
    { name: 'Arjun Stationery Hub', email: 'arjun@stationery.example', phone: '+91 97012 55667', address: 'MVP Colony, Visakhapatnam', category: 'regular' as const },
    { name: 'Meera Home Decor', email: 'meera@homedecor.example', phone: '+91 99890 77889', address: 'Indiranagar, Bengaluru', category: 'retail' as const },
  ].map((c, idx) => {
    const rec = {
      id: generateId('cus'),
      businessId,
      ...c,
      notes: 'Demo workspace sample customer',
      followUpDate: idx === 0 ? format(subDays(now, -3), 'yyyy-MM-dd') : '',
      totalPurchases: 0,
      totalPayments: 0,
      outstandingAmount: 0,
      invoiceCount: 0,
      createdBy: actorId,
      createdAt: subMonths(now, 3 - Math.min(idx, 2)).toISOString(),
      updatedAt: nowIso(),
    };
    store.customers.push(rec);
    return rec;
  });

  const createdProducts = [
    { name: 'Cotton Handloom Kurta Set', category: 'Apparel', sku: 'SKU-KRT-101', purchasePrice: 680, sellingPrice: 1299, stockQuantity: 32, minStockLevel: 10, unit: 'pcs', supplierName: 'Guntur Weavers Co-op' },
    { name: 'Artisan Brass Desk Lamp', category: 'Home Goods', sku: 'SKU-LMP-204', purchasePrice: 1150, sellingPrice: 2450, stockQuantity: 4, minStockLevel: 8, unit: 'pcs', supplierName: 'Moradabad Craft Exports' },
    { name: 'Organic Filter Coffee 500g', category: 'Grocery', sku: 'SKU-COF-309', purchasePrice: 210, sellingPrice: 420, stockQuantity: 54, minStockLevel: 15, unit: 'pack', supplierName: 'Araku Valley Farms' },
    { name: 'Recycled Notebook Bundle', category: 'Stationery', sku: 'SKU-NTB-412', purchasePrice: 140, sellingPrice: 290, stockQuantity: 6, minStockLevel: 12, unit: 'set', supplierName: 'EcoPaper Mills' },
    { name: 'Sandalwood Aroma Gift Box', category: 'Wellness', sku: 'SKU-SND-515', purchasePrice: 380, sellingPrice: 850, stockQuantity: 22, minStockLevel: 8, unit: 'box', supplierName: 'Mysore Essentials' },
  ].map((p) => {
    const rec = {
      id: generateId('prd'),
      businessId,
      ...p,
      barcode: `890${Math.floor(100000000 + Math.random() * 899999999)}`,
      supplierContact: '+91 90000 00000',
      imageUrl: '',
      description: 'Sample item created by explicit Demo Mode.',
      createdBy: actorId,
      createdAt: subMonths(now, 4).toISOString(),
      updatedAt: nowIso(),
    };
    store.products.push(rec);
    store.inventoryTransactions.push({
      id: generateId('itx'),
      businessId,
      productId: rec.id,
      productName: rec.name,
      type: 'stock_in',
      quantity: rec.stockQuantity + 10,
      previousStock: 0,
      newStock: rec.stockQuantity + 10,
      referenceId: 'DEMO-INIT',
      referenceLabel: 'Demo Opening Stock',
      notes: 'Initial opening stock for Demo Mode',
      createdBy: actorId,
      createdAt: subMonths(now, 4).toISOString(),
    });
    return rec;
  });

  const makeItem = (p: (typeof createdProducts)[number], qty: number, taxRate: number): InvoiceItem => {
    const lineSubtotal = roundMoney(p.sellingPrice * qty);
    const lineTax = roundMoney(lineSubtotal * (taxRate / 100));
    return {
      id: generateId('itm'),
      productId: p.id,
      name: p.name,
      description: p.category,
      quantity: qty,
      unitPrice: p.sellingPrice,
      discountPercent: 0,
      taxRate,
      lineSubtotal,
      lineTax,
      lineTotal: roundMoney(lineSubtotal + lineTax),
    };
  };

  const taxRate = business.taxSettings.taxEnabled ? business.taxSettings.taxRate : 18;
  const invConfigs = [
    { cIdx: 0, items: [makeItem(createdProducts[0], 14, taxRate), makeItem(createdProducts[4], 6, taxRate)], daysAgo: 45, paidRatio: 1 },
    { cIdx: 1, items: [makeItem(createdProducts[2], 25, taxRate), makeItem(createdProducts[1], 5, taxRate)], daysAgo: 28, paidRatio: 1 },
    { cIdx: 2, items: [makeItem(createdProducts[3], 20, taxRate)], daysAgo: 16, paidRatio: 0.5 },
    { cIdx: 3, items: [makeItem(createdProducts[1], 4, taxRate), makeItem(createdProducts[4], 8, taxRate)], daysAgo: 6, paidRatio: 0 },
  ];

  invConfigs.forEach((cfg, idx) => {
    const customer = createdCustomers[cfg.cIdx];
    const subtotal = roundMoney(cfg.items.reduce((a, b) => a + b.lineSubtotal, 0));
    const taxTotal = roundMoney(cfg.items.reduce((a, b) => a + b.lineTax, 0));
    const total = roundMoney(subtotal + taxTotal);
    const amountPaid = roundMoney(total * cfg.paidRatio);
    const balanceDue = roundMoney(total - amountPaid);
    const invoiceDate = format(subDays(now, cfg.daysAgo), 'yyyy-MM-dd');
    const dueDate = format(subDays(now, cfg.daysAgo - 10), 'yyyy-MM-dd');
    const status: Invoice['status'] =
      balanceDue === 0 ? 'paid' : amountPaid > 0 ? 'partial' : dueDate < format(now, 'yyyy-MM-dd') ? 'overdue' : 'sent';

    const inv: Invoice = {
      id: generateId('inv'),
      businessId,
      invoiceNumber: `${business.taxSettings.invoicePrefix || 'INV'}-2026-000${idx + 1}`,
      invoiceDate,
      dueDate,
      customerId: customer.id,
      customerName: customer.name,
      customerEmail: customer.email,
      customerPhone: customer.phone,
      customerAddress: customer.address,
      items: cfg.items,
      subtotal,
      discountTotal: 0,
      taxTotal,
      cgst: roundMoney(taxTotal / 2),
      sgst: roundMoney(taxTotal - roundMoney(taxTotal / 2)),
      total,
      amountPaid,
      balanceDue,
      status,
      inventoryDeducted: true,
      deductedItems: cfg.items.map((it) => ({ productId: it.productId!, quantity: it.quantity })),
      notes: 'Sample invoice created via Demo Mode.',
      terms: 'Payment due within 10 days.',
      createdBy: actorId,
      createdAt: subDays(now, cfg.daysAgo).toISOString(),
      updatedAt: nowIso(),
    };
    store.invoices.push(inv);

    if (amountPaid > 0) {
      store.payments.push({
        id: generateId('pay'),
        businessId,
        invoiceId: inv.id,
        invoiceNumber: inv.invoiceNumber,
        customerId: customer.id,
        customerName: customer.name,
        amount: amountPaid,
        method: idx % 2 === 0 ? 'bank_transfer' : 'upi',
        reference: `DEMO-TXN-${100 + idx}`,
        notes: 'Demo payment record',
        paymentDate: format(subDays(now, Math.max(0, cfg.daysAgo - 2)), 'yyyy-MM-dd'),
        createdBy: actorId,
        createdAt: subDays(now, Math.max(0, cfg.daysAgo - 2)).toISOString(),
      });
    }
  });

  createdCustomers.forEach((c) => recomputeCustomerStats(store, businessId, c.id));

  const sampleExpenses = [
    { title: 'Shop Rent — Current Month', category: 'Rent', amount: 18500, daysAgo: 18, method: 'bank_transfer' as const },
    { title: 'Staff Salaries', category: 'Salaries', amount: 24000, daysAgo: 12, method: 'bank_transfer' as const },
    { title: 'Electricity & Internet Utility', category: 'Electricity', amount: 3450, daysAgo: 9, method: 'upi' as const },
    { title: 'Packaging & Local Delivery', category: 'Transportation', amount: 2200, daysAgo: 5, method: 'cash' as const },
    { title: 'Festival Social Promotion', category: 'Marketing', amount: 4500, daysAgo: 38, method: 'card' as const },
  ];
  sampleExpenses.forEach((e) => {
    store.expenses.push({
      id: generateId('exp'),
      businessId,
      recordType: 'expense',
      title: e.title,
      category: e.category,
      amount: e.amount,
      transactionDate: format(subDays(now, e.daysAgo), 'yyyy-MM-dd'),
      paymentMethod: e.method,
      notes: 'Demo expense entry',
      receiptName: '',
      createdBy: actorId,
      createdAt: subDays(now, e.daysAgo).toISOString(),
      updatedAt: nowIso(),
    });
  });

  const sampleFeedback = [
    { customerName: 'Srinivas', productOrService: 'Organic Filter Coffee 500g', rating: 5, comment: 'Rich aroma and very fast delivery. Packaging kept it completely fresh.' },
    { customerName: 'Priya', productOrService: 'Cotton Handloom Kurta Set', rating: 4, comment: 'Fabric quality is great and breathable, though I wish more sizes were in stock.' },
    { customerName: 'Mahesh', productOrService: 'Artisan Brass Desk Lamp', rating: 2, comment: 'Design looks lovely, but delivery took 4 extra days and the box corner was slightly dented.' },
    { customerName: 'Ananya', productOrService: 'Sandalwood Aroma Gift Box', rating: 5, comment: 'Perfect festive gift box. Customers at my studio loved the subtle fragrance.' },
  ];
  sampleFeedback.forEach((f, idx) => {
    store.feedback.push({
      id: generateId('fbk'),
      businessId,
      customerName: f.customerName,
      productOrService: f.productOrService,
      rating: f.rating,
      source: 'manual',
      comment: f.comment,
      sentiment: null,
      submittedAt: format(subDays(now, idx * 4 + 2), 'yyyy-MM-dd'),
      createdBy: actorId,
      createdAt: subDays(now, idx * 4 + 2).toISOString(),
    });
  });

  business.demoModeActive = true;
  business.updatedAt = nowIso();

  appendNotification(
    store,
    businessId,
    'system',
    'Demo workspace loaded',
    'Sample customers, products, invoices, expenses, and feedback have been added for testing.',
    '/dashboard'
  );
  appendNotification(
    store,
    businessId,
    'low_stock',
    'Low stock alert',
    'Artisan Brass Desk Lamp (4 left) and Recycled Notebook Bundle (6 left) are below minimum levels.',
    '/inventory'
  );
  appendAudit(store, businessId, actorId, 'demo.seed', 'business', businessId, 'Loaded labeled demo workspace data');

  return { seeded: true, message: 'Demo workspace data loaded successfully.' };
}
