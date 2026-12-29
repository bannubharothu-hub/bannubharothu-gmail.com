import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { after, describe, it } from 'node:test';

import { isOriginAllowed, isTempStoragePath, validateRuntimeConfig } from '../server/config';
import { sanitizeLogMeta } from '../server/logger';
import { acquireInstanceLock, releaseInstanceLock, verifyStorageAvailability } from '../server/store';

const tempDirs: string[] = [];
function makeTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

async function getFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      srv.close(() => {
        if (addr && typeof addr === 'object') resolve(addr.port);
        else reject(new Error('Could not allocate free port'));
      });
    });
    srv.on('error', reject);
  });
}

async function waitForReady(url: string, timeoutMs = 8000): Promise<Response> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return res;
    } catch {
      // Server still booting
    }
    await new Promise((r) => setTimeout(r, 120));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

function runServerUntilExit(env: Record<string, string | undefined>, timeoutMs = 6000) {
  return new Promise<{ code: number | null; output: string }>((resolve) => {
    const child = spawn(process.execPath, ['server.mjs'], {
      cwd: process.cwd(),
      env: { ...process.env, ...env },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let output = '';
    child.stdout.on('data', (chunk) => {
      output += chunk.toString();
    });
    child.stderr.on('data', (chunk) => {
      output += chunk.toString();
    });
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      resolve({ code: null, output: `${output}\n[TIMEOUT]` });
    }, timeoutMs);
    child.on('exit', (code) => {
      clearTimeout(timer);
      resolve({ code, output });
    });
  });
}

after(() => {
  releaseInstanceLock();
  for (const dir of tempDirs) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('Phase 3 Production Deployment & Infrastructure Verification', () => {
  describe('1. Startup Environment Configuration Validation', () => {
    it('rejects missing, placeholder, and weak production variables', () => {
      const missing = validateRuntimeConfig({ NODE_ENV: 'production' });
      assert.ok(missing.errors.some((e) => e.includes('GEMINI_API_KEY')));
      assert.ok(missing.errors.some((e) => e.includes('SESSION_SECRET')));

      const weak = validateRuntimeConfig({
        NODE_ENV: 'production',
        GEMINI_API_KEY: 'MY_GEMINI_API_KEY',
        SESSION_SECRET: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
        ALLOWED_ORIGINS: '*',
        PORT: '99999',
      });
      assert.ok(weak.errors.some((e) => e.includes('placeholder')));
      assert.ok(weak.errors.some((e) => e.includes('entropy')));
      assert.ok(weak.errors.some((e) => e.includes('Wildcard')));
      assert.ok(weak.errors.some((e) => e.includes('PORT')));

      const badEnv = validateRuntimeConfig({ NODE_ENV: 'staging-invalid' });
      assert.ok(badEnv.errors.some((e) => e.includes('NODE_ENV')));
    });

    it('accepts strong production configuration and detects temporary storage paths', () => {
      const validSecret = crypto.randomBytes(32).toString('hex');
      const cfg = validateRuntimeConfig({
        NODE_ENV: 'production',
        PORT: '4000',
        GEMINI_API_KEY: 'prod-validation-key-sample-0001',
        SESSION_SECRET: validSecret,
        APP_URL: 'https://app.example.com/',
        ALLOWED_ORIGINS: 'https://admin.example.com, https://shop.example.com/',
        ONE_VISION_DATA_DIR: '/var/lib/one-vision/data',
      });
      assert.equal(cfg.errors.length, 0);
      assert.equal(cfg.isProduction, true);
      assert.equal(cfg.port, 4000);
      assert.equal(cfg.isTempStorage, false);
      assert.deepEqual(cfg.allowedOrigins.sort(), [
        'https://admin.example.com',
        'https://app.example.com',
        'https://shop.example.com',
      ]);

      assert.equal(isTempStoragePath(os.tmpdir()), true);
      assert.equal(isTempStoragePath('/tmp/test-data'), true);
      assert.equal(isTempStoragePath('/var/lib/one-vision'), false);
    });

    it('enforces exact CORS origin matching without wildcard fallback', () => {
      const allowed = ['https://trusted.example.com'];
      assert.equal(isOriginAllowed(undefined, 'api.example.com', true, allowed), true);
      assert.equal(isOriginAllowed('https://trusted.example.com', 'api.example.com', true, allowed), true);
      assert.equal(isOriginAllowed('https://api.example.com', 'api.example.com', true, allowed), true);
      assert.equal(isOriginAllowed('https://evil.example.com', 'api.example.com', true, allowed), false);
      assert.equal(isOriginAllowed('null', 'api.example.com', true, allowed), false);
      assert.equal(isOriginAllowed('*', 'api.example.com', true, allowed), false);
    });
  });

  describe('2. Structured Logger Secret Redaction', () => {
    it('redacts passwords, tokens, authorization headers, API keys, and query secrets', () => {
      const sanitized = sanitizeLogMeta({
        event: 'auth.test',
        password: 'SuperSecretPassword!',
        nested: {
          sessionSecret: 'abc123',
          apiKey: 'AIzaSyFakeKeyValue123456789012',
          authorization: 'Bearer header.payload.sig',
          note: 'call failed with Bearer xyz.123.abc and key=secret999',
        },
        okField: 'visible',
      }) as any;

      assert.equal(sanitized.okField, 'visible');
      assert.equal(sanitized.password, '[REDACTED]');
      assert.equal(sanitized.nested.sessionSecret, '[REDACTED]');
      assert.equal(sanitized.nested.apiKey, '[REDACTED]');
      assert.equal(sanitized.nested.authorization, '[REDACTED]');
      assert.equal(String(sanitized.nested.note).includes('xyz.123.abc'), false);
      assert.equal(String(sanitized.nested.note).includes('secret999'), false);
    });
  });

  describe('3. Storage Availability & Single-Instance Lock Safeguards', () => {
    it('verifies writable storage, blocks concurrent active PID lock, and recovers stale locks', () => {
      const dir = makeTempDir('one-vision-lock-');
      const prevDir = process.env.ONE_VISION_DATA_DIR;
      process.env.ONE_VISION_DATA_DIR = dir;
      try {
        const avail = verifyStorageAvailability();
        assert.equal(avail.accessible, true);
        assert.equal(avail.writable, true);
        assert.equal(avail.isTempStorage, true);

        // Simulate an active different process holding the lock
        const lockPath = path.join(dir, '.instance.lock');
        fs.writeFileSync(
          lockPath,
          JSON.stringify({ pid: process.ppid, hostname: os.hostname(), startedAt: new Date().toISOString() }),
          'utf8'
        );
        const blocked = acquireInstanceLock();
        assert.equal(blocked.ok, false);

        // Simulate a stale lock from a dead PID -> should recover automatically
        fs.writeFileSync(
          lockPath,
          JSON.stringify({ pid: 999999, hostname: os.hostname(), startedAt: new Date().toISOString() }),
          'utf8'
        );
        const recovered = acquireInstanceLock();
        assert.equal(recovered.ok, true);
        assert.equal(fs.existsSync(lockPath), true);

        releaseInstanceLock();
        assert.equal(fs.existsSync(lockPath), false);
      } finally {
        releaseInstanceLock();
        if (prevDir !== undefined) process.env.ONE_VISION_DATA_DIR = prevDir;
        else delete process.env.ONE_VISION_DATA_DIR;
      }
    });
  });

  describe('4. Production Bundle Runtime Checks (Security Headers, CORS, Probes, Lock, Rate Limit, SIGTERM)', () => {
    it('refuses to start node server.mjs in production with missing/weak secrets', async () => {
      assert.equal(fs.existsSync(path.resolve(process.cwd(), 'server.mjs')), true, 'Run npm run build:server before Phase 3 tests');
      const dataDir = makeTempDir('one-vision-bad-cfg-');
      const port = await getFreePort();
      const result = await runServerUntilExit({
        NODE_ENV: 'production',
        PORT: String(port),
        ONE_VISION_DATA_DIR: dataDir,
        GEMINI_API_KEY: '',
        SESSION_SECRET: 'weak',
      });
      assert.notEqual(result.code, 0);
      assert.ok(result.output.includes('config.invalid'));
      assert.equal(result.output.includes('weak'), false, 'Logs must not echo rejected secret values');
    });

    it('boots production bundle, enforces headers/CORS/lock/rate-limit, and shuts down cleanly on SIGTERM', async () => {
      const dataDir = makeTempDir('one-vision-prod-');
      const port = await getFreePort();
      const sessionSecret = crypto.randomBytes(32).toString('hex');
      const child = spawn(process.execPath, ['server.mjs'], {
        cwd: process.cwd(),
        env: {
          ...process.env,
          NODE_ENV: 'production',
          PORT: String(port),
          ONE_VISION_DATA_DIR: dataDir,
          GEMINI_API_KEY: 'prod-smoke-test-placeholder-check',
          SESSION_SECRET: sessionSecret,
          ALLOWED_ORIGINS: 'https://trusted.example.com',
          API_RATE_LIMIT_MAX: '8',
          LOG_LEVEL: 'info',
        },
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      let logs = '';
      child.stdout.on('data', (c) => {
        logs += c.toString();
      });
      child.stderr.on('data', (c) => {
        logs += c.toString();
      });

      const base = `http://127.0.0.1:${port}`;
      try {
        await waitForReady(`${base}/api/health`);

        // 1. Health & Readiness probes
        const healthRes = await fetch(`${base}/api/health`);
        assert.equal(healthRes.status, 200);
        const healthBody = (await healthRes.json()) as any;
        assert.equal(healthBody.data.status, 'ok');
        assert.equal(healthBody.data.singleServerOnly, true);
        assert.equal(healthBody.data.tempStorageWarning, true);
        assert.equal(JSON.stringify(healthBody).includes(sessionSecret), false);
        assert.equal(JSON.stringify(healthBody).includes(dataDir), false);

        const readyRes = await fetch(`${base}/api/ready`);
        assert.equal(readyRes.status, 200);
        const readyBody = (await readyRes.json()) as any;
        assert.equal(readyBody.data.status, 'ready');
        assert.equal(readyBody.data.checks.singleInstanceLockHeld, true);
        assert.equal(readyBody.data.checks.storageWritable, true);

        // 2. Production security headers (including HSTS behind HTTPS proxy header)
        const secRes = await fetch(`${base}/`, { headers: { 'X-Forwarded-Proto': 'https' } });
        assert.equal(secRes.status, 200);
        assert.equal(secRes.headers.get('x-powered-by'), null);
        assert.equal(secRes.headers.get('x-content-type-options'), 'nosniff');
        assert.equal(secRes.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
        assert.equal(secRes.headers.get('x-dns-prefetch-control'), 'off');
        assert.equal(secRes.headers.get('x-permitted-cross-domain-policies'), 'none');
        assert.ok(secRes.headers.get('strict-transport-security')?.includes('max-age=31536000'));
        assert.ok(secRes.headers.get('content-security-policy')?.includes("default-src 'self'"));
        assert.ok(secRes.headers.get('x-request-id'));

        // 3. Strict CORS enforcement
        const blockedCors = await fetch(`${base}/api/health`, {
          headers: { Origin: 'https://evil.example.com' },
        });
        assert.equal(blockedCors.status, 403);

        const preflightOk = await fetch(`${base}/api/auth/me`, {
          method: 'OPTIONS',
          headers: { Origin: 'https://trusted.example.com' },
        });
        assert.equal(preflightOk.status, 204);
        assert.equal(preflightOk.headers.get('access-control-allow-origin'), 'https://trusted.example.com');

        // 4. Second instance against same dataDir must fail fast
        const secondPort = await getFreePort();
        const second = await runServerUntilExit({
          NODE_ENV: 'production',
          PORT: String(secondPort),
          ONE_VISION_DATA_DIR: dataDir,
          GEMINI_API_KEY: 'prod-smoke-test-placeholder-check',
          SESSION_SECRET: sessionSecret,
        });
        assert.notEqual(second.code, 0);
        assert.ok(second.output.includes('storage.lock_failed'));

        // 5. Global API rate limiting triggers 429 + Retry-After while /api/health stays responsive
        let hit429 = false;
        let retryAfter: string | null = null;
        for (let i = 0; i < 12; i++) {
          const r = await fetch(`${base}/api/auth/me`);
          if (r.status === 429) {
            hit429 = true;
            retryAfter = r.headers.get('retry-after');
            break;
          }
        }
        assert.equal(hit429, true, 'Expected global API rate limiter to return 429');
        assert.ok(retryAfter && Number(retryAfter) >= 1);
        assert.equal((await fetch(`${base}/api/health`)).status, 200);

        // 6. Graceful shutdown via SIGTERM releases instance lock and exits cleanly (0)
        const exitCode = await new Promise<number | null>((resolve) => {
          const timer = setTimeout(() => resolve(null), 5000);
          child.once('exit', (code) => {
            clearTimeout(timer);
            resolve(code);
          });
          child.kill('SIGTERM');
        });
        assert.equal(exitCode, 0, `Expected graceful SIGTERM exit code 0, got ${exitCode}`);
        assert.equal(fs.existsSync(path.join(dataDir, '.instance.lock')), false, 'Instance lock must be released on shutdown');

        // 7. Logs must be structured JSON without secrets
        assert.equal(logs.includes(sessionSecret), false);
        assert.equal(logs.includes('prod-smoke-test-placeholder-check'), false);
        assert.ok(logs.includes('"event":"server.started"'));
        assert.ok(logs.includes('"event":"server.shutdown_complete"'));
      } finally {
        if (child.exitCode === null) {
          child.kill('SIGKILL');
        }
      }
    });
  });
});
