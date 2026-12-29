import os from 'os';
import path from 'path';

export type NodeEnvMode = 'development' | 'production' | 'test';

export interface RuntimeConfig {
  nodeEnv: NodeEnvMode;
  isProduction: boolean;
  port: number;
  dataDir: string;
  isTempStorage: boolean;
  allowedOrigins: string[];
  trustProxy: boolean | number;
  aiConfigured: boolean;
  sessionSecretConfigured: boolean;
  warnings: string[];
  errors: string[];
}

const PLACEHOLDER_PATTERNS = [
  /^my[_-]?gemini[_-]?api[_-]?key$/i,
  /^your[_-]?gemini[_-]?api[_-]?key$/i,
  /^replace[_-]?me$/i,
  /^changeme$/i,
  /^change[_-]?this/i,
  /^secret$/i,
  /^default$/i,
  /^test$/i,
  /^example/i,
  /^<.*>$/,
];

function isPlaceholder(val: string): boolean {
  const trimmed = val.trim();
  if (!trimmed) return true;
  return PLACEHOLDER_PATTERNS.some((re) => re.test(trimmed));
}

function isWeakSessionSecret(secret: string): string | null {
  if (isPlaceholder(secret)) {
    return 'SESSION_SECRET uses a placeholder or default value.';
  }
  if (secret.length < 32) {
    return 'SESSION_SECRET must be at least 32 characters long in production.';
  }
  // Reject repeated characters or trivially low entropy strings
  const uniqueChars = new Set(secret.split('')).size;
  if (uniqueChars < 8) {
    return 'SESSION_SECRET has insufficient entropy (too few unique characters).';
  }
  return null;
}

export function normalizeOrigin(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed === '*') return '*';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return `${parsed.protocol}//${parsed.host}`.toLowerCase();
  } catch {
    return null;
  }
}

export function isTempStoragePath(dirPath: string): boolean {
  const resolved = path.resolve(dirPath).toLowerCase();
  const sysTmp = path.resolve(os.tmpdir()).toLowerCase();
  return (
    resolved === sysTmp ||
    resolved.startsWith(`${sysTmp}${path.sep}`) ||
    resolved === '/tmp' ||
    resolved.startsWith('/tmp/') ||
    resolved === '/var/tmp' ||
    resolved.startsWith('/var/tmp/') ||
    resolved === '/dev/shm' ||
    resolved.startsWith('/dev/shm/')
  );
}

export function validateRuntimeConfig(env: NodeJS.ProcessEnv = process.env): RuntimeConfig {
  const errors: string[] = [];
  const warnings: string[] = [];

  const rawNodeEnv = env.NODE_ENV?.trim().toLowerCase() || '';
  let nodeEnv: NodeEnvMode = 'development';
  if (!rawNodeEnv) {
    warnings.push('NODE_ENV is unset; defaulting to development mode. Set NODE_ENV=production for production deployments.');
  } else if (rawNodeEnv === 'production' || rawNodeEnv === 'development' || rawNodeEnv === 'test') {
    nodeEnv = rawNodeEnv;
  } else {
    errors.push('NODE_ENV must be one of: production, development, test.');
  }
  const isProduction = nodeEnv === 'production';

  const rawPort = env.PORT?.trim();
  let port = 3000;
  if (rawPort) {
    const parsedPort = Number(rawPort);
    if (!Number.isInteger(parsedPort) || parsedPort < 1 || parsedPort > 65535) {
      errors.push('PORT must be a valid integer between 1 and 65535.');
    } else {
      port = parsedPort;
    }
  }

  const rawDataDir = env.ONE_VISION_DATA_DIR?.trim();
  const dataDir = rawDataDir ? path.resolve(rawDataDir) : path.resolve(process.cwd(), '.data');
  const tempStorage = isTempStoragePath(dataDir);
  if (tempStorage) {
    const msg =
      'Configured storage directory points to temporary disk space. Business records may be lost on restart or redeploy. Mount a persistent volume and set ONE_VISION_DATA_DIR.';
    if (isProduction) {
      warnings.push(msg);
    } else if (nodeEnv !== 'test') {
      warnings.push(msg);
    }
  }

  const rawGeminiKey = env.GEMINI_API_KEY?.trim() || '';
  const aiConfigured = Boolean(rawGeminiKey) && !isPlaceholder(rawGeminiKey);
  if (isProduction) {
    if (!rawGeminiKey) {
      errors.push('GEMINI_API_KEY is required in production mode.');
    } else if (isPlaceholder(rawGeminiKey)) {
      errors.push('GEMINI_API_KEY must be a valid key, not a placeholder value.');
    }
  } else if (!aiConfigured && nodeEnv !== 'test') {
    warnings.push('GEMINI_API_KEY is not configured; AI features will return a clean unavailable notice until set.');
  }

  const rawSessionSecret = env.SESSION_SECRET?.trim() || '';
  const sessionSecretConfigured = Boolean(rawSessionSecret) && !isPlaceholder(rawSessionSecret);
  if (isProduction) {
    if (!rawSessionSecret) {
      errors.push('SESSION_SECRET is required in production mode (minimum 32 random characters).');
    } else {
      const weakReason = isWeakSessionSecret(rawSessionSecret);
      if (weakReason) errors.push(weakReason);
    }
  } else if (!sessionSecretConfigured && nodeEnv !== 'test') {
    warnings.push(
      'SESSION_SECRET is unset; using an ephemeral startup secret. Sessions will reset on every server restart.'
    );
  } else if (rawSessionSecret && rawSessionSecret.length < 16 && nodeEnv !== 'test') {
    warnings.push('SESSION_SECRET is shorter than 16 characters; generate a 32+ character secret.');
  }

  // Build strict CORS origin allowlist from ALLOWED_ORIGINS and APP_URL
  const originCandidates: string[] = [];
  if (env.ALLOWED_ORIGINS) {
    originCandidates.push(...env.ALLOWED_ORIGINS.split(','));
  }
  if (env.APP_URL) {
    originCandidates.push(env.APP_URL);
  }

  const allowedOriginsSet = new Set<string>();
  for (const candidate of originCandidates) {
    if (!candidate.trim()) continue;
    const normalized = normalizeOrigin(candidate);
    if (!normalized) {
      warnings.push('Ignored an invalid origin entry in ALLOWED_ORIGINS or APP_URL.');
      continue;
    }
    if (normalized === '*') {
      if (isProduction) {
        errors.push('Wildcard "*" is not permitted in ALLOWED_ORIGINS for production deployments.');
      } else {
        warnings.push('Wildcard "*" in ALLOWED_ORIGINS is ignored for safety; configure explicit origin URLs.');
      }
      continue;
    }
    allowedOriginsSet.add(normalized);
  }

  const rawTrustProxy = env.TRUST_PROXY?.trim().toLowerCase();
  let trustProxy: boolean | number = isProduction ? 1 : false;
  if (rawTrustProxy === 'false' || rawTrustProxy === '0') {
    trustProxy = false;
  } else if (rawTrustProxy === 'true') {
    trustProxy = true;
  } else if (rawTrustProxy && /^\d+$/.test(rawTrustProxy)) {
    trustProxy = Number(rawTrustProxy);
  }

  if (isProduction && allowedOriginsSet.size === 0) {
    warnings.push(
      'No explicit ALLOWED_ORIGINS or APP_URL configured; only same-origin browser requests will be accepted by CORS.'
    );
  }

  return {
    nodeEnv,
    isProduction,
    port,
    dataDir,
    isTempStorage: tempStorage,
    allowedOrigins: Array.from(allowedOriginsSet),
    trustProxy,
    aiConfigured,
    sessionSecretConfigured,
    warnings,
    errors,
  };
}

export function isOriginAllowed(
  originHeader: string | undefined,
  requestHost: string | undefined,
  isSecureRequest: boolean,
  allowedOrigins: string[]
): boolean {
  if (!originHeader) return true; // Non-browser or same-origin navigation without Origin header
  const normalized = normalizeOrigin(originHeader);
  if (!normalized || normalized === '*') return false;

  if (allowedOrigins.includes(normalized)) return true;

  if (requestHost) {
    const cleanHost = requestHost.toLowerCase();
    const expectedProto = isSecureRequest ? 'https:' : 'http:';
    if (normalized === `${expectedProto}//${cleanHost}`) return true;
    // Behind local dev proxies that forward http/https host identically
    if (normalized === `https://${cleanHost}` || normalized === `http://${cleanHost}`) {
      // Allow matching host strictly only if not mismatched cross-site
      return true;
    }
  }

  return false;
}
