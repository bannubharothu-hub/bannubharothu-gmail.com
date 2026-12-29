import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { BusinessPlan, BusinessProfile, CurrencyCode, DashboardAnalytics, Invoice } from '../types';

const CURRENCY_LOCALE: Record<CurrencyCode, string> = {
  INR: 'en-IN',
  USD: 'en-US',
  EUR: 'de-DE',
  GBP: 'en-GB',
  AED: 'en-AE',
};

export function formatCurrency(amount: number, currency: CurrencyCode = 'INR'): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  try {
    return new Intl.NumberFormat(CURRENCY_LOCALE[currency] || 'en-IN', {
      style: 'currency',
      currency,
      maximumFractionDigits: 2,
    }).format(safe);
  } catch {
    return `${currency} ${safe.toFixed(2)}`;
  }
}

export function formatCompactCurrency(amount: number, currency: CurrencyCode = 'INR'): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const symbol = currency === 'INR' ? '₹' : currency === 'USD' ? '$' : currency === 'EUR' ? '€' : currency === 'GBP' ? '£' : `${currency} `;
  if (Math.abs(safe) >= 10000000) return `${symbol}${(safe / 10000000).toFixed(1)}Cr`;
  if (Math.abs(safe) >= 100000) return `${symbol}${(safe / 100000).toFixed(1)}L`;
  if (Math.abs(safe) >= 1000) return `${symbol}${(safe / 1000).toFixed(1)}K`;
  return `${symbol}${safe.toFixed(0)}`;
}

export function formatDate(dateStr: string): string {
  if (!dateStr) return '—';
  const d = new Date(dateStr.length === 10 ? `${dateStr}T12:00:00` : dateStr);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function escapeCsvCell(val: string | number | null | undefined): string {
  let str = String(val ?? '');
  if (typeof val !== 'number' && /^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportRowsToCsv(filename: string, headers: string[], rows: Array<Array<string | number | null | undefined>>): void {
  const csv = [headers.map(escapeCsvCell).join(','), ...rows.map((r) => r.map(escapeCsvCell).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function downloadInvoicePdf(invoice: Invoice, business: BusinessProfile): void {
  const doc = new jsPDF();
  const currencyLabel = business.currency === 'INR' ? 'INR ' : `${business.currency} `;
  const fmt = (n: number) => `${currencyLabel}${n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  doc.setFillColor(16, 18, 27);
  doc.rect(0, 0, 210, 38, 'F');

  doc.setTextColor(245, 246, 250);
  doc.setFontSize(18);
  doc.setFont('helvetica', 'bold');
  doc.text(business.businessName || 'One Vision Business', 14, 18);

  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(163, 168, 184);
  const contactLine = [business.address, business.city, business.state, business.phone].filter(Boolean).join(' · ');
  if (contactLine) doc.text(contactLine, 14, 25);
  if (business.taxSettings.gstNumber) {
    doc.text(`${business.taxSettings.taxName || 'GST'}: ${business.taxSettings.gstNumber}`, 14, 31);
  }

  doc.setTextColor(118, 102, 245);
  doc.setFontSize(14);
  doc.setFont('helvetica', 'bold');
  doc.text('TAX INVOICE', 196, 18, { align: 'right' });
  doc.setTextColor(245, 246, 250);
  doc.setFontSize(10);
  doc.text(invoice.invoiceNumber, 196, 25, { align: 'right' });
  doc.setFontSize(9);
  doc.setTextColor(163, 168, 184);
  doc.text(`Status: ${invoice.status.toUpperCase()}`, 196, 31, { align: 'right' });

  doc.setTextColor(20, 22, 30);
  doc.setFontSize(10);
  doc.setFont('helvetica', 'bold');
  doc.text('Bill To:', 14, 50);
  doc.setFont('helvetica', 'normal');
  doc.text(invoice.customerName, 14, 56);
  if (invoice.customerAddress) doc.text(invoice.customerAddress, 14, 62);
  if (invoice.customerPhone) doc.text(`Phone: ${invoice.customerPhone}`, 14, 68);
  if (invoice.customerEmail) doc.text(`Email: ${invoice.customerEmail}`, 14, 74);

  doc.setFont('helvetica', 'bold');
  doc.text('Invoice Date:', 140, 56);
  doc.text('Due Date:', 140, 62);
  doc.setFont('helvetica', 'normal');
  doc.text(formatDate(invoice.invoiceDate), 196, 56, { align: 'right' });
  doc.text(formatDate(invoice.dueDate), 196, 62, { align: 'right' });

  autoTable(doc, {
    startY: 84,
    head: [['Item', 'Qty', 'Rate', 'Disc %', 'Tax %', 'Total']],
    body: invoice.items.map((item) => [
      item.name + (item.description ? `\n${item.description}` : ''),
      item.quantity,
      fmt(item.unitPrice),
      `${item.discountPercent}%`,
      `${item.taxRate}%`,
      fmt(item.lineTotal),
    ]),
    headStyles: { fillColor: [118, 102, 245], textColor: 255, fontSize: 9 },
    bodyStyles: { fontSize: 9, textColor: [30, 32, 40] },
    columnStyles: {
      1: { halign: 'right' },
      2: { halign: 'right' },
      3: { halign: 'right' },
      4: { halign: 'right' },
      5: { halign: 'right' },
    },
  });

  const finalY = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || 140;
  const xLabel = 132;
  const xVal = 196;
  let y = finalY + 12;

  doc.setFontSize(9.5);
  const addRow = (label: string, value: string, bold = false) => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.text(label, xLabel, y);
    doc.text(value, xVal, y, { align: 'right' });
    y += 6.5;
  };
  addRow('Subtotal', fmt(invoice.subtotal));
  if (invoice.discountTotal > 0) addRow('Discount', `- ${fmt(invoice.discountTotal)}`);
  if (business.currency === 'INR' && business.taxSettings.taxName === 'GST' && invoice.taxTotal > 0) {
    addRow(`CGST`, fmt(invoice.cgst));
    addRow(`SGST`, fmt(invoice.sgst));
  } else if (invoice.taxTotal > 0) {
    addRow(business.taxSettings.taxName || 'Tax', fmt(invoice.taxTotal));
  }
  doc.setDrawColor(200, 200, 210);
  doc.line(xLabel, y - 3, xVal, y - 3);
  addRow('Total', fmt(invoice.total), true);
  addRow('Amount Paid', fmt(invoice.amountPaid));
  addRow('Balance Due', fmt(invoice.balanceDue), true);

  if (invoice.notes || invoice.terms) {
    const ny = Math.max(finalY + 12, y + 6);
    doc.setFontSize(8.5);
    doc.setTextColor(90, 96, 112);
    if (invoice.notes) {
      doc.setFont('helvetica', 'bold');
      doc.text('Notes:', 14, ny);
      doc.setFont('helvetica', 'normal');
      doc.text(doc.splitTextToSize(invoice.notes, 110), 14, ny + 5);
    }
    if (invoice.terms) {
      doc.setFont('helvetica', 'bold');
      doc.text('Terms:', 14, ny + 18);
      doc.setFont('helvetica', 'normal');
      doc.text(doc.splitTextToSize(invoice.terms, 110), 14, ny + 23);
    }
  }

  doc.setFontSize(8);
  doc.setTextColor(130, 136, 152);
  doc.text('Generated by One Vision. Multiple Innovations.', 105, 286, { align: 'center' });
  doc.save(`${invoice.invoiceNumber}.pdf`);
}

export function downloadBusinessPlanPdf(plan: BusinessPlan): void {
  const doc = new jsPDF();
  doc.setFillColor(16, 18, 27);
  doc.rect(0, 0, 210, 36, 'F');
  doc.setTextColor(245, 246, 250);
  doc.setFontSize(18);
  doc.setFont('helvetica', 'bold');
  doc.text(plan.businessName, 14, 17);
  doc.setFontSize(10);
  doc.setTextColor(163, 168, 184);
  doc.text(`Business Plan · ${plan.category} · ${plan.location}`, 14, 25);
  doc.setFontSize(8.5);
  doc.text('Note: AI-generated planning assumptions are clearly marked.', 14, 31);

  let y = 48;
  for (const sec of plan.sections) {
    if (y > 260) {
      doc.addPage();
      y = 20;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(118, 102, 245);
    doc.text(`${sec.title}${sec.isAssumption ? ' (Assumption)' : ''}`, 14, y);
    y += 6;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(35, 38, 48);
    const lines = doc.splitTextToSize(sec.content || '', 182);
    for (const line of lines) {
      if (y > 278) {
        doc.addPage();
        y = 20;
      }
      doc.text(line, 14, y);
      y += 5;
    }
    y += 6;
  }

  doc.save(`${plan.businessName.replace(/\s+/g, '_')}_Business_Plan.pdf`);
}

export function downloadAnalyticsPdf(analytics: DashboardAnalytics, business: BusinessProfile): void {
  const doc = new jsPDF();
  const fmt = (n: number) => `${business.currency} ${n.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
  doc.setFillColor(16, 18, 27);
  doc.rect(0, 0, 210, 32, 'F');
  doc.setTextColor(245, 246, 250);
  doc.setFontSize(16);
  doc.setFont('helvetica', 'bold');
  doc.text(`${business.businessName} — Business Analytics Report`, 14, 15);
  doc.setFontSize(9);
  doc.setTextColor(163, 168, 184);
  doc.text(`Period: ${analytics.startDate} to ${analytics.endDate}`, 14, 24);

  autoTable(doc, {
    startY: 42,
    head: [['Metric', 'Value']],
    body: [
      ['Total Invoiced Sales', fmt(analytics.kpis.totalInvoicedSales)],
      ['Collected Cash Revenue', fmt(analytics.kpis.collectedRevenue)],
      ['Additional Income', fmt(analytics.kpis.additionalIncome)],
      ['Total Expenses', fmt(analytics.kpis.totalExpenses)],
      ['Estimated Profit (Collected + Other Income - Expenses)', fmt(analytics.kpis.estimatedProfit)],
      ['Pending Payments', fmt(analytics.kpis.pendingPayments)],
      ['Total Customers', String(analytics.kpis.totalCustomers)],
      ['Total Products', String(analytics.kpis.totalProducts)],
      ['Inventory Valuation (at Cost)', fmt(analytics.kpis.inventoryValuation)],
    ],
    headStyles: { fillColor: [118, 102, 245] },
  });

  if (analytics.topProducts.length > 0) {
    const startY = ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || 120) + 12;
    autoTable(doc, {
      startY,
      head: [['Top Product', 'Category', 'Qty Sold', 'Revenue']],
      body: analytics.topProducts.map((p) => [p.name, p.category, String(p.quantitySold), fmt(p.revenue)]),
      headStyles: { fillColor: [59, 130, 246] },
    });
  }

  doc.save(`${business.businessName.replace(/\s+/g, '_')}_Analytics_${analytics.endDate}.pdf`);
}
