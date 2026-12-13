import { QueryClient } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';

// The open screen's version watch: it calls back only when the server's kept run moves, never on the first answer
// and never on an answer without the header.

const server = vi.hoisted(() => ({ versions: [] as (string | null)[], asked: [] as string[] }));
vi.mock('./data/index.js', () => ({
  headerOf: async (path: string, header: string) => {
    server.asked.push(`HEAD ${path} ${header}`);
    const version = server.versions.length > 0 ? server.versions.shift() : 'last';
    return version === null ? null : (version ?? 'last');
  },
}));

const { figuresVersionQuery, watchFiguresVersion } = await import('./figures-version.js');

afterEach(() => {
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
    expect(server.asked[0]).toBe('HEAD /api/v1/analytics/figures?only=version x-figures-version');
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
    expect(server.asked[0]).toBe(
      'HEAD /api/v1/analytics/figures?only=version&years=2022-2026 x-figures-version',
    );
    await refetch(client, '2022-2026');
    expect(moves).toBe(0);
    await refetch(client, '2022-2026');
    expect(moves).toBe(1);
    stop();
  });

  it('keeps each year choice apart: a move in one never calls the other back', async () => {
    const client = new QueryClient();
    let all = 0;
    let span = 0;
    server.versions = ['all-1', 'span-1'];
    const stopAll = watchFiguresVersion(client, 'all', () => (all += 1));
    const stopSpan = watchFiguresVersion(client, '2024', () => (span += 1));
    await vi.waitFor(() => expect(server.asked).toHaveLength(2));
    await settle();
    server.versions = ['all-2'];
    await refetch(client, 'all');
    expect([all, span]).toEqual([1, 0]);
    stopAll();
    stopSpan();
  });

  // TanStack Query never runs a refetch interval outside a browser (no window), so the 5 s poll itself is checked by
  // its setting here; in a browser it also pauses while the tab is hidden.
  it('asks every five seconds', () => {
    expect(figuresVersionQuery(null).refetchInterval).toBe(5_000);
  });
});
