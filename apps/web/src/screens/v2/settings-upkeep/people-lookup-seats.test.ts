import { afterEach, describe, expect, it, vi } from 'vitest';
import { peopleLookup } from './people-lookup.js';

// Bug sweep 22 Dec (demo re-check): the roster and ladder pickers offered "Shop Floor Board" and "Demo Admin". Those
// are sign-in seats, not people who go on duty or are told about a breakdown, so the pickers leave them out.

afterEach(() => vi.unstubAllGlobals());

describe('settings person pickers', () => {
  it('leave out the live board and admin seats, and keep everyone else', async () => {
    const people = [
      {
        id: 'p1',
        name: 'Asha',
        team: 'maintenance',
        title: 'Fitter',
        active: true,
        systemOnly: false,
      },
      {
        id: 'b1',
        name: 'Shop Floor Board',
        team: 'production',
        title: 'Live board',
        active: true,
        systemOnly: true,
      },
      {
        id: 'a1',
        name: 'Plant Admin',
        team: 'maintenance',
        title: 'Administrator',
        active: true,
        systemOnly: true,
      },
      { id: 'p2', name: 'Bina', team: 'production', title: 'Supervisor', active: true },
    ];
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(JSON.stringify({ people }), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          }),
      ),
    );
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} });
    const page = (await peopleLookup.transport(peopleLookup.path, undefined)) as {
      items: { id: string }[];
    };
    expect(page.items.map((person) => person.id)).toEqual(['p1', 'p2']);
  });
});
