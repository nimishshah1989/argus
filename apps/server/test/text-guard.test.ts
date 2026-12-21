import Fastify from 'fastify';
import { describe, expect, it } from 'vitest';
import { nulAt, registerTextGuard } from '../src/kernel/index.js';

describe('NUL characters never reach the database', () => {
  it('finds a NUL in nested values and keys, and ignores uploads', () => {
    expect(nulAt({ a: [{ b: 'ok' }, { c: 'x\u0000' }] })).toBe('a.1.c');
    expect(nulAt({ ['k\u0000']: 1 })).toBe('k\u0000');
    expect(nulAt('\u0000')).toBe('');
    expect(nulAt({ a: 'fine', n: 3, z: null })).toBeNull();
    expect(nulAt(Buffer.from([0, 0, 0]))).toBeNull();
  });

  it('answers 422 validation, naming the field', async () => {
    const app = Fastify();
    registerTextGuard(app);
    app.post('/x', async () => ({ ok: true }));
    const bad = await app.inject({ method: 'POST', url: '/x?q=a%00', payload: { name: 'ok' } });
    expect(bad.statusCode).toBe(422);
    expect(bad.json()).toMatchObject({ error: { code: 'validation', field: 'q' } });
    const body = await app.inject({ method: 'POST', url: '/x', payload: { name: 'a\u0000' } });
    expect(body.json()).toMatchObject({ error: { field: 'name' } });
    const good = await app.inject({ method: 'POST', url: '/x', payload: { name: 'ok' } });
    expect(good.statusCode).toBe(200);
  });
});
