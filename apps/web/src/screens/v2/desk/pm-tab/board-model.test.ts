import { describe, expect, it } from 'vitest';
import type { PmDate } from '../../pm-dates/model.js';
import { boardOf, cardsOf, inWindow, WINDOWS } from './board-model.js';
import { PM_SECTIONS, type PmRow, type PmSection } from './model.js';

const TODAY = '2026-12-23';

const row = (
  id: string,
  stage: PmDate['stage'],
  plannedOn: string,
  extra: Partial<PmDate> & { signoffPending?: boolean } = {},
): PmRow => ({
  item: {
    id,
    machineId: `m-${id}`,
    machineCode: `TC-${id}`,
    cell: 'Cell A',
    plannedOn,
    toleranceDays: 7,
    stage,
    doneOn: null,
    assignments: [],
    ticket: null,
    ...extra,
  } as PmDate,
  step: 'open',
  inDays: Math.round((Date.parse(plannedOn) - Date.parse(TODAY)) / 86_400_000),
  late: false,
  startFrom: null,
});

const sections = (rows: Partial<Record<PmSection, PmRow[]>>): Record<PmSection, PmRow[]> =>
  Object.fromEntries(PM_SECTIONS.map((s) => [s, rows[s] ?? []])) as Record<PmSection, PmRow[]>;

const ids = (cards: { item: { id: string } }[]) => cards.map((c) => c.item.id);

describe('the PM flow board', () => {
  const tab = sections({
    waiting: [
      row('late-ask', 'notified', '2026-12-20'),
      row('soon-ask', 'proposed', '2026-12-26'),
      row('far-ask', 'proposed', '2027-01-20'),
    ],
    due: [row('locked-today', 'assigned', TODAY), row('raised', 'in_progress', '2026-12-24')],
    agreed: [row('agreed', 'confirmed', '2027-01-02'), row('tomorrow', 'locked', '2026-12-24')],
    working: [row('working', 'in_progress', '2026-12-22')],
    done: [
      row('signed', 'done', '2026-12-18', { doneOn: '2026-12-19' }),
      row('unsigned', 'done', '2026-12-19', { doneOn: '2026-12-20', signoffPending: true }),
    ],
  });

  it('puts each PM in the column of its step, soonest first', () => {
    const cards = cardsOf(tab);
    expect(ids(cards.waiting)).toEqual(['late-ask', 'soon-ask', 'far-ask']);
    expect(ids(cards.approved)).toEqual(['agreed']);
    // A job raised but not started waits with the scheduled PMs; only a started one is being worked.
    expect(ids(cards.scheduled)).toEqual(['locked-today', 'raised', 'tomorrow']);
    expect(ids(cards.working)).toEqual(['working']);
    expect(ids(cards.signoff)).toEqual(['unsigned']);
    expect(ids(cards.done)).toEqual(['signed']);
  });

  it('counts each window from the cards it shows', () => {
    for (const window of WINDOWS) {
      const board = boardOf(tab, TODAY, window);
      const shown = board.columns.waiting.length + board.columns.approved.length;
      expect(shown + board.columns.scheduled.length).toBe(board.counts[window]);
    }
    expect(boardOf(tab, TODAY, 'all').counts).toEqual({
      all: 6,
      overdue: 1,
      today: 1,
      tomorrow: 2,
      week: 4,
      fortnight: 5,
    });
  });

  it('keeps the work and sign-off columns whole under any window', () => {
    const board = boardOf(tab, TODAY, 'overdue');
    expect(ids(board.columns.working)).toEqual(['working']);
    expect(ids(board.columns.signoff)).toEqual(['unsigned']);
    expect(ids(board.columns.scheduled)).toEqual([]);
  });

  it('lists the PMs due within 7 days that production has not agreed, and counts the later ones', () => {
    const board = boardOf(tab, TODAY, 'all');
    expect(ids(board.unapproved)).toEqual(['late-ask', 'soon-ask']);
    expect(board.later).toBe(1);
    expect(board.laterFrom).toBe('2027-01-07');
  });

  it('reads its windows from the plant day', () => {
    expect(inWindow('week', '2026-12-29', TODAY)).toBe(true);
    expect(inWindow('week', '2026-12-30', TODAY)).toBe(false);
    expect(inWindow('fortnight', '2027-01-06', TODAY)).toBe(true);
    expect(inWindow('fortnight', '2027-01-07', TODAY)).toBe(false);
    expect(inWindow('overdue', '2026-12-22', TODAY)).toBe(true);
  });
});
