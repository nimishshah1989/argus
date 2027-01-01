import { describe, expect, it } from 'vitest';
import { merged, type RequestRow } from './kinds.js';

const row = (id: string, sortAt: string, kind: RequestRow['kind'] = 'leave'): RequestRow => ({
  kind,
  id,
  personName: 'Person 001',
  title: 'Casual leave',
  detail: '',
  status: 'waiting',
  waitingOn: null,
  trail: null,
  note: null,
  sortAt,
  openTo: null,
  canSign: false,
  canCancel: false,
});

/** My requests (Nimish, 1 Jan 2027: leave, travel and expenses are one thing): one list, newest first. */
describe('My requests', () => {
  it('puts every kind in one list, newest first', () => {
    const list = merged([
      [row('a', '2027-01-01T08:00:00Z'), row('c', '2027-01-03T08:00:00Z')],
      [row('b', '2027-01-02T08:00:00Z', 'travel')],
    ]);
    expect(list.map((r) => r.id)).toEqual(['c', 'b', 'a']);
  });
});
