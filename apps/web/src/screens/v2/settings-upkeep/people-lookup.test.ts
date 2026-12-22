import { afterEach, describe, expect, it, vi } from 'vitest';
import { ladderSpec } from './ladder-spec.js';
import { registersSpec } from './registers-spec.js';
import { rosterSpec } from './roster-spec.js';

// Bug sweep 22 Dec: a head may edit the duty roster and the escalation ladder, but their person pickers read the
// admin-only /api/v1/people, which refuses a head (403), so the pickers were empty and no duty line could be added.

const PEOPLE = [
  { id: 'p1', name: 'Asha', team: 'maintenance', title: 'Fitter', active: true },
  { id: 'p2', name: 'Bina', team: 'maintenance', title: 'Electrician', active: false },
];

afterEach(() => vi.unstubAllGlobals());

describe('every settings person picker reads the people a head may read', () => {
  for (const [name, spec] of [
    ['duty roster', rosterSpec],
    ['escalation ladder', ladderSpec],
    ['asset register', registersSpec],
  ] as const) {
    it(`${name}: reads /config's people, never the admin register`, async () => {
      const lookup = spec.lookups?.people;
      expect(lookup?.path).toBe('/api/v1/config');
      const fetchMock = vi.fn(
        async (_url: string | URL | Request, _init?: RequestInit) =>
          new Response(JSON.stringify({ people: PEOPLE }), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          }),
      );
      vi.stubGlobal('fetch', fetchMock);
      vi.stubGlobal('localStorage', {
        getItem: () => null,
        setItem: () => {},
        removeItem: () => {},
      });
      const page = await lookup!.transport!(lookup!.path, undefined);
      expect(String(fetchMock.mock.calls[0]?.[0])).toContain('/api/v1/config');
      expect(page).toEqual({ items: PEOPLE });
    });
  }
});
