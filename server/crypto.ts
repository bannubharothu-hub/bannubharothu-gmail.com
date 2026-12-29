import crypto from 'crypto';

const EPHEMERAL_ENC_KEY = crypto.randomBytes(32);

function getEncryptionKey(): Buffer {
  const dedicated = process.env.CREDENTIALS_ENCRYPTION_KEY?.trim();
  const fallback = process.env.SESSION_SECRET?.trim();
  const source = dedicated && dedicated.length >= 16 ? dedicated : fallback && fallback.length >= 16 ? fallback : null;
  if (!source) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('CREDENTIALS_ENCRYPTION_KEY or SESSION_SECRET is required in production.');
    }
    return EPHEMERAL_ENC_KEY;
  }
  return crypto.createHash('sha256').update(source, 'utf8').digest();
}

export function encryptSecret(plaintext: string): string {
  const trimmed = plaintext.trim();
  if (!trimmed) return '';
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(trimmed, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `v1:${iv.toString('base64url')}:${authTag.toString('base64url')}:${encrypted.toString('base64url')}`;
}

export function decryptSecret(payload: string): string {
  if (!payload || !payload.startsWith('v1:')) return '';
  const parts = payload.split(':');
  if (parts.length !== 4) return '';
  try {
    const [, ivB64, tagB64, encB64] = parts;
    const key = getEncryptionKey();
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivB64, 'base64url'));
    decipher.setAuthTag(Buffer.from(tagB64, 'base64url'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(encB64, 'base64url')),
      decipher.final(),
    ]);
    return decrypted.toString('utf8');
  } catch {
    return '';
  }
}

export function maskSecret(value: string): string {
  const clean = value.trim();
  if (!clean) return '';
  if (clean.length <= 4) return '••••';
  return `${'•'.repeat(Math.min(10, clean.length - 4))}${clean.slice(-4)}`;
}

export function verifyHmacSha256Hex(rawBody: string, secret: string, receivedSignature: string): boolean {
  if (!secret || !receivedSignature) return false;
  try {
    const expected = crypto.createHmac('sha256', secret).update(rawBody, 'utf8').digest('hex');
    const a = Buffer.from(expected, 'utf8');
    const b = Buffer.from(receivedSignature.trim(), 'utf8');
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}
