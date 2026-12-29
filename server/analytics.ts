import {
  endOfMonth,
  endOfWeek,
  endOfYear,
  format,
  parseISO,
  startOfDay,
  startOfMonth,
  startOfWeek,
  startOfYear,
  subMonths,
} from 'date-fns';
import type { DashboardAnalytics } from '../src/types';
import { roundMoney, type StoreSchema } from './store';

export function resolveDateRange(
  range: string,
  customStart?: string,
  customEnd?: string
): { start: Date; end: Date; startDate: string; endDate: string } {
  const now = new Date();
  let start: Date;
  let end: Date = now;

  switch (range) {
    case 'today':
      start = startOfDay(now);
      end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
      break;
    case 'week':
      start = startOfWeek(now, { weekStartsOn: 1 });
      end = endOfWeek(now, { weekStartsOn: 1 });
      break;
    case 'last_month': {
      const prev = subMonths(now, 1);
      start = startOfMonth(prev);
      end = endOfMonth(prev);
      break;
    }
    case 'year':
      start = startOfYear(now);
      end = endOfYear(now);
      break;
    case 'all':
      start = new Date(2000, 0, 1);
      end = endOfYear(now);
      break;
    case 'custom':
      start = customStart ? parseISO(customStart) : startOfMonth(now);
      end = customEnd ? new Date(`${customEnd}T23:59:59.999Z`) : now;
      if (Number.isNaN(start.getTime())) start = startOfMonth(now);
      if (Number.isNaN(end.getTime())) end = now;
      if (start > end) {
        const tmp = start;
        start = end;
        end = tmp;
      }
      break;
    case 'month':
    default:
      start = startOfMonth(now);
      end = endOfMonth(now);
      break;
  }

  return {
    start,
    end,
    startDate: format(start, 'yyyy-MM-dd'),
    endDate: format(end, 'yyyy-MM-dd'),
  };
}

function inRange(dateStr: string, start: Date, end: Date): boolean {
  if (!dateStr) return false;
  const d = new Date(dateStr.length === 10 ? `${dateStr}T12:00:00Z` : dateStr);
  if (Number.isNaN(d.getTime())) return false;
  return d >= start && d <= end;
}

export function computeBusinessAnalytics(
  store: StoreSchema,
  businessId: string,
  range = 'month',
  customStart?: string,
  customEnd?: string
): DashboardAnalytics {
  const { start, end, startDate, endDate } = resolveDateRange(range, customStart, customEnd);

  const customers = store.customers.filter((c) => c.businessId === businessId);
  const products = store.products.filter((p) => p.businessId === businessId);
  const allInvoices = store.invoices.filter((i) => i.businessId === businessId);
  const activeInvoiceIds = new Set(
    allInvoices.filter((i) => i.status !== 'draft' && i.status !== 'cancelled').map((i) => i.id)
  );
  const allPayments = store.payments.filter((p) => p.businessId === businessId && activeInvoiceIds.has(p.invoiceId));
  const allExpenses = store.expenses.filter((e) => e.businessId === businessId);

  const finalizedInvoices = allInvoices.filter((i) => i.status !== 'draft' && i.status !== 'cancelled');
  const rangeInvoices = finalizedInvoices.filter((i) => inRange(i.invoiceDate, start, end));
  const rangePayments = allPayments.filter((p) => inRange(p.paymentDate, start, end));
  const rangeExpenseRecords = allExpenses.filter((e) => inRange(e.transactionDate, start, end));

  const totalInvoicedSales = roundMoney(rangeInvoices.reduce((acc, inv) => acc + inv.total, 0));
  const collectedRevenue = roundMoney(rangePayments.reduce((acc, pay) => acc + pay.amount, 0));
  const additionalIncome = roundMoney(
    rangeExpenseRecords.filter((e) => e.recordType === 'income').reduce((acc, e) => acc + e.amount, 0)
  );
  const totalExpenses = roundMoney(
    rangeExpenseRecords.filter((e) => e.recordType === 'expense').reduce((acc, e) => acc + e.amount, 0)
  );
  // Accounting definition: Collected cash revenue + non-invoice income - expenses
  const estimatedProfit = roundMoney(collectedRevenue + additionalIncome - totalExpenses);

  const pendingPayments = roundMoney(
    finalizedInvoices.reduce((acc, inv) => acc + Math.max(0, inv.balanceDue), 0)
  );
  const todayStr = format(new Date(), 'yyyy-MM-dd');
  const overdueCount = finalizedInvoices.filter(
    (inv) => inv.balanceDue > 0 && inv.dueDate && inv.dueDate < todayStr
  ).length;

  const lowStockItems = products.filter((p) => p.stockQuantity <= p.minStockLevel);
  const inventoryValuation = roundMoney(
    products.reduce((acc, p) => acc + Math.max(0, p.stockQuantity) * p.purchasePrice, 0)
  );

  // Build 6-month trend window ending at current month
  const now = new Date();
  const monthlySeries: DashboardAnalytics['monthlySeries'] = [];
  for (let i = 5; i >= 0; i--) {
    const mDate = subMonths(now, i);
    const mStart = startOfMonth(mDate);
    const mEnd = endOfMonth(mDate);
    const mLabel = format(mDate, 'MMM yy');
    const invoiced = roundMoney(
      finalizedInvoices.filter((inv) => inRange(inv.invoiceDate, mStart, mEnd)).reduce((a, b) => a + b.total, 0)
    );
    const collected = roundMoney(
      allPayments.filter((pay) => inRange(pay.paymentDate, mStart, mEnd)).reduce((a, b) => a + b.amount, 0)
    );
    const otherInc = roundMoney(
      allExpenses
        .filter((e) => e.recordType === 'income' && inRange(e.transactionDate, mStart, mEnd))
        .reduce((a, b) => a + b.amount, 0)
    );
    const exp = roundMoney(
      allExpenses
        .filter((e) => e.recordType === 'expense' && inRange(e.transactionDate, mStart, mEnd))
        .reduce((a, b) => a + b.amount, 0)
    );
    monthlySeries.push({
      month: mLabel,
      invoiced,
      collected,
      expenses: exp,
      profit: roundMoney(collected + otherInc - exp),
    });
  }

  // Expense categories in selected range
  const expMap = new Map<string, number>();
  for (const e of rangeExpenseRecords) {
    if (e.recordType !== 'expense') continue;
    expMap.set(e.category, roundMoney((expMap.get(e.category) || 0) + e.amount));
  }
  const expenseByCategory = Array.from(expMap.entries())
    .map(([category, amount]) => ({ category, amount }))
    .sort((a, b) => b.amount - a.amount);

  // Product sales map in selected range (avoiding double counting by scanning finalized invoice items once)
  const productLookup = new Map(products.map((p) => [p.id, p]));
  const salesMap = new Map<string, { name: string; category: string; quantitySold: number; revenue: number }>();
  const categoryMap = new Map<string, number>();

  for (const inv of rangeInvoices) {
    for (const item of inv.items) {
      const key = item.productId || `custom:${item.name.toLowerCase()}`;
      const matchedProduct = item.productId ? productLookup.get(item.productId) : undefined;
      const cat = matchedProduct?.category || 'Custom / Service';
      const existing = salesMap.get(key) || {
        name: matchedProduct?.name || item.name,
        category: cat,
        quantitySold: 0,
        revenue: 0,
      };
      existing.quantitySold += item.quantity;
      existing.revenue = roundMoney(existing.revenue + item.lineTotal);
      salesMap.set(key, existing);
      categoryMap.set(cat, roundMoney((categoryMap.get(cat) || 0) + item.lineTotal));
    }
  }

  const topProducts = Array.from(salesMap.entries())
    .map(([productId, v]) => ({ productId, ...v }))
    .sort((a, b) => b.revenue - a.revenue)
    .slice(0, 8);

  const slowProducts = products
    .map((p) => {
      const sold = salesMap.get(p.id)?.quantitySold || 0;
      return {
        productId: p.id,
        name: p.name,
        category: p.category,
        stockQuantity: p.stockQuantity,
        quantitySold: sold,
        valuation: roundMoney(Math.max(0, p.stockQuantity) * p.purchasePrice),
      };
    })
    .sort((a, b) => a.quantitySold - b.quantitySold || b.valuation - a.valuation)
    .slice(0, 6);

  const categorySales = Array.from(categoryMap.entries())
    .map(([category, revenue]) => ({ category, revenue }))
    .sort((a, b) => b.revenue - a.revenue);

  // Customer growth over last 6 months
  const customerGrowth: DashboardAnalytics['customerGrowth'] = [];
  for (let i = 5; i >= 0; i--) {
    const mDate = subMonths(now, i);
    const mStart = startOfMonth(mDate);
    const mEnd = endOfMonth(mDate);
    const mLabel = format(mDate, 'MMM yy');
    const newCustomers = customers.filter((c) => inRange(c.createdAt, mStart, mEnd)).length;
    const totalCustomers = customers.filter((c) => new Date(c.createdAt) <= mEnd).length;
    customerGrowth.push({ month: mLabel, newCustomers, totalCustomers });
  }

  return {
    range,
    startDate,
    endDate,
    kpis: {
      totalInvoicedSales,
      collectedRevenue,
      additionalIncome,
      totalExpenses,
      estimatedProfit,
      totalCustomers: customers.length,
      totalProducts: products.length,
      pendingPayments,
      lowStockAlerts: lowStockItems.length,
      inventoryValuation,
      invoiceCount: rangeInvoices.length,
      overdueCount,
    },
    monthlySeries,
    expenseByCategory,
    topProducts,
    slowProducts,
    categorySales,
    customerGrowth,
    lowStockItems,
  };
}
