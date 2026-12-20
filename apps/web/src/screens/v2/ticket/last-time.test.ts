import { describe, expect, it } from 'vitest';
import type { Ticket, TicketDetail } from '../../../api.js';
import { lastTimeOf, previousOf, verdictOf, wantsLastTime } from './last-time.js';

const ticket = (over: Partial<Ticket>): Ticket =>
  ({
    id: 'now',
    ref: 'T-9',
    problem: 'Spindle alarm',
    kind: 'stopped',
    status: 'open',
    machineId: 'm1',
    reportedAt: '2026-12-20T09:00:00Z',
    closedAt: null,
    closeNote: null,
    closedByPersonId: null,
    figures: null,
    ...over,
  }) as Ticket;

describe('wantsLastTime', () => {
  it('is on a breakdown or support call on a machine until it closes', () => {
    expect(wantsLastTime(ticket({}))).toBe(true);
    expect(wantsLastTime(ticket({ status: 'working' }))).toBe(true);
    expect(wantsLastTime(ticket({ kind: 'support', status: 'waiting' }))).toBe(true);
    expect(wantsLastTime(ticket({ status: 'closed' }))).toBe(false);
    expect(wantsLastTime(ticket({ kind: 'general' }))).toBe(false);
    expect(wantsLastTime(ticket({ machineId: null }))).toBe(false);
  });
});

describe('previousOf', () => {
  const current = ticket({});
  it('takes the latest closed breakdown on the same machine reported before this one', () => {
    const older = ticket({ id: 'a', status: 'closed', reportedAt: '2026-12-01T09:00:00Z' });
    const newer = ticket({ id: 'b', status: 'closed', reportedAt: '2026-12-10T09:00:00Z' });
    const after = ticket({ id: 'c', status: 'closed', reportedAt: '2026-12-20T10:00:00Z' });
    const other = ticket({
      id: 'd',
      status: 'closed',
      machineId: 'm2',
      reportedAt: '2026-12-15T09:00:00Z',
    });
    const work = ticket({
      id: 'e',
      status: 'closed',
      kind: 'general',
      reportedAt: '2026-12-16T09:00:00Z',
    });
    expect(previousOf(current, [older, after, other, work, newer])?.id).toBe('b');
  });

  it('is null when the machine has none, and never the ticket itself', () => {
    expect(previousOf(current, [])).toBeNull();
    expect(previousOf(current, [ticket({ status: 'closed' })])).toBeNull();
  });
});

describe('verdictOf', () => {
  it('calls the same words, or glossary spellings of them, the same problem', () => {
    expect(verdictOf('Spindle alarm 2041', 'spindle alarm on screen')).toBe('repeat');
  });
  it('calls different words a new kind of problem', () => {
    expect(verdictOf('Coolant pump noisy', 'Door interlock fault')).toBe('new');
  });
  it('is unsure when a problem has no telling words', () => {
    expect(verdictOf('not working', 'Door interlock fault')).toBe('unsure');
  });
});

describe('lastTimeOf', () => {
  const detail = (over: Partial<TicketDetail>): TicketDetail =>
    ({
      ticket: ticket({
        id: 'p',
        ref: 'T-5',
        status: 'closed',
        problem: 'Door interlock fault',
        closeNote: 'Reset the switch',
        closedByPersonId: 'p3',
        figures: { repairMin: 40 } as Ticket['figures'],
      }),
      report: null,
      people: [],
      ...over,
    }) as TicketDetail;

  it('reads the report first: action, spares, repair time, done-by before supported-by', () => {
    const last = lastTimeOf(
      ticket({ problem: 'Door interlock again' }),
      detail({
        report: {
          problem: 'Door interlock switch broken',
          correctiveAction: 'Replaced the switch',
          spareUsed: 'Interlock switch',
          repairMin: 75,
          people: [
            { personId: 'p2', role: 'supported' },
            { personId: 'p1', role: 'done' },
          ],
        } as TicketDetail['report'],
      }),
    );
    expect(last).toMatchObject({
      ref: 'T-5',
      problem: 'Door interlock switch broken',
      action: 'Replaced the switch',
      spares: 'Interlock switch',
      repairMin: 75,
      people: [
        { personId: 'p1', support: false },
        { personId: 'p2', support: true },
      ],
      verdict: 'repeat',
    });
  });

  it('without a report: the close note, the figures and who closed it', () => {
    const last = lastTimeOf(ticket({ problem: 'Coolant pump noisy' }), detail({}));
    expect(last).toMatchObject({
      action: 'Reset the switch',
      spares: null,
      repairMin: 40,
      people: [{ personId: 'p3', support: false }],
      verdict: 'new',
    });
  });
});
