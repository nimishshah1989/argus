import { describe, expect, it } from 'vitest';
import { share } from './fuzz-share.js';

const spec = {
  paths: {
    '/api/v1/tickets': { get: {}, post: {} },
    '/api/v1/tickets/{id}': { get: {}, parameters: [] },
    '/api/v1/tickets/mine': { get: {} },
  },
};
const entry = (method: string, path: string, status: number) => ({
  request: { method, url: `http://localhost:3001${path}?x=1` },
  response: { status },
});

describe('fuzz 2xx share (docs/TESTING.md §11)', () => {
  it('counts operations that answered 2xx at least once, and 5xx answers', () => {
    const har = {
      log: {
        entries: [
          entry('GET', '/api/v1/tickets', 200),
          entry('POST', '/api/v1/tickets', 422),
          entry('GET', '/api/v1/tickets/abc', 404),
          entry('GET', '/api/v1/tickets/abc', 200),
          entry('GET', '/api/v1/tickets/mine', 500),
          entry('GET', '/elsewhere', 200),
        ],
      },
    };
    expect(share(spec, har)).toEqual({ operations: 4, with2xx: 2, serverErrors: 1 });
  });

  it('matches a fixed path before a path with an id', () => {
    const har = { log: { entries: [entry('GET', '/api/v1/tickets/mine', 204)] } };
    expect(share(spec, har).with2xx).toBe(1);
  });
});
