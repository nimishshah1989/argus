import type { Ticket } from '@uptimo/shared/replies';
import { describe, expect, it } from 'vitest';
import { machineOf } from './adapter.js';
import { historyBlock, peopleBlock } from './history.js';

// Bug sweep 22 Dec: a breakdown closed with a report keeps its work on the report, not on the ticket's close note. The
// technician's machine page printed "—" for every past repair and "no one is recorded", and showed unknown time as 0.

const t = (key: string, values?: Record<string, string | number>) =>
  values ? `${key}(${Object.values(values).join(',')})` : key;
const ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const names = (id: string | null) =>
  ({ [ID(7)]: 'Person One', [ID(8)]: 'Person Two' })[id ?? ''] ?? null;
const at = { names, timeZone: 'Asia/Kolkata' };

const ticket = (over: Partial<Ticket> & { id: string; ref: string }): Ticket =>
  ({
    kind: 'stopped',
    status: 'closed',
    problem: 'Spindle not rotating',
    reportedAt: '2026-11-03T04:00:00.000Z',
    leadPersonId: null,
    closeNote: null,
    figures: null,
    ...over,
  }) as Ticket;

/** An imported breakdown: no work clock, no lead, only its report. */
const imported = ticket({
  id: ID(1),
  ref: 'BD-0001',
  workDone: {
    correctiveAction: 'Replaced door switch',
    doneByPersonIds: [ID(7), ID(8)],
    downtimeMin: 51,
  },
});

describe('the machine page reads the breakdown report', () => {
  it("prints the report's corrective action, its people and its downtime", () => {
    const row = historyBlock({ items: [imported], more: false }, at, t).table!.rows[0]!;
    expect(row.map((cell) => cell.text)).toEqual([
      '03-Nov-2026',
      'BD-0001',
      'Spindle not rotating',
      'Replaced door switch',
      'Person One, Person Two',
      '51 min',
    ]);
  });

  it('counts the people a report names as having worked on the machine, with unknown time, not 0', () => {
    const table = peopleBlock({ items: [imported], more: false }, names, t).table!;
    expect(table.rows.map((row) => row.map((cell) => cell.text))).toEqual([
      ['Person One', '1', 'analytics.value.none'],
      ['Person Two', '1', 'analytics.value.none'],
    ]);
  });

  it('keeps the work clock where there is one', () => {
    const timed = ticket({
      id: ID(2),
      ref: 'BD-0002',
      figures: { downtimeMin: 30, perPerson: { [ID(7)]: 20 } } as Ticket['figures'],
      workDone: { correctiveAction: 'Belt replaced', doneByPersonIds: [ID(7)], downtimeMin: 25 },
    });
    expect(historyBlock({ items: [timed], more: false }, at, t).table!.rows[0]![5]!.text).toBe(
      '30 min',
    );
    const table = peopleBlock({ items: [timed], more: false }, names, t).table!;
    expect(table.rows[0]!.map((cell) => cell.text)).toEqual(['Person One', '1', '20 min']);
  });
});

describe('a machine page address', () => {
  const machines = [
    { id: ID(10), code: 'HC-02' },
    { id: ID(11), code: 'HC-0' },
    { id: ID(12), code: 'VC-02' },
  ];

  it('finds a machine by its id or its code', () => {
    expect(machineOf(machines, ID(12))?.code).toBe('VC-02');
    expect(machineOf(machines, 'HC-02')?.id).toBe(ID(10));
  });

  it("finds the machine a report's printed cell names (code, then model), longest code first", () => {
    expect(machineOf(machines, 'HC-02 HC300')?.id).toBe(ID(10));
  });

  it('finds nothing for a code that is only a prefix of the text', () => {
    expect(machineOf(machines, 'HC-02X')).toBeUndefined();
    expect(machineOf(machines, 'XX-01 HC300')).toBeUndefined();
  });
});
