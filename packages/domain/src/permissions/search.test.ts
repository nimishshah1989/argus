import { describe, expect, it } from 'vitest';
import type { Role } from '../types.js';
import { searchScope } from './search.js';

const scope = (role: Role) => searchScope({ role });

describe('what a login may search', () => {
  it.each(['operator', 'technician'] as const)(
    '%s finds machines and tickets, not people',
    (role) => {
      expect(scope(role)).toEqual({ machines: true, tickets: true, people: false });
    },
  );

  it.each(['supervisor', 'head', 'plant_head', 'admin'] as const)(
    '%s finds machines, tickets and people',
    (role) => {
      expect(scope(role)).toEqual({ machines: true, tickets: true, people: true });
    },
  );

  it('the TV board searches nothing', () => {
    expect(scope('board')).toEqual({ machines: false, tickets: false, people: false });
  });
});
