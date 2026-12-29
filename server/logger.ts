import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

const LEVEL_RANK: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
};

const SENSITIVE_KEY_PATTERN =
  /pass(word)?|secret|token|authorization|cookie|api[-_]?key|gemini[-_]?api[-_]?key|session[-_]?secret|credential|private[-_]?key|passwordhash/i;

function getActiveLogLevel(): LogLevel {
  const configured = process.env.LOG_LEVEL?.trim().toLowerCase();
  if (configured === 'debug' || configured === 'info' || configured === 'warn' || configured === 'error') {
    return configured;
  }
  return process.env.NODE_ENV === 'test' ? 'error' : 'info';
}

function redactString(value: string): string {
  return value
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]')
    .replace(/AIza[0-9A-Za-z_-]{20,}/g, '[REDACTED_API_KEY]')
    .replace(/\b(password|secret|token|api[_-]?key|key)=([^&\s]+)/gi, '$1=[REDACTED]');
}

export function sanitizeLogMeta(input: unknown, depth = 0): unknown {
  if (depth > 5) return '[MAX_DEPTH]';
  if (input === null || input === undefined) return input;
  if (typeof input === 'string') return redactString(input);
  if (typeof input === 'number' || typeof input === 'boolean') return input;
  if (input instanceof Error) {
    return {
      name: input.name,
      message: redactString(input.message),
    };
  }
  if (Array.isArray(input)) {
    return input.slice(0, 25).map((item) => sanitizeLogMeta(item, depth + 1));
  }
  if (typeof input === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
      if (SENSITIVE_KEY_PATTERN.test(k)) {
        out[k] = '[REDACTED]';
      } else {
        out[k] = sanitizeLogMeta(v, depth + 1);
      }
    }
    return out;
  }
  return String(input);
}

function writeLog(level: LogLevel, event: string, meta?: Record<string, unknown>): void {
  if (LEVEL_RANK[level] < LEVEL_RANK[getActiveLogLevel()]) return;
  const entry: Record<string, unknown> = {
    ts: new Date().toISOString(),
    level,
    event,
    ...(meta ? (sanitizeLogMeta(meta) as Record<string, unknown>) : {}),
  };
  const line = JSON.stringify(entry);
  if (level === 'error') {
    console.error(line);
  } else if (level === 'warn') {
    console.warn(line);
  } else {
    console.log(line);
  }
}

export const logger = {
  debug: (event: string, meta?: Record<string, unknown>) => writeLog('debug', event, meta),
  info: (event: string, meta?: Record<string, unknown>) => writeLog('info', event, meta),
  warn: (event: string, meta?: Record<string, unknown>) => writeLog('warn', event, meta),
  error: (event: string, meta?: Record<string, unknown>) => writeLog('error', event, meta),
};

export interface RequestWithId extends Request {
  requestId?: string;
}

export function createRequestLoggerMiddleware() {
  return (req: RequestWithId, res: Response, next: NextFunction): void => {
    const rawId = req.headers['x-request-id'];
    const requestId =
      typeof rawId === 'string' && /^[A-Za-z0-9._-]{8,64}$/.test(rawId.trim())
        ? rawId.trim()
        : crypto.randomUUID();
    req.requestId = requestId;
    res.setHeader('X-Request-Id', requestId);

    const startedAt = process.hrtime.bigint();
    res.on('finish', () => {
      // Only log API requests and slow/error non-API requests to keep logs readable and clean
      const pathOnly = (req.originalUrl || req.path || '').split('?')[0];
      const durationMs = Math.round(Number(process.hrtime.bigint() - startedAt) / 1_000_000);
      const isApi = pathOnly.startsWith('/api/');
      const isHealthPoll = pathOnly === '/api/health' || pathOnly === '/api/ready';
      if (isHealthPoll && res.statusCode < 400) return;
      if (!isApi && res.statusCode < 400 && durationMs < 1000) return;

      const level: LogLevel = res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info';
      writeLog(level, 'http.request', {
        requestId,
        method: req.method,
        path: pathOnly,
        status: res.statusCode,
        durationMs,
        slow: durationMs >= 1000 ? true : undefined,
      });
    });

    next();
  };
}
