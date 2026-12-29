import { describe, expect, it } from 'vitest';
import type { DeskActionsReply } from '@uptimo/shared';
import { boardOf } from './model.js';

const nudge = (key: string, sev: 'high' | 'med' | 'low' | 'info', extra: object = {}) => ({
  key,
  rule: 'freq' as const,
  sev,
  title: `m1 broke down`,
  machines: ['m1'],
  entries: 3,
  status: 'open' as const,
  reopened: false,
  ev: '2026-12-28',
  excluded: false,
  ack: null,
  ...extra,
});

function reply(nudges: ReturnType<typeof nudge>[], focus: unknown = null): DeskActionsReply {
  return {
    asOf: '2026-12-29',
    board: {
      asOf: '2026-12-29',
      snoozeDays: 7,
      types: {} as DeskActionsReply['board']['types'],
      nudges,
      counts: { open: 0, ack: 0, snoozed: 0, resolved: 0 },
      bySeverity: { high: 0, med: 0, low: 0, info: 0 },
      risk: [],
    },
    focus,
    notes: focus === null ? null : { period: '2027-01', notes: {} },
  };
}

const codeOf = (id: string) => (id === 'm1' ? 'VC-02' : null);

describe('Desk Actions board (ADR 0350)', () => {
  it('puts a nudge in the column its priority says, leaves good news and resolved ones out', () => {
    const board = boardOf({
      reply: reply([
        nudge('a', 'high'),
        nudge('b', 'med'),
        nudge('c', 'low'),
        nudge('d', 'info'),
        nudge('e', 'high', { status: 'resolved' }),
      ]),
      codeOf,
      me: 'Navya',
    });
    expect(board.columns.map((c) => [c.id, c.cards.length])).toEqual([
      ['fix', 1],
      ['check', 1],
      ['plan', 1],
    ]);
    expect(board.columns[0]!.cards[0]!.chips[0]!.label).toBe('VC-02');
    expect(board.counts).toEqual({ open: 3, nobody: 3, waiting: 0, given: 0 });
  });

  it('moves a card given to the person signed in to "Given to you"', () => {
    const owned = nudge('a', 'high', {
      status: 'ack',
      ack: {
        status: 'ack',
        owner: ' navya ',
        due: '2027-01-05',
        note: '',
        at: '2026-12-29T08:00:00Z',
        by: 'x',
      },
    });
    const board = boardOf({ reply: reply([owned]), codeOf, me: 'Navya' });
    expect(board.columns.map((c) => c.id)).toEqual(['given']);
    expect(board.counts.given).toBe(1);
    expect(board.counts.nobody).toBe(0);
  });

  it('hides every empty column and keeps approvals first', () => {
    const approval = {
      id: 'approval:1',
      column: 'waiting' as const,
      chips: [],
      title: 'Spares stock file',
      hours: null,
      owner: '',
      line: '',
      machine: null,
      write: { kind: 'approval' as const, id: '1' },
    };
    const board = boardOf({ reply: reply([nudge('b', 'med')]), codeOf, me: '' }, [approval]);
    expect(board.columns.map((c) => c.id)).toEqual(['waiting', 'check']);
    expect(board.counts).toEqual({ open: 2, nobody: 1, waiting: 1, given: 0 });
  });
});
