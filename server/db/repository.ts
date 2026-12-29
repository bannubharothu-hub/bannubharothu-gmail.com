import { assertTenantBusinessId, type SqlExecutor } from './types';

/**
 * Tenant-scoped PostgreSQL repository primitives.
 * Every query strictly requires an authenticated server-derived businessId
 * and parameterizes all values to prevent SQL injection and cross-tenant access.
 */
export class TenantScopedRepository {
  constructor(private readonly db: SqlExecutor) {}

  async listCustomers(businessId: string) {
    const bid = assertTenantBusinessId(businessId);
    const res = await this.db.query(
      `SELECT id, business_id, name, email, phone, address, category, notes, follow_up_date,
              total_purchases, total_payments, outstanding_amount, invoice_count, created_at, updated_at
       FROM customers
       WHERE business_id = $1
       ORDER BY updated_at DESC`,
      [bid]
    );
    return res.rows;
  }

  async getInvoiceById(businessId: string, invoiceId: string) {
    const bid = assertTenantBusinessId(businessId);
    const res = await this.db.query(
      `SELECT * FROM invoices WHERE business_id = $1 AND id = $2 LIMIT 1`,
      [bid, invoiceId]
    );
    return res.rows[0] || null;
  }

  async getProductInventory(businessId: string, productId: string, branchId = 'default') {
    const bid = assertTenantBusinessId(businessId);
    const res = await this.db.query(
      `SELECT i.id, i.business_id, i.product_id, i.branch_id, i.stock_quantity, i.min_stock_level, p.name, p.selling_price
       FROM inventory i
       INNER JOIN products p ON p.id = i.product_id AND p.business_id = i.business_id
       WHERE i.business_id = $1 AND i.product_id = $2 AND i.branch_id = $3
       LIMIT 1`,
      [bid, productId, branchId]
    );
    return res.rows[0] || null;
  }
}
