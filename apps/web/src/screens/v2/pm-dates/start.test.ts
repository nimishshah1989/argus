// "Start the job now" is one press (roles check, 23 Dec): the job is raised and the work starts for whoever pressed,
// unless other people were put on the date. A refused start of work leaves the job raised.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { movePmDate } from './api.js';

const ME = 'person-me';
const OTHER = 'person-other';
let calls: string[] = [];
let workStatus = 200;

const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });

function serve(assignments: string[], ticketStatus = 'open') {
  vi.stubGlobal('fetch', (input: string | URL | Request, init?: RequestInit) => {
    const url = input instanceof Request ? input.url : String(input);
    calls.push(`${init?.method ?? 'GET'} ${url.replace(/^https?:\/\/[^/]+/, '')}`);
    if (url.includes('/auth/me'))
      return Promise.resolve(reply(200, { user: { id: 'l', actingPersonId: ME } }));
    if (url.includes('/tickets/')) return Promise.resolve(reply(workStatus, { ticket: {} }));
    return Promise.resolve(
      reply(200, {
        id: 'd1',
        ticket: { id: 't1', ref: 'PMD-0001', status: ticketStatus },
        assignments: assignments.map((personId) => ({ personId, name: '', role: 'primary' })),
      }),
    );
  });
}
const startsWork = () => calls.includes('POST /api/v1/tickets/t1/start');

describe('movePmDate start', () => {
  beforeEach(() => {
    calls = [];
    workStatus = 200;
    const kept = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => kept.get(key) ?? null,
      setItem: (key: string, value: string) => void kept.set(key, value),
      removeItem: (key: string) => void kept.delete(key),
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('starts the work when nobody was put on the date, or the one who pressed was', async () => {
    serve([]);
    await movePmDate('d1', 'start', {});
    expect(calls[0]).toBe('POST /api/v1/pm/occurrences/d1/start');
    expect(startsWork()).toBe(true);
    calls = [];
    serve([OTHER, ME]);
    await movePmDate('d1', 'start', {});
    expect(startsWork()).toBe(true);
  });

  it('leaves the job for the people put on the date when somebody else presses', async () => {
    serve([OTHER]);
    await movePmDate('d1', 'start', {});
    expect(startsWork()).toBe(false);
  });

  it('starts nothing on a job already worked, or on another move', async () => {
    serve([], 'working');
    await movePmDate('d1', 'start', {});
    serve([]);
    await movePmDate('d1', 'lock', {});
    expect(startsWork()).toBe(false);
  });

  it('keeps the raised job when the work may not start yet', async () => {
    workStatus = 409;
    serve([]);
    await expect(movePmDate('d1', 'start', {})).resolves.toMatchObject({ ticket: { id: 't1' } });
    expect(startsWork()).toBe(true);
  });
});
