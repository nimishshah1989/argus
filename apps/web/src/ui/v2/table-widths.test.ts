// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { cellMarks, columnWidths, rhythmOf } from './table-rhythm.js';

type R = { ticket: string; machine: string; problem: string; hours: number; note: string };
const rows: R[] = [
  {
    ticket: 'BD-0623',
    machine: 'VC-8',
    problem: 'homming thatu nathi axis moment thati nathi',
    hours: 0.5,
    note: 'ok',
  },
  {
    ticket: 'WR-51464',
    machine: 'HMC-4',
    problem: 'PM due: HMC-4 preventive maintenance',
    hours: 0,
    note: 'a longer remark here',
  },
];
const cols = [
  { key: 'ticket', label: 'Ticket', sortBy: (r: R) => r.ticket },
  { key: 'machine', label: 'Machine', sortBy: (r: R) => r.machine },
  { key: 'problem', label: 'Problem', sortBy: (r: R) => r.problem },
  { key: 'hours', label: 'Hours', numeric: true, sortBy: (r: R) => r.hours },
  { key: 'note', label: 'Note', sortBy: (r: R) => r.note },
  { key: 'server', label: 'Shift', sortBy: () => 0 },
  { key: 'told', label: 'Remark', prose: true, sortBy: (r: R) => r.machine },
];

describe('column widths', () => {
  it('keeps codes on one line and gives free text the spare width', () => {
    const { short, wide } = columnWidths(cols, rows);
    expect([...short]).toEqual(['ticket', 'machine']);
    expect([...wide]).toEqual(['problem', 'told']);
  });

  it('reads nothing from a number sort, a server placeholder or a mid-length column', () => {
    const { short, wide } = columnWidths(cols, rows);
    for (const key of ['hours', 'server', 'note']) {
      expect(short.has(key)).toBe(false);
      expect(wide.has(key)).toBe(false);
    }
  });

  it('marks the cells it decided, and only those', () => {
    const rhythm = rhythmOf(cols, rows);
    expect(cellMarks(rhythm, 'ticket')['data-short']).toBe(true);
    expect(cellMarks(rhythm, 'problem')['data-wide']).toBe(true);
    expect(cellMarks(rhythm, 'hours')['data-short']).toBeUndefined();
  });

  it('decides nothing for a table with no rows', () => {
    expect(columnWidths(cols, [])).toEqual({ short: new Set(), wide: new Set(['told']) });
  });
});
