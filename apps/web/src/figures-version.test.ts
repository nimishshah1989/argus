import { QueryClient } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// The open screen's version watch: it calls back only when the server's kept run moves, never on the first answer
// and never on an answer without the header.

const server = vi.hoisted(() => ({ versions: [] as (string | null)[], asked: [] as string[] }));
vi.mock('./data/index.js', () => ({ getToken: () => 'token-1' }));

const { figuresVersionQuery, watchFiguresVersion } = await import('./figures-version.js');

beforeEach(() => {
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
    server.asked.push(`${init.method} ${url} ${new Headers(init.headers).get('authorization')}`);
    const version = server.versions.length > 0 ? server.versions.shift() : 'last';
    const headers: Record<string, string> =
      version === null ? {} : { 'x-figures-version': version ?? 'last' };
    return Promise.resolve(new Response(null, { status: 204, headers }));
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  server.versions = [];
  server.asked = [];
});

const settle = () => new Promise((resolve) => setTimeout(resolve, 5));
/** Refetch, then let the observer's batched notification run. */
const refetch = async (client: QueryClient, years: string | null) => {
  await client.refetchQueries({ queryKey: figuresVersionQuery(years).queryKey });
  await settle();
};

describe('watchFiguresVersion', () => {
  it('stays quiet on the first answer and on an unchanged one, and calls back once per move', async () => {
    server.versions = ['run-a', 'run-a', 'run-b', 'run-b', 'run-c'];
    const client = new QueryClient();
    let moves = 0;
    const stop = watchFiguresVersion(client, null, () => (moves += 1));
    await vi.waitFor(() => expect(server.asked).toHaveLength(1));
    await settle();
    expect(server.asked[0]).toBe('HEAD /api/v1/analytics/figures Bearer token-1');
    expect(moves).toBe(0);
    await refetch(client, null);
    expect(moves).toBe(0);
    await refetch(client, null);
    expect(moves).toBe(1);
    await refetch(client, null);
    expect(moves).toBe(1);
    stop();
    await refetch(client, null);
    expect(moves).toBe(1);
  });

  it('counts a first run kept after nothing was kept, and ignores an answer without the header', async () => {
    server.versions = ['none', null, 'run-a'];
    const client = new QueryClient();
    let moves = 0;
    const stop = watchFiguresVersion(client, '2022-2026', () => (moves += 1));
    await vi.waitFor(() => expect(server.asked).toHaveLength(1));
    await settle();
    expect(server.asked[0]).toBe('HEAD /api/v1/analytics/figures?years=2022-2026 Bearer token-1');
    await refetch(client, '2022-2026');
    expect(moves).toBe(0);
    await refetch(client, '2022-2026');
    expect(moves).toBe(1);
    stop();
  });

  it('asks every five seconds', () => {
    expect(figuresVersionQuery(null).refetchInterval).toBe(5_000);
  });
});
