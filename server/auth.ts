import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import { loadStore, sanitizeUser } from './store';
import type { UserPublic } from '../src/types';

const EPHEMERAL_SECRET = crypto.randomBytes(32).toString('hex');
const DUMMY_SALT = crypto.randomBytes(16).toString('hex');
const DUMMY_HASH = `${DUMMY_SALT}:${crypto.scryptSync('one-vision-dummy-timing-guard', DUMMY_SALT, 64).toString('hex')}`;

function getSessionSecret(): string {
  const configured = process.env.SESSION_SECRET?.trim();
  if (configured && configured.length >= 16) return configured;
  if (process.env.NODE_ENV === 'production') {
    throw new Error('SESSION_SECRET must be configured (minimum 32 characters) in production mode.');
  }
  return EPHEMERAL_SECRET;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  if (typeof password !== 'string' || typeof storedHash !== 'string') return false;
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex || !/^[0-9a-f]{128}$/i.test(keyHex)) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const storedBuf = Buffer.from(keyHex, 'hex');
    if (derived.length !== storedBuf.length) return false;
    return crypto.timingSafeEqual(derived, storedBuf);
  } catch {
    return false;
  }
}

export function dummyVerifyPassword(password: string): void {
  verifyPassword(password, DUMMY_HASH);
}

export interface TokenPayload {
  uid: string;
  bid: string;
  jti: string;
  iat: number;
  exp: number;
  tv: number;
}

const TOKEN_TTL_MS = 1000 * 60 * 60 * 24 * 7;
const revokedJtis = new Map<string, number>();

function pruneRevokedJtis(): void {
  const now = Date.now();
  for (const [jti, exp] of revokedJtis.entries()) {
    if (now > exp) revokedJtis.delete(jti);
  }
}

export function revokeSessionToken(jti: string, exp: number): void {
  if (!jti) return;
  if (revokedJtis.size > 5000) pruneRevokedJtis();
  revokedJtis.set(jti, exp);
}

export function signSessionToken(userId: string, businessId: string, tokenVersion = 0): string {
  const now = Date.now();
  const payload: TokenPayload = {
    uid: userId,
    bid: businessId,
    jti: crypto.randomUUID(),
    iat: now,
    exp: now + TOKEN_TTL_MS,
    tv: tokenVersion,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encodedPayload)
    .digest('base64url');
  return `${encodedPayload}.${signature}`;
}

export function verifySessionToken(token: string): TokenPayload | null {
  if (typeof token !== 'string' || !token) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encodedPayload, signature] = parts;
  if (!encodedPayload || !signature) return null;
  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encodedPayload)
    .digest('base64url');
  const a = Buffer.from(signature, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8')) as Partial<TokenPayload>;
    if (!parsed.uid || !parsed.bid || typeof parsed.exp !== 'number') return null;
    if (Date.now() > parsed.exp) return null;
    const jti = typeof parsed.jti === 'string' ? parsed.jti : '';
    if (jti && revokedJtis.has(jti)) {
      const exp = revokedJtis.get(jti)!;
      if (Date.now() <= exp) return null;
      revokedJtis.delete(jti);
    }
    return {
      uid: parsed.uid,
      bid: parsed.bid,
      jti,
      iat: typeof parsed.iat === 'number' ? parsed.iat : 0,
      exp: parsed.exp,
      tv: typeof parsed.tv === 'number' ? parsed.tv : 0,
    };
  } catch {
    return null;
  }
}

export interface AuthedRequest extends Request {
  auth?: {
    user: UserPublic;
    businessId: string;
    tokenJti: string;
    tokenExp: number;
  };
}

export function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) {
    res.status(401).json({ ok: false, error: 'Authentication required. Please sign in.' });
    return;
  }
  const token = header.slice('Bearer '.length).trim();
  const payload = verifySessionToken(token);
  if (!payload) {
    res.status(401).json({ ok: false, error: 'Session expired or invalid. Please sign in again.' });
    return;
  }
  const store = loadStore();
  const user = store.users.find((u) => u.id === payload.uid && u.businessId === payload.bid);
  if (!user) {
    res.status(401).json({ ok: false, error: 'Account not found. Please sign in again.' });
    return;
  }
  const currentVersion = user.tokenVersion ?? 0;
  if (payload.tv !== currentVersion) {
    res.status(401).json({ ok: false, error: 'Session has been invalidated. Please sign in again.' });
    return;
  }
  req.auth = {
    user: sanitizeUser(user),
    businessId: user.businessId,
    tokenJti: payload.jti,
    tokenExp: payload.exp,
  };
  next();
}

const rateBuckets = new Map<string, number[]>();

export function createRateLimiter(maxRequests: number, windowMs: number, scope?: string) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const now = Date.now();
    if (rateBuckets.size > 500) {
      for (const [k, tsList] of rateBuckets.entries()) {
        const fresh = tsList.filter((ts) => now - ts < windowMs);
        if (fresh.length === 0) rateBuckets.delete(k);
        else rateBuckets.set(k, fresh);
      }
    }
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const userKey = (req as AuthedRequest).auth?.user.id || '';
    const bucketPath = scope || `${req.baseUrl || ''}${req.path}`;
    const key = `${bucketPath}:${ip}:${userKey}`;
    const history = (rateBuckets.get(key) || []).filter((ts) => now - ts < windowMs);
    if (history.length >= maxRequests) {
      const retryAfterSec = Math.max(1, Math.ceil((windowMs - (now - history[0])) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({
        ok: false,
        error: 'Too many requests. Please wait a moment and try again.',
      });
      return;
    }
    history.push(now);
    rateBuckets.set(key, history);
    next();
  };
}
