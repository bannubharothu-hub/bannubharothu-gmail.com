import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, Plus } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiRequest } from '../lib/api';
import { exportRowsToCsv, formatCurrency, formatDate } from '../lib/format';
import type { InventoryTransaction, Product } from '../types';

export function InventoryPage() {
  const { business, t, globalSearch, toast, confirmAction, refreshNotifications } = useApp();
  const currency = business?.currency || 'INR';

  const [tab, setTab] = useState<'products' | 'low' | 'history'>('products');
  const [products, setProducts] = useState<Product[]>([]);
  const [transactions, setTransactions] = useState<InventoryTransaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [stockTarget, setStockTarget] = useState<Product | null>(null);
  const [stockForm, setStockForm] = useState({ type: 'stock_in' as 'stock_in' | 'stock_out' | 'return', quantity: 1, notes: '' });

  const [form, setForm] = useState({
    name: '',
    category: '',
    sku: '',
    barcode: '',
    supplierName: '',
    supplierContact: '',
    purchasePrice: 0,
    sellingPrice: 0,
    stockQuantity: 0,
    minStockLevel: 5,
    unit: 'pcs',
    description: '',
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [prds, txs] = await Promise.all([
        apiRequest<Product[]>('/api/products'),
        apiRequest<InventoryTransaction[]>('/api/inventory/transactions'),
      ]);
      setProducts(prds);
      setTransactions(txs);
    } catch (err) {
      toast('error', err instanceof Error ? err.message : 'Failed to load inventory.');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const filteredProducts = useMemo(() => {
    const q = globalSearch.toLowerCase();
    return products.filter((p) => {
      if (tab === 'low' && p.stockQuantity > p.minStockLevel) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
      );
    });
  }, [products, tab, globalSearch]);

  const totalValuation = useMemo(
    () => products.reduce((sum, p) => sum + Math.max(0, p.stockQuantity) * p.purchasePrice, 0),
    [products]
  );

  const openCreate = () => {
    setEditing(null);
    setForm({
      name: '',
      category: '',
      sku: '',
      barcode: '',
      supplierName: '',
      supplierContact: '',
      purchasePrice: 0,
      sellingPrice: 0,
      stockQuantity: 0,
      minStockLevel: 5,
      unit: 'pcs',
      description: '',
    });
    setModalOpen(true);
  };

  const openEdit = (p: Product) => {
    setEditing(p);
    setForm({
      name: p.name,
      category: p.category,
      sku: p.sku,
      barcode: p.barcode,
      supplierName: p.supplierName,
      supplierContact: p.supplierContact,
      purchasePrice: p.purchasePrice,
      sellingPrice: p.sellingPrice,
      stockQuantity: p.stockQuantity,
      minStockLevel: p.minStockLevel,
      unit: p.unit,
      description: p.description,
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const payload = {
        ...form,
        purchasePrice: Number(form.purchasePrice),
        sellingPrice: Number(form.sellingPrice),
        stockQuantity: Number(form.stockQuantity),
        minStockLevel: Number(form.minStockLevel),
      };
      if (editing) {
        await apiRequest(`/api/products/${editing.id}`, { method: 'PUT', body: JSON.stringify(payload) });
        toast('success', 'Product updated.');
      } else {
        await apiRequest('/api/products', { method: 'POST', body: JSON.stringify(payload) });
        toast('success', 'Product added to inventory.');
      }
      setModalOpen(false);
      await loadData();
    } catch (err) {
      toast('error', err instanceof Error ? err.message : 'Failed to save product.');
    }
  };

  const handleAdjustStock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!stockTarget) return;
    try {
      await apiRequest(`/api/products/${stockTarget.id}/stock`, {
        method: 'POST',
        body: JSON.stringify({ ...stockForm, quantity: Number(stockForm.quantity) }),
      });
      toast('success', 'Stock updated.');
      setStockTarget(null);
      await loadData();
      await refreshNotifications();
    } catch (err) {
      toast('error', err instanceof Error ? err.message : 'Stock update failed.');
    }
  };

  const handleDelete = async (p: Product) => {
    const ok = await confirmAction({
      title: `Delete ${p.name}?`,
      description: 'This removes the product from inventory.',
      confirmLabel: 'Delete',
      destructive: true,
    });
    if (!ok) return;
    try {
      await apiRequest(`/api/products/${p.id}`, { method: 'DELETE' });
      toast('success', 'Product removed.');
      loadData();
    } catch (err) {
      toast('error', err instanceof Error ? err.message : 'Failed to delete product.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight">{t.modules.inventoryTitle}</h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">{t.modules.inventorySub}</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() =>
              exportRowsToCsv(
                'inventory-report',
                ['Name', 'Category', 'SKU', 'Barcode', 'Purchase Price', 'Selling Price', 'Stock', 'Min Stock', 'Unit', 'Supplier'],
                products.map((p) => [p.name, p.category, p.sku, p.barcode, p.purchasePrice, p.sellingPrice, p.stockQuantity, p.minStockLevel, p.unit, p.supplierName])
              )
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[var(--border-strong)] hover:bg-[var(--bg-elevated)] text-xs font-medium"
          >
            <Download className="w-3.5 h-3.5" /> {t.exportCsv}
          </button>
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] text-white text-xs font-semibold"
          >
            <Plus className="w-4 h-4" /> Add Product
          </button>
        </div>
      </div>

      {/* Summary Strip */}
      <div className="grid sm:grid-cols-3 gap-4">
        <div className="surface-card rounded-xl p-4">
          <div className="text-xs text-[var(--text-muted)]">Total Products</div>
          <div className="mt-1 font-display text-xl font-bold tabular-nums">{products.length}</div>
        </div>
        <div className="surface-card rounded-xl p-4">
          <div className="text-xs text-[var(--text-muted)]">Inventory Valuation (Cost)</div>
          <div className="mt-1 font-display text-xl font-bold tabular-nums">{formatCurrency(totalValuation, currency)}</div>
        </div>
        <div className="surface-card rounded-xl p-4">
          <div className="text-xs text-[var(--text-muted)]">Low Stock Items</div>
          <div className="mt-1 font-display text-xl font-bold tabular-nums text-[var(--semantic-danger)]">
            {products.filter((p) => p.stockQuantity <= p.minStockLevel).length}
          </div>
        </div>
      </div>

      <div className="flex items-center gap-1 p-1 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] w-fit">
        {[
          { key: 'products', label: 'All Products' },
          { key: 'low', label: 'Low Stock' },
          { key: 'history', label: 'Movement History' },
        ].map((tb) => (
          <button
            key={tb.key}
            type="button"
            onClick={() => setTab(tb.key as typeof tab)}
            className={`px-3.5 py-1.5 rounded-md text-xs font-medium ${
              tab === tb.key ? 'bg-[var(--accent-primary)] text-white' : 'text-[var(--text-secondary)]'
            }`}
          >
            {tb.label}
          </button>
        ))}
      </div>

      {tab === 'history' ? (
        <div className="surface-card rounded-xl p-5 overflow-x-auto">
          {transactions.length === 0 ? (
            <p className="py-10 text-center text-sm text-[var(--text-muted)]">{t.noData}</p>
          ) : (
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-[var(--text-muted)] border-b border-[var(--border-subtle)]">
                <tr>
                  <th className="py-2 pr-4">Date</th>
                  <th className="py-2 pr-4">Product</th>
                  <th className="py-2 pr-4">Type</th>
                  <th className="py-2 pr-4 text-right">Change</th>
                  <th className="py-2 pr-4 text-right">New Stock</th>
                  <th className="py-2">Reference / Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {transactions.map((tx) => (
                  <tr key={tx.id}>
                    <td className="py-2.5 pr-4 text-xs text-[var(--text-secondary)]">{formatDate(tx.createdAt)}</td>
                    <td className="py-2.5 pr-4 font-medium">{tx.productName}</td>
                    <td className="py-2.5 pr-4 text-xs capitalize">{tx.type.replace('_', ' ')}</td>
                    <td className={`py-2.5 pr-4 text-right font-mono tabular-nums ${tx.quantity >= 0 ? 'text-[var(--semantic-success)]' : 'text-[var(--semantic-danger)]'}`}>
                      {tx.quantity >= 0 ? `+${tx.quantity}` : tx.quantity}
                    </td>
                    <td className="py-2.5 pr-4 text-right font-mono tabular-nums">{tx.newStock}</td>
                    <td className="py-2.5 text-xs text-[var(--text-secondary)]">{tx.referenceLabel} {tx.notes ? `· ${tx.notes}` : ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      ) : (
        <div className="surface-card rounded-xl p-5 overflow-x-auto">
          {loading ? (
            <p className="py-10 text-center text-sm text-[var(--text-muted)]">{t.loading}</p>
          ) : filteredProducts.length === 0 ? (
            <p className="py-10 text-center text-sm text-[var(--text-muted)]">{t.noData}</p>
          ) : (
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-[var(--text-muted)] border-b border-[var(--border-subtle)]">
                <tr>
                  <th className="py-2.5 pr-4">Product</th>
                  <th className="py-2.5 pr-4">SKU</th>
                  <th className="py-2.5 pr-4 text-right">Cost</th>
                  <th className="py-2.5 pr-4 text-right">Selling Price</th>
                  <th className="py-2.5 pr-4 text-right">Stock</th>
                  <th className="py-2.5 pr-4">Supplier</th>
                  <th className="py-2.5 text-right">{t.actions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {filteredProducts.map((p) => (
                  <tr key={p.id} className="hover:bg-[var(--bg-elevated)]/40">
                    <td className="py-3 pr-4">
                      <div className="font-medium">{p.name}</div>
                      <div className="text-xs text-[var(--text-muted)]">{p.category}</div>
                    </td>
                    <td className="py-3 pr-4 font-mono text-xs text-[var(--text-secondary)]">{p.sku}</td>
                    <td className="py-3 pr-4 text-right font-mono tabular-nums">{formatCurrency(p.purchasePrice, currency)}</td>
                    <td className="py-3 pr-4 text-right font-mono tabular-nums">{formatCurrency(p.sellingPrice, currency)}</td>
                    <td className={`py-3 pr-4 text-right font-mono tabular-nums ${p.stockQuantity <= p.minStockLevel ? 'text-[var(--semantic-danger)] font-semibold' : ''}`}>
                      {p.stockQuantity} {p.unit}
                    </td>
                    <td className="py-3 pr-4 text-xs text-[var(--text-secondary)]">{p.supplierName || '—'}</td>
                    <td className="py-3 text-right">
                      <div className="inline-flex items-center gap-2 text-xs">
                        <button
                          type="button"
                          onClick={() => {
                            setStockTarget(p);
                            setStockForm({ type: 'stock_in', quantity: 10, notes: '' });
                          }}
                          className="text-[var(--semantic-success)] hover:underline"
                        >
                          Stock
                        </button>
                        <button type="button" onClick={() => openEdit(p)} className="text-[var(--accent-primary)] hover:underline">{t.edit}</button>
                        <button type="button" onClick={() => handleDelete(p)} className="text-[var(--semantic-danger)] hover:underline">{t.delete}</button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {modalOpen && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <form onSubmit={handleSave} className="surface-card rounded-2xl max-w-xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-4">
            <h3 className="font-display text-lg font-semibold">{editing ? 'Edit Product' : 'Add Product'}</h3>
            <div className="grid sm:grid-cols-2 gap-3">
              <input required placeholder="Product name" value={form.name} onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))} className="input-field rounded-lg px-3 py-2 text-sm" />
              <input required placeholder="Category" value={form.category} onChange={(e) => setForm((p) => ({ ...p, category: e.target.value }))} className="input-field rounded-lg px-3 py-2 text-sm" />
              <input placeholder="SKU (auto if empty)" value={form.sku} onChange={(e) => setForm((p) => ({ ...p, sku: e.target.value }))} className="input-field rounded-lg px-3 py-2 text-sm font-mono" />
              <input placeholder="Barcode (optional)" value={form.barcode} onChange={(e) => setForm((p) => ({ ...p, barcode: e.target.value }))} className="input-field rounded-lg px-3 py-2 text-sm font-mono" />
              <div>
                <label className="text-[11px] text-[var(--text-muted)]">Purchase Price</label>
                <input required type="number" min={0} step="0.01" value={form.purchasePrice} onChange={(e) => setForm((p) => ({ ...p, purchasePrice: Number(e.target.value) }))} className="input-field w-full rounded-lg px-3 py-2 text-sm tabular-nums" />
              </div>
              <div>
                <label className="text-[11px] text-[var(--text-muted)]">Selling Price</label>
                <input required type="number" min={0} step="0.01" value={form.sellingPrice} onChange={(e) => setForm((p) => ({ ...p, sellingPrice: Number(e.target.value) }))} className="input-field w-full rounded-lg px-3 py-2 text-sm tabular-nums" />
              </div>
              <div>
                <label className="text-[11px] text-[var(--text-muted)]">Available Stock</label>
                <input required type="number" min={0} value={form.stockQuantity} onChange={(e) => setForm((p) => ({ ...p, stockQuantity: Number(e.target.value) }))} className="input-field w-full rounded-lg px-3 py-2 text-sm tabular-nums" />
              </div>
              <div>
                <label className="text-[11px] text-[var(--text-muted)]">Minimum Stock Alert</label>
                <input required type="number" min={0} value={form.minStockLevel} onChange={(e) => setForm((p) => ({ ...p, minStockLevel: Number(e.target.value) }))} className="input-field w-full rounded-lg px-3 py-2 text-sm tabular-nums" />
              </div>
              <input placeholder="Unit (pcs, kg, box)" value={form.unit} onChange={(e) => setForm((p) => ({ ...p, unit: e.target.value }))} className="input-field rounded-lg px-3 py-2 text-sm" />
              <input placeholder="Supplier name" value={form.supplierName} onChange={(e) => setForm((p) => ({ ...p, supplierName: e.target.value }))} className="input-field rounded-lg px-3 py-2 text-sm" />
            </div>
            <textarea rows={2} placeholder="Description (optional)" value={form.description} onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))} className="input-field w-full rounded-lg px-3 py-2 text-sm resize-none" />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 rounded-lg border border-[var(--border-strong)] text-sm">{t.cancel}</button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-[var(--accent-primary)] text-white text-sm font-semibold">{t.save}</button>
            </div>
          </form>
        </div>
      )}

      {stockTarget && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <form onSubmit={handleAdjustStock} className="surface-card rounded-2xl max-w-md w-full p-6 space-y-4">
            <h3 className="font-display text-lg font-semibold">Adjust Stock — {stockTarget.name}</h3>
            <p className="text-xs text-[var(--text-secondary)]">Current stock: {stockTarget.stockQuantity} {stockTarget.unit}</p>
            <select value={stockForm.type} onChange={(e) => setStockForm((p) => ({ ...p, type: e.target.value as typeof stockForm.type }))} className="input-field w-full rounded-lg px-3 py-2 text-sm">
              <option value="stock_in">Stock In (Add)</option>
              <option value="stock_out">Stock Out (Remove)</option>
              <option value="return">Customer Return (Add)</option>
            </select>
            <input type="number" required min={0.01} step="0.01" value={stockForm.quantity} onChange={(e) => setStockForm((p) => ({ ...p, quantity: Number(e.target.value) }))} className="input-field w-full rounded-lg px-3 py-2 text-sm tabular-nums" />
            <input placeholder="Reason / note" value={stockForm.notes} onChange={(e) => setStockForm((p) => ({ ...p, notes: e.target.value }))} className="input-field w-full rounded-lg px-3 py-2 text-sm" />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setStockTarget(null)} className="px-4 py-2 rounded-lg border border-[var(--border-strong)] text-sm">{t.cancel}</button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-[var(--accent-primary)] text-white text-sm font-semibold">Update Stock</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
