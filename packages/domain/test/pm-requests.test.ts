import { describe, expect, it } from 'vitest';
import {
  canAnswerPmRequest,
  canAskOnPm,
  pmStillOpen,
  pmTakesAnswer,
  pmTakesRequests,
} from '../src/pm-requests.js';
import type { ActorContext, Role } from '../src/index.js';

/** ADR 0316: who writes and who answers a request on a planned PM, and until when. */
const ROLES: Role[] = [
  'operator',
  'technician',
  'supervisor',
  'head',
  'plant_head',
  'admin',
  'board',
];
const actor = (role: Role, over: Partial<ActorContext> = {}): ActorContext => ({
  role,
  loginId: 'login-1',
  personId: 'person-1',
  shared: false,
  ...over,
});
const who = (check: (ctx: ActorContext) => boolean): Role[] => ROLES.filter((r) => check(actor(r)));

describe('production asks, maintenance answers', () => {
  it('by the plant defaults', () => {
    expect(who((ctx) => canAskOnPm(ctx, 'Cell 1'))).toEqual([
      'operator',
      'supervisor',
      'plant_head',
      'admin',
    ]);
    expect(who(canAnswerPmRequest)).toEqual(['technician', 'supervisor', 'head', 'admin']);
  });

  it('a login with a cell asks only there; it follows what the access map gives a role', () => {
    expect(canAskOnPm(actor('operator', { cell: 'Cell 1' }), 'Cell 1')).toBe(true);
    expect(canAskOnPm(actor('operator', { cell: 'Cell 1' }), 'Cell 2')).toBe(false);
    expect(canAskOnPm(actor('supervisor', { cell: 'Cell 1' }), null)).toBe(false);
    expect(canAskOnPm(actor('plant_head', { cell: 'Cell 1' }), 'Cell 2')).toBe(true);
    expect(canAskOnPm(actor('operator', { grants: [] }), 'Cell 1')).toBe(false);
    expect(canAnswerPmRequest(actor('technician', { grants: ['tickets.work'] }))).toBe(false);
  });
});

describe('until when', () => {
  it('a PM takes requests while it is open and has room', () => {
    expect(pmStillOpen('in_progress')).toBe(true);
    expect(pmTakesRequests('in_progress', 19)).toBe(true);
    expect(pmTakesRequests('in_progress', 20)).toBe(false);
    for (const stage of ['done', 'missed', 'cancelled'] as const)
      expect(pmTakesRequests(stage, 0), stage).toBe(false);
  });

  it('an answer changes while the PM is open; after it is done only a missing one is added', () => {
    expect(pmTakesAnswer('assigned', { answer: 'Done' })).toBe(true);
    expect(pmTakesAnswer('done', { answer: 'Done' })).toBe(false);
    expect(pmTakesAnswer('done', { answer: null })).toBe(true);
    expect(pmTakesAnswer('missed', { answer: null })).toBe(false);
  });
});
