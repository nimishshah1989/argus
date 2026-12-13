// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearToken, headerOf, setToken } from './client.js';

// headerOf: one HEAD with the saved session; a header or null, never a throw or a sign-out.

const asked: { url: string; init: RequestInit }[] = [];
const answer = (response: Response | Error) =>
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
    asked.push({ url, init });
    return response instanceof Error ? Promise.reject(response) : Promise.resolve(response);
  });

afterEach(() => {
  vi.unstubAllGlobals();
  asked.length = 0;
  clearToken();
});

describe('headerOf', () => {
  it('sends HEAD with the saved token, uncached, and answers the header', async () => {
    setToken('token-1');
    answer(new Response(null, { status: 204, headers: { 'x-figures-version': 'run-a' } }));
    expect(await headerOf('/api/v1/analytics/figures', 'x-figures-version')).toBe('run-a');
    expect(asked[0]?.init.method).toBe('HEAD');
    expect(asked[0]?.init.cache).toBe('no-store');
    expect(new Headers(asked[0]?.init.headers).get('authorization')).toBe('Bearer token-1');
  });

  it('answers null for a refusal, a missing header or a lost connection', async () => {
    answer(new Response(null, { status: 401, headers: { 'x-figures-version': 'run-a' } }));
    expect(await headerOf('/x', 'x-figures-version')).toBeNull();
    answer(new Response(null, { status: 204 }));
    expect(await headerOf('/x', 'x-figures-version')).toBeNull();
    answer(new TypeError('Failed to fetch'));
    expect(await headerOf('/x', 'x-figures-version')).toBeNull();
  });
});
