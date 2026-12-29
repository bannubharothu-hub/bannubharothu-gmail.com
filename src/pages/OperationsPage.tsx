import React, { useEffect, useState } from 'react';
import { Building2, Download } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { useApp } from '../context/AppContext';
import { escapeCsvCell, formatCurrency } from '../lib/format';
import type { Customer, Invoice, Product } from '../types';
import type {
  BranchRecord,
  EmployeeRecord,
  InvoiceAdjustmentNote,
  PurchaseOrder,
  RecurringInvoiceRule,
  StaffRole,
  SupplierRecord,
} from '../platformTypes';

type TabKey = 'branches' | 'team' | 'suppliers' | 'purchases' | 'recurring' | 'reports';

interface AccountingReport {
  salesSubtotal: number;
  totalSales: number;
  outputTax: number;
  outputCgst: number;
  outputSgst: number;
  totalPurchases: number;
  inputTax: number;
  netGstPayable: number;
  creditNotesTotal: number;
  debitNotesTotal: number;
  totalExpenses: number;
  additionalIncome: number;
  estimatedNetProfit: number;
  invoiceCount: number;
  purchaseCount: number;
}

export function OperationsPage() {
  const { business } = useApp();
  const currency = business?.currency || 'INR';
  const [tab, setTab] = useState<TabKey>('branches');
  const [msg, setMsg] = useState('');

  const [branches, setBranches] = useState<BranchRecord[]>([]);
  const [employees, setEmployees] = useState<EmployeeRecord[]>([]);
  const [suppliers, setSuppliers] = useState<SupplierRecord[]>([]);
  const [purchases, setPurchases] = useState<PurchaseOrder[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [recurring, setRecurring] = useState<RecurringInvoiceRule[]>([]);
  const [notes, setNotes] = useState<InvoiceAdjustmentNote[]>([]);
  const [report, setReport] = useState<AccountingReport | null>(null);

  const [branchForm, setBranchForm] = useState({ name: '', code: '', city: '', managerName: '' });
  const [empForm, setEmpForm] = useState({ name: '', email: '', role: 'sales_staff' as StaffRole, branchId: '' });
  const [supForm, setSupForm] = useState({ name: '', phone: '', gstNumber: '' });
  const [poForm, setPoForm] = useState({ supplierId: '', productId: '', qty: '10', cost: '100', taxRate: '18' });
  const [recForm, setRecForm] = useState({ customerId: '', templateName: '', frequency: 'monthly' as RecurringInvoiceRule['frequency'], amount: '1000' });
  const [noteForm, setNoteForm] = useState({ invoiceId: '', noteType: 'credit_note' as 'credit_note' | 'debit_note', amount: '100', reason: '' });

  const loadAll = async () => {
    const [br, em, su, po, pr, cu, inv, re, nt, rp] = await Promise.all([
      apiRequest<BranchRecord[]>('/api/branches'),
      apiRequest<EmployeeRecord[]>('/api/employees'),
      apiRequest<SupplierRecord[]>('/api/suppliers'),
      apiRequest<PurchaseOrder[]>('/api/purchases'),
      apiRequest<Product[]>('/api/products'),
      apiRequest<Customer[]>('/api/customers'),
      apiRequest<Invoice[]>('/api/invoices'),
      apiRequest<RecurringInvoiceRule[]>('/api/recurring-invoices'),
      apiRequest<InvoiceAdjustmentNote[]>('/api/invoice-notes'),
      apiRequest<AccountingReport>('/api/reports/accounting'),
    ]);
    setBranches(br); setEmployees(em); setSuppliers(su); setPurchases(po);
    setProducts(pr); setCustomers(cu); setInvoices(inv); setRecurring(re);
    setNotes(nt); setReport(rp);
  };

  useEffect(() => { loadAll().catch((e) => setMsg(e instanceof Error ? e.message : 'Load failed')); }, []);

  const runAction = async (fn: () => Promise<unknown>, okText: string) => {
    setMsg('');
    try { await fn(); setMsg(okText); await loadAll(); }
    catch (e) { setMsg(e instanceof Error ? e.message : 'Action failed.'); }
  };

  const exportGstCsv = () => {
    if (!report) return;
    const rows = [
      ['Metric', 'Amount'],
      ['Total Sales', report.totalSales],
      ['Output GST', report.outputTax],
      ['Output CGST', report.outputCgst],
      ['Output SGST', report.outputSgst],
      ['Total Purchases', report.totalPurchases],
      ['Input GST Credit', report.inputTax],
      ['Net GST Payable', report.netGstPayable],
      ['Credit Notes', report.creditNotesTotal],
      ['Debit Notes', report.debitNotesTotal],
      ['Total Expenses', report.totalExpenses],
      ['Estimated Net Profit', report.estimatedNetProfit],
    ];
    const csv = rows.map((r) => r.map((c) => escapeCsvCell(c)).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = 'gst-accounting-report.csv'; a.click();
    URL.revokeObjectURL(url);
  };

  const tabs: Array<{ key: TabKey; label: string }> = [
    { key: 'branches', label: 'Branches' },
    { key: 'team', label: 'Team & RBAC' },
    { key: 'suppliers', label: 'Suppliers' },
    { key: 'purchases', label: 'Purchases' },
    { key: 'recurring', label: 'Recurring & Notes' },
    { key: 'reports', label: 'GST Reports' },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
          <Building2 className="w-6 h-6 text-[var(--accent-primary)]" />
          Advanced Operations
        </h1>
        <p className="text-sm text-[var(--text-secondary)] mt-1">
          Multi-branch setup, team RBAC, suppliers, purchase orders with atomic stock receiving, recurring invoices, credit/debit notes, and GST reporting.
        </p>
      </div>

      <div className="flex flex-wrap gap-2 border-b border-[var(--border-subtle)] pb-2">
        {tabs.map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => setTab(item.key)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium ${tab === item.key ? 'bg-[var(--accent-primary)] text-white' : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]'}`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {msg && <div className="p-3 rounded-lg text-xs border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60">{msg}</div>}

      {tab === 'branches' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <form onSubmit={(e) => { e.preventDefault(); runAction(() => apiRequest('/api/branches', { method: 'POST', body: JSON.stringify(branchForm) }), 'Branch created.'); setBranchForm({ name: '', code: '', city: '', managerName: '' }); }} className="surface-card rounded-xl p-5 space-y-3">
            <h2 className="text-sm font-semibold">Add Branch</h2>
            <input required value={branchForm.name} onChange={(e) => setBranchForm({ ...branchForm, name: e.target.value })} placeholder="Branch name" className="input-field w-full rounded-lg px-3 py-2 text-xs" />
            <input required value={branchForm.code} onChange={(e) => setBranchForm({ ...branchForm, code: e.target.value })} placeholder="Code (e.g. HYD2)" className="input-field w-full rounded-lg px-3 py-2 text-xs" />
            <input value={branchForm.city} onChange={(e) => setBranchForm({ ...branchForm, city: e.target.value })} placeholder="City" className="input-field w-full rounded-lg px-3 py-2 text-xs" />
            <input value={branchForm.managerName} onChange={(e) => setBranchForm({ ...branchForm, managerName: e.target.value })} placeholder="Manager name" className="input-field w-full rounded-lg px-3 py-2 text-xs" />
            <button type="submit" className="w-full py-2 rounded-lg text-xs font-semibold bg-[var(--accent-primary)] text-white">Create Branch</button>
          </form>
          <div className="lg:col-span-2 surface-card rounded-xl p-5 space-y-2">
            <h2 className="text-sm font-semibold mb-2">Active Branches ({branches.length})</h2>
            {branches.map((b) => (
              <div key={b.id} className="p-3 rounded-lg bg-[var(--bg-elevated)]/40 flex justify-between items-center text-xs">
                <div><div className="font-semibold">{b.name} <span className="font-mono text-[var(--text-muted)]">({b.code})</span></div><div className="text-[var(--text-muted)]">{b.city || 'No city'} · Manager: {b.managerName || 'Unassigned'}</div></div>
                <span className="uppercase text-emerald-400">{b.isDefault ? 'Default' : b.status}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'team' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <form onSubmit={(e) => { e.preventDefault(); runAction(() => apiRequest('/api/employees', { method: 'POST', body: JSON.stringify(empForm) }), 'Team member invited.'); setEmpForm({ name: '', email: '', role: 'sales_staff', branchId: '' }); }} className="surface-card rounded-xl p-5 space-y-3">
            <h2 className="text-sm font-semibold">Invite Team Member</h2>
            <input required value={empForm.name} onChange={(e) => setEmpForm({ ...empForm, name: e.target.value })} placeholder="Full name" className="input-field w-full rounded-lg px-3 py-2 text-xs" />
            <input required type="email" value={empForm.email} onChange={(e) => setEmpForm({ ...empForm, email: e.target.value })} placeholder="Email" className="input-field w-full rounded-lg px-3 py-2 text-xs" />
            <select value={empForm.role} onChange={(e) => setEmpForm({ ...empForm, role: e.target.value as StaffRole })} className="input-field w-full rounded-lg px-3 py-2 text-xs">
              {(['admin', 'manager', 'accountant', 'sales_staff', 'inventory_staff', 'viewer'] as StaffRole[]).map((r) => <option key={r} value={r}>{r.replace('_', ' ')}</option>)}
            </select>
            <button type="submit" className="w-full py-2 rounded-lg text-xs font-semibold bg-[var(--accent-primary)] text-white">Send Invite Record</button>
          </form>
          <div className="lg:col-span-2 surface-card rounded-xl p-5 space-y-2">
            <h2 className="text-sm font-semibold mb-2">Team Members ({employees.length})</h2>
            {employees.length === 0 ? <p className="text-xs text-[var(--text-muted)]">No staff invited yet.</p> : employees.map((emp) => (
              <div key={emp.id} className="p-3 rounded-lg bg-[var(--bg-elevated)]/40 flex justify-between items-center text-xs">
                <div><div className="font-semibold">{emp.name} ({emp.role})</div><div className="text-[var(--text-muted)]">{emp.email} · {emp.status}</div></div>
                {emp.status !== 'revoked' && (
                  <button type="button" onClick={() => runAction(() => apiRequest(`/api/employees/${emp.id}/revoke`, { method: 'POST' }), 'Access revoked.')} className="text-rose-400 hover:underline">Revoke</button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'suppliers' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <form onSubmit={(e) => { e.preventDefault(); runAction(() => apiRequest('/api/suppliers', { method: 'POST', body: JSON.stringify(supForm) }), 'Supplier added.'); setSupForm({ name: '', phone: '', gstNumber: '' }); }} className="surface-card rounded-xl p-5 space-y-3">
            <h2 className="text-sm font-semibold">Add Supplier</h2>
            <input required value={supForm.name} onChange={(e) => setSupForm({ ...supForm, name: e.target.value })} placeholder="Supplier name" className="input-field w-full rounded-lg px-3 py-2 text-xs" />
            <input value={supForm.phone} onChange={(e) => setSupForm({ ...supForm, phone: e.target.value })} placeholder="Phone" className="input-field w-full rounded-lg px-3 py-2 text-xs" />
            <input value={supForm.gstNumber} onChange={(e) => setSupForm({ ...supForm, gstNumber: e.target.value })} placeholder="GST Number" className="input-field w-full rounded-lg px-3 py-2 text-xs" />
            <button type="submit" className="w-full py-2 rounded-lg text-xs font-semibold bg-[var(--accent-primary)] text-white">Save Supplier</button>
          </form>
          <div className="lg:col-span-2 surface-card rounded-xl p-5 space-y-2">
            <h2 className="text-sm font-semibold mb-2">Suppliers ({suppliers.length})</h2>
            {suppliers.length === 0 ? <p className="text-xs text-[var(--text-muted)]">No suppliers added yet.</p> : suppliers.map((s) => (
              <div key={s.id} className="p-3 rounded-lg bg-[var(--bg-elevated)]/40 flex justify-between text-xs">
                <div><div className="font-semibold">{s.name}</div><div className="text-[var(--text-muted)]">GST: {s.gstNumber || 'N/A'} · {s.phone || 'No phone'}</div></div>
                <div className="text-right tabular-nums"><div>Purchased: {formatCurrency(s.totalPurchased, currency)}</div><div className="text-amber-300">Due: {formatCurrency(s.outstandingBalance, currency)}</div></div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'purchases' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <form onSubmit={(e) => {
            e.preventDefault();
            const prod = products.find((p) => p.id === poForm.productId);
            runAction(() => apiRequest('/api/purchases', {
              method: 'POST',
              body: JSON.stringify({
                supplierId: poForm.supplierId,
                purchaseDate: new Date().toISOString().slice(0, 10),
                items: [{ productId: prod?.id || null, name: prod?.name || 'Stock Item', quantity: Number(poForm.qty), unitCost: Number(poForm.cost), taxRate: Number(poForm.taxRate) }],
              }),
            }), 'Purchase order created.');
          }} className="surface-card rounded-xl p-5 space-y-3">
            <h2 className="text-sm font-semibold">New Purchase Order</h2>
            <select required value={poForm.supplierId} onChange={(e) => setPoForm({ ...poForm, supplierId: e.target.value })} className="input-field w-full rounded-lg px-3 py-2 text-xs">
              <option value="">Select supplier...</option>
              {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
            <select value={poForm.productId} onChange={(e) => setPoForm({ ...poForm, productId: e.target.value })} className="input-field w-full rounded-lg px-3 py-2 text-xs">
              <option value="">Optional product link...</option>
              {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
            <div className="grid grid-cols-3 gap-2">
              <input type="number" min="1" value={poForm.qty} onChange={(e) => setPoForm({ ...poForm, qty: e.target.value })} placeholder="Qty" className="input-field rounded-lg px-2 py-2 text-xs" />
              <input type="number" min="0" value={poForm.cost} onChange={(e) => setPoForm({ ...poForm, cost: e.target.value })} placeholder="Cost" className="input-field rounded-lg px-2 py-2 text-xs" />
              <input type="number" min="0" max="50" value={poForm.taxRate} onChange={(e) => setPoForm({ ...poForm, taxRate: e.target.value })} placeholder="GST%" className="input-field rounded-lg px-2 py-2 text-xs" />
            </div>
            <button type="submit" disabled={!poForm.supplierId} className="w-full py-2 rounded-lg text-xs font-semibold bg-[var(--accent-primary)] text-white disabled:opacity-40">Create PO</button>
          </form>
          <div className="lg:col-span-2 surface-card rounded-xl p-5 space-y-2">
            <h2 className="text-sm font-semibold mb-2">Purchase Orders ({purchases.length})</h2>
            {purchases.length === 0 ? <p className="text-xs text-[var(--text-muted)]">No purchase orders yet.</p> : purchases.map((po) => (
              <div key={po.id} className="p-3 rounded-lg bg-[var(--bg-elevated)]/40 flex flex-wrap justify-between items-center gap-2 text-xs">
                <div><div className="font-semibold">{po.purchaseNumber} — {po.supplierName}</div><div className="text-[var(--text-muted)]">{po.status.toUpperCase()} · Total: {formatCurrency(po.total, currency)} · Due: {formatCurrency(po.balanceDue, currency)}</div></div>
                <div className="flex gap-2">
                  {!po.inventoryUpdated && po.status === 'ordered' && (
                    <button type="button" onClick={() => runAction(() => apiRequest(`/api/purchases/${po.id}/receive`, { method: 'POST' }), 'Stock received atomically.')} className="px-2.5 py-1 rounded bg-emerald-600 text-white">Receive Stock</button>
                  )}
                  {po.balanceDue > 0 && po.status !== 'returned' && (
                    <button type="button" onClick={() => runAction(() => apiRequest(`/api/purchases/${po.id}/pay`, { method: 'POST', body: JSON.stringify({ amount: po.balanceDue, method: 'bank_transfer' }) }), 'Supplier paid.')} className="px-2.5 py-1 rounded bg-[var(--accent-primary)] text-white">Pay Due</button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'recurring' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <form onSubmit={(e) => {
            e.preventDefault();
            runAction(() => apiRequest('/api/recurring-invoices', {
              method: 'POST',
              body: JSON.stringify({
                customerId: recForm.customerId,
                templateName: recForm.templateName,
                frequency: recForm.frequency,
                nextRunDate: new Date().toISOString().slice(0, 10),
                items: [{ name: recForm.templateName, quantity: 1, unitPrice: Number(recForm.amount), taxRate: 18 }],
              }),
            }), 'Recurring invoice rule saved.');
          }} className="surface-card rounded-xl p-5 space-y-3">
            <h2 className="text-sm font-semibold">Recurring Invoice Schedules ({recurring.length})</h2>
            <select required value={recForm.customerId} onChange={(e) => setRecForm({ ...recForm, customerId: e.target.value })} className="input-field w-full rounded-lg px-3 py-2 text-xs">
              <option value="">Select customer...</option>
              {customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <input required value={recForm.templateName} onChange={(e) => setRecForm({ ...recForm, templateName: e.target.value })} placeholder="Plan / retainer name" className="input-field w-full rounded-lg px-3 py-2 text-xs" />
            <div className="grid grid-cols-2 gap-2">
              <select value={recForm.frequency} onChange={(e) => setRecForm({ ...recForm, frequency: e.target.value as RecurringInvoiceRule['frequency'] })} className="input-field rounded-lg px-3 py-2 text-xs">
                <option value="weekly">Weekly</option><option value="monthly">Monthly</option><option value="quarterly">Quarterly</option><option value="annual">Annual</option>
              </select>
              <input type="number" min="1" value={recForm.amount} onChange={(e) => setRecForm({ ...recForm, amount: e.target.value })} className="input-field rounded-lg px-3 py-2 text-xs" />
            </div>
            <button type="submit" disabled={!recForm.customerId} className="w-full py-2 rounded-lg text-xs font-semibold bg-[var(--accent-primary)] text-white disabled:opacity-40">Save Schedule</button>
            <div className="space-y-1.5 pt-2">
              {recurring.map((r) => <div key={r.id} className="p-2 rounded bg-[var(--bg-elevated)]/40 text-xs flex justify-between"><span>{r.templateName} · {r.customerName} ({r.frequency})</span><span>{formatCurrency(r.estimatedTotal, currency)}</span></div>)}
            </div>
          </form>

          <form onSubmit={(e) => {
            e.preventDefault();
            runAction(() => apiRequest('/api/invoice-notes', {
              method: 'POST',
              body: JSON.stringify({ ...noteForm, amount: Number(noteForm.amount), noteDate: new Date().toISOString().slice(0, 10) }),
            }), 'Adjustment note created.');
          }} className="surface-card rounded-xl p-5 space-y-3">
            <h2 className="text-sm font-semibold">Credit / Debit Notes ({notes.length})</h2>
            <select required value={noteForm.invoiceId} onChange={(e) => setNoteForm({ ...noteForm, invoiceId: e.target.value })} className="input-field w-full rounded-lg px-3 py-2 text-xs">
              <option value="">Select invoice...</option>
              {invoices.map((i) => <option key={i.id} value={i.id}>{i.invoiceNumber} — {i.customerName}</option>)}
            </select>
            <div className="grid grid-cols-2 gap-2">
              <select value={noteForm.noteType} onChange={(e) => setNoteForm({ ...noteForm, noteType: e.target.value as 'credit_note' | 'debit_note' })} className="input-field rounded-lg px-3 py-2 text-xs">
                <option value="credit_note">Credit Note</option><option value="debit_note">Debit Note</option>
              </select>
              <input type="number" min="1" value={noteForm.amount} onChange={(e) => setNoteForm({ ...noteForm, amount: e.target.value })} className="input-field rounded-lg px-3 py-2 text-xs" />
            </div>
            <input required value={noteForm.reason} onChange={(e) => setNoteForm({ ...noteForm, reason: e.target.value })} placeholder="Reason for adjustment" className="input-field w-full rounded-lg px-3 py-2 text-xs" />
            <button type="submit" disabled={!noteForm.invoiceId} className="w-full py-2 rounded-lg text-xs font-semibold bg-[var(--accent-primary)] text-white disabled:opacity-40">Issue Note</button>
            <div className="space-y-1.5 pt-2">
              {notes.map((n) => <div key={n.id} className="p-2 rounded bg-[var(--bg-elevated)]/40 text-xs flex justify-between"><span>{n.noteNumber} ({n.invoiceNumber})</span><span>{formatCurrency(n.amount, currency)}</span></div>)}
            </div>
          </form>
        </div>
      )}

      {tab === 'reports' && report && (
        <div className="surface-card rounded-xl p-5 space-y-4">
          <div className="flex justify-between items-center">
            <h2 className="text-sm font-semibold">GST & Accounting Reconciliation Summary</h2>
            <button type="button" onClick={exportGstCsv} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-[var(--accent-primary)] text-white">
              <Download className="w-3.5 h-3.5" /> Export CSV
            </button>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
            {[
              ['Total Sales', report.totalSales],
              ['Output GST (CGST+SGST)', report.outputTax],
              ['Total Purchases', report.totalPurchases],
              ['Input GST Credit', report.inputTax],
              ['Net GST Payable', report.netGstPayable],
              ['Credit Notes', report.creditNotesTotal],
              ['Total Expenses', report.totalExpenses],
              ['Estimated Net Profit', report.estimatedNetProfit],
            ].map(([label, val]) => (
              <div key={String(label)} className="p-3 rounded-lg bg-[var(--bg-elevated)]/50 border border-[var(--border-subtle)]">
                <div className="text-[var(--text-muted)]">{label}</div>
                <div className="text-lg font-bold tabular-nums mt-1">{formatCurrency(Number(val), currency)}</div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
