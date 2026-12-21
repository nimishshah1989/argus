import Fastify from 'fastify';
import { describe, expect, it } from 'vitest';
import { replyError } from '../src/app.js';
import { badTextStatus, isBadTextInput } from '../src/kernel/index.js';

// ADR 0240: the readiness fuzzer found routes answering 500 when Postgres could not read an id (SQLSTATE 22P02).
const pgBadText = () =>
  Object.assign(new Error('invalid input syntax for type uuid: "WR-1"'), { code: '22P02' });

describe('a value Postgres cannot read', () => {
  it('is told apart from other database errors', () => {
    expect(isBadTextInput(pgBadText())).toBe(true);
    expect(isBadTextInput(Object.assign(new Error('x'), { code: '57014' }))).toBe(false);
    expect(isBadTextInput(null)).toBe(false);
  });

  it('is 404 when a path id is not a uuid, else 422', () => {
    expect(badTextStatus({ id: 'WR-1' })).toBe(404);
    expect(badTextStatus({ id: '👍' })).toBe(404);
    expect(badTextStatus({ id: '3a2ae416-38f6-4c0b-8f38-2700220d336a' })).toBe(422);
    expect(badTextStatus(undefined)).toBe(422);
  });

  it('answers in the apiError shape and never 500', async () => {
    const app = Fastify();
    app.setErrorHandler(replyError);
    app.get('/api/v1/tickets/:id', async () => {
      throw pgBadText();
    });
    app.get('/api/v1/tickets', async () => {
      throw pgBadText();
    });
    const byRef = await app.inject({ method: 'GET', url: '/api/v1/tickets/WR-1' });
    expect(byRef.statusCode).toBe(404);
    expect(byRef.json()).toEqual({ error: { code: 'not_found', message: 'Not found' } });
    const byQuery = await app.inject({ method: 'GET', url: '/api/v1/tickets?machineId=x' });
    expect(byQuery.statusCode).toBe(422);
    expect(byQuery.json().error.code).toBe('validation');
    await app.close();
  });
});
