import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import {
  PER_ADDRESS_CEILING_PER_MINUTE,
  PER_SESSION_PER_MINUTE,
  rateLimitKey,
} from '../src/kernel/index.js';
import { hashToken } from '../src/modules/identity/index.js';
import { startTestDb, type TestDb } from './harness.js';

// ADR 0070: a signed-in call counts against its session; one address has a much higher ceiling in all.
const TENANT = '10000000-0000-0000-0000-000000000001';
const PERSON = '10000000-0000-0000-0000-000000000002';
const LOGIN = '10000000-0000-0000-0000-000000000003';
const SIGN_IN_LIMIT = 60;
const HOST = 'cosmos.localhost';

let db: TestDb;
let app: Awaited<ReturnType<typeof buildApp>>;

async function newSession(): Promise<string> {
  const token = `session-${randomUUID()}`;
  await (db.admin as Pool).query(
    `INSERT INTO session (tenant_id, login_id, token_hash, expires_at)
     VALUES ($1, $2, $3, now() + interval '1 hour')`,
    [TENANT, LOGIN, hashToken(token)],
  );
  return token;
}

const call = (url: string, from: string, token?: string) =>
  app.inject({
    method: 'GET',
    url,
    remoteAddress: from,
    headers: { host: HOST, ...(token ? { authorization: `Bearer ${token}` } : {}) },
  });

async function statuses(times: number, send: () => Promise<{ statusCode: number }>) {
  const seen = new Map<number, number>();
  for (let i = 0; i < times; i++) {
    const { statusCode } = await send();
    seen.set(statusCode, (seen.get(statusCode) ?? 0) + 1);
  }
  return Object.fromEntries(seen);
}

beforeAll(async () => {
  db = await startTestDb();
  const admin = db.admin as Pool;
  await admin.query("INSERT INTO tenant (id, slug, name) VALUES ($1, 'cosmos', 'Cosmos')", [
    TENANT,
  ]);
  await admin.query(
    "INSERT INTO person (id, tenant_id, name, team, title) VALUES ($1, $2, 'Asha', 'maintenance', 'Technician')",
    [PERSON, TENANT],
  );
  await admin.query(
    `INSERT INTO login (id, tenant_id, person_id, username, password_hash, role, shared)
     VALUES ($1, $2, $3, 'asha', '!', 'technician', false)`,
    [LOGIN, TENANT, PERSON],
  );
  // The default limits, as production runs them: no `rateLimitMax` override.
  app = await buildApp({ pool: db.app, logger: false });
}, 120_000);

afterAll(async () => {
  await app.close();
  await db.stop();
});

describe('the rate-limit key', () => {
  it('names a session by a short hash of its token, never the token itself', () => {
    const token = 'a-very-secret-token';
    const request = { headers: { authorization: `Bearer ${token}` }, ip: '198.51.100.1' };
    const key = rateLimitKey(request as never);
    expect(key).toMatch(/^session:[0-9a-f]{16}$/);
    expect(key).not.toContain(token);
    expect(rateLimitKey({ headers: {}, ip: '198.51.100.1' } as never)).toBe('ip:198.51.100.1');
  });
});

describe('signed-in calls', () => {
  it('give two sessions behind one address a budget each, and 429 the one over it', async () => {
    const from = '198.51.100.41';
    const first = await newSession();
    const second = await newSession();

    expect(
      await statuses(PER_SESSION_PER_MINUTE, () => call('/api/v1/auth/me', from, first)),
    ).toEqual({
      200: PER_SESSION_PER_MINUTE,
    });
    const blocked = await call('/api/v1/auth/me', from, first);
    expect(blocked.statusCode).toBe(429);
    expect(blocked.json()).toEqual({
      error: { code: 'rate_limited', message: 'Too many requests' },
    });
    expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(0);

    // Same address, other session: its own full budget.
    expect(
      await statuses(PER_SESSION_PER_MINUTE, () => call('/api/v1/auth/me', from, second)),
    ).toEqual({
      200: PER_SESSION_PER_MINUTE,
    });
    // The first session stays over its budget from another address too: the key is the session.
    expect((await call('/api/v1/auth/me', '198.51.100.42', first)).statusCode).toBe(429);
  }, 120_000);
});

describe('calls without a session', () => {
  it('still count per address', async () => {
    const from = '198.51.100.43';
    expect(await statuses(PER_SESSION_PER_MINUTE, () => call('/api/v1/auth/me', from))).toEqual({
      401: PER_SESSION_PER_MINUTE,
    });
    const blocked = await call('/api/v1/auth/me', from);
    expect(blocked.statusCode).toBe(429);
    expect(blocked.json().error.code).toBe('rate_limited');
    expect((await call('/api/v1/auth/me', '198.51.100.44')).statusCode).toBe(401);
  }, 60_000);
});

describe('the per-address ceiling', () => {
  it('stops one address that sends a new made-up token on every call', async () => {
    const from = '198.51.100.45';
    const flood = await statuses(PER_ADDRESS_CEILING_PER_MINUTE, () =>
      call('/api/v1/no-such-address', from, `fake-${randomUUID()}`),
    );
    expect(flood).toEqual({ 404: PER_ADDRESS_CEILING_PER_MINUTE });

    // A real session behind that address is now refused too, in the usual shape.
    const session = await newSession();
    const blocked = await call('/api/v1/auth/me', from, session);
    expect(blocked.statusCode).toBe(429);
    expect(blocked.json()).toEqual({
      error: { code: 'rate_limited', message: 'Too many requests' },
    });
    expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(0);

    // Health opts out of rate limiting, the ceiling included.
    expect((await call('/api/v1/health', from)).statusCode).not.toBe(429);

    // Another address is untouched, and the refused call did not spend the session's budget.
    expect((await call('/api/v1/auth/me', '198.51.100.46', session)).statusCode).toBe(200);
  }, 180_000);
});

describe('sign-in', () => {
  it('stays at 60 a minute per address, whatever Bearer header the caller adds', async () => {
    const from = '198.51.100.47';
    const attempt = (name: string) =>
      app.inject({
        method: 'POST',
        url: '/api/v1/auth/login',
        remoteAddress: from,
        headers: {
          host: HOST,
          'content-type': 'application/json',
          authorization: `Bearer fake-${randomUUID()}`,
        },
        payload: { username: name, password: 'wrong-password' },
      });
    for (let i = 0; i < SIGN_IN_LIMIT; i++)
      expect((await attempt(`nobody-${i}`)).statusCode).toBe(401);
    const blocked = await attempt('nobody-last');
    expect(blocked.statusCode).toBe(429);
    expect(blocked.json().error.code).toBe('rate_limited');
  }, 60_000);
});
