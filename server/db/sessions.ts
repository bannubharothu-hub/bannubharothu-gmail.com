import crypto from 'crypto';
import { assertTenantBusinessId, type SqlExecutor } from './types';

export interface DurableSessionRecord {
  jti: string;
  user_id: string;
  business_id: string;
  token_hash: string;
  token_version: number;
  created_at: string;
  expires_at: string;
  revoked_at: string | null;
  revoked_reason: string | null;
}

export function hashSessionToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken, 'utf8').digest('hex');
}

export class DurableSessionRepository {
  constructor(private readonly db: SqlExecutor) {}

  async createSession(params: {
    jti: string;
    userId: string;
    businessId: string;
    rawToken: string;
    tokenVersion: number;
    expiresAt: Date;
    ipPrefix?: string;
    userAgentSummary?: string;
  }): Promise<void> {
    const businessId = assertTenantBusinessId(params.businessId);
    const tokenHash = hashSessionToken(params.rawToken);
    await this.db.query(
      `INSERT INTO user_sessions (jti, user_id, business_id, token_hash, token_version, expires_at, ip_prefix, user_agent_summary)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        params.jti,
        params.userId,
        businessId,
        tokenHash,
        params.tokenVersion,
        params.expiresAt.toISOString(),
        (params.ipPrefix || '').slice(0, 45),
        (params.userAgentSummary || '').slice(0, 160),
      ]
    );
  }

  async validateSession(rawToken: string, now = new Date()): Promise<DurableSessionRecord | null> {
    const tokenHash = hashSessionToken(rawToken);
    const res = await this.db.query<DurableSessionRecord>(
      `SELECT jti, user_id, business_id, token_hash, token_version, created_at, expires_at, revoked_at, revoked_reason
       FROM user_sessions
       WHERE token_hash = $1
       LIMIT 1`,
      [tokenHash]
    );
    const row = res.rows[0];
    if (!row) return null;
    if (row.revoked_at) return null;
    if (new Date(row.expires_at).getTime() <= now.getTime()) return null;
    return row;
  }

  async revokeSession(jti: string, businessId: string, reason = 'logout'): Promise<boolean> {
    const scopedBusinessId = assertTenantBusinessId(businessId);
    const res = await this.db.query(
      `UPDATE user_sessions
       SET revoked_at = NOW(), revoked_reason = $3
       WHERE jti = $1 AND business_id = $2 AND revoked_at IS NULL`,
      [jti, scopedBusinessId, reason.slice(0, 80)]
    );
    return res.rowCount > 0;
  }

  async revokeAllUserSessions(userId: string, businessId: string, reason = 'password_change'): Promise<number> {
    const scopedBusinessId = assertTenantBusinessId(businessId);
    const res = await this.db.query(
      `UPDATE user_sessions
       SET revoked_at = NOW(), revoked_reason = $3
       WHERE user_id = $1 AND business_id = $2 AND revoked_at IS NULL`,
      [userId, scopedBusinessId, reason.slice(0, 80)]
    );
    return res.rowCount;
  }

  async pruneExpiredSessions(now = new Date()): Promise<number> {
    const res = await this.db.query(
      `DELETE FROM user_sessions WHERE expires_at <= $1`,
      [now.toISOString()]
    );
    return res.rowCount;
  }
}
