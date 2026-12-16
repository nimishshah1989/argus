import { describe, expect, it } from 'vitest';
import type { Emergency } from '@uptimo/shared';
import {
  byUrgency,
  eventLine,
  logSheet,
  newPressKey,
  presenceOf,
  responseSeconds,
  rings,
  since,
  whereOf,
  type Words,
} from './model.js';

const t: Words = (key, values) => (values ? `${key} ${JSON.stringify(values)}` : key);

const base: Emergency = {
  id: '00000000-0000-4000-8000-000000000001',
  kind: 'fire',
  status: 'open',
  raisedAt: '2026-12-16T03:11:07.000Z',
  raisedBy: { personId: null, name: 'Worker A' },
  machine: { id: '00000000-0000-4000-8000-000000000002', code: 'VMC-12' },
  cell: 'Cell 4',
  round: 1,
  alertedCount: 7,
  responders: [],
  firstResponseAt: null,
  closedAt: null,
  closedBy: null,
  outcome: null,
  injured: null,
  note: null,
  me: { alerted: true, responded: false, mayRespond: true, mayClose: false, mistakeUntil: null },
};
const ctx = { role: 'operator', seen: new Set<string>(), raisingHere: false };

describe('what an open emergency does to a phone (ADR 0185)', () => {
  it('rings and fills the screen for a person alerted who has not answered', () => {
    expect(presenceOf(base, ctx)).toBe('alert');
    expect(rings(['strip', 'alert'])).toBe(true);
  });

  it('stops ringing once the person answered or said "Seen", and leaves the red strip', () => {
    expect(presenceOf({ ...base, me: { ...base.me, responded: true } }, ctx)).toBe('strip');
    expect(presenceOf(base, { ...ctx, seen: new Set([base.id]) })).toBe('strip');
    expect(rings(['strip'])).toBe(false);
  });

  it('shows the strip to someone signed in who was not alerted, so nobody on the app misses it', () => {
    expect(presenceOf({ ...base, me: { ...base.me, alerted: false } }, ctx)).toBe('strip');
  });

  it('turns the board red without sound, and does nothing once closed', () => {
    expect(presenceOf(base, { ...ctx, role: 'board' })).toBe('board');
    expect(rings(['board'])).toBe(false);
    expect(presenceOf({ ...base, status: 'closed' }, ctx)).toBe('none');
  });

  it('leaves the presser alone on the raise page', () => {
    expect(presenceOf(base, { ...ctx, raisingHere: true })).toBe('none');
  });

  it('puts an alert before a strip, then the newest first', () => {
    const older = {
      e: { ...base, id: 'a', raisedAt: '2026-12-16T03:00:00.000Z' },
      presence: 'strip' as const,
    };
    const newer = { e: { ...base, id: 'b' }, presence: 'strip' as const };
    const alert = {
      e: { ...base, id: 'c', raisedAt: '2026-12-16T02:00:00.000Z' },
      presence: 'alert' as const,
    };
    const gone = { e: { ...base, id: 'd' }, presence: 'none' as const };
    expect(byUrgency([older, newer, gone, alert]).map((row) => row.e.id)).toEqual(['c', 'b', 'a']);
  });
});

describe('the words of an emergency', () => {
  it('says where from the cell and the machine, or that the place was not given', () => {
    expect(whereOf(base, t)).toBe('Cell 4 · VMC-12');
    expect(whereOf({ cell: null, machine: null }, t)).toBe('emergency.where.unknown');
  });

  it('counts time since the press in seconds, then minutes, then hours', () => {
    const at = Date.parse(base.raisedAt);
    expect(since(base.raisedAt, at + 34_000)).toBe('34 s');
    expect(since(base.raisedAt, at + 130_000)).toBe('2 min 10 s');
    expect(since(base.raisedAt, at + 3_900_000)).toBe('1 h 5 min');
  });

  it('measures the first response from the press', () => {
    expect(responseSeconds(base)).toBeNull();
    expect(responseSeconds({ ...base, firstResponseAt: '2026-12-16T03:11:19.000Z' })).toBe(12);
  });

  it('reads a round of alerts with how many have phone push', () => {
    const line = eventLine(
      {
        at: base.raisedAt,
        type: 'alerted',
        who: null,
        round: 2,
        kind: null,
        told: ['A', 'B'],
        withPush: 1,
      },
      t,
    );
    expect(line).toBe('emergency.event.alerted {"round":2,"count":2,"withPush":1}');
  });

  it('makes a press key the server accepts', () => {
    expect(newPressKey(() => 'a1b2c3d4-e5f6-4789-8abc-def012345678')).toMatch(
      /^[A-Za-z0-9_-]{8,64}$/,
    );
  });

  it('writes the log sheet with a header and one row per emergency', () => {
    const sheet = logSheet(
      [base, { ...base, status: 'closed', outcome: 'handled', injured: false }],
      t,
    );
    expect(sheet.rows).toHaveLength(3);
    expect(sheet.rows[1]?.[6]).toBe('emergency.status.open');
    expect(sheet.rows[2]?.[6]).toBe('emergency.outcome.handled');
    expect(sheet.rows[2]?.[7]).toBe('emergency.no');
  });
});
