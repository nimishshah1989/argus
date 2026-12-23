import { describe, expect, it } from 'vitest';
import type { PmOccurrenceReply } from '@uptimo/shared';
import { tableRef, tableWorkbookBytes } from '@uptimo/shared/xlsx-table';
import { paperDay, yearPlanSheet, type YearPlanWords } from './year-plan.js';

const words: YearPlanWords = {
  title: 'Preventive maintenance plan 2027',
  docLine: 'DOC. NO. CE-MTN-F-02',
  note: 'Made on 2026-12-23.',
  machine: 'Machine',
  category: 'Category',
  job: 'Job',
  tolerance: 'Tolerance (days)',
  planned: (n) => `Planned ${n}`,
  due: (n) => `Due ${n}`,
  status: (n) => `Status ${n}`,
  stage: (stage) => stage,
  tentative: 'Tentative',
  sheet: 'PM plan 2027',
};

const base = {
  cell: null,
  planId: 'p',
  planTitle: 'Preventive maintenance',
  lastDoneOn: null,
  toleranceDays: 7,
  source: 'plan',
  notifiedAt: null,
  confirmedAt: null,
  confirmedByPersonId: null,
  lockedAt: null,
  doneOn: null,
  assignments: [],
  ticket: null,
} as const;

function date(
  id: string,
  machine: string,
  plannedOn: string,
  extra: Partial<PmOccurrenceReply> = {},
) {
  return {
    ...base,
    id,
    machineId: machine,
    machineCode: machine.toUpperCase(),
    intervalDays: 180,
    plannedOn,
    state: 'open',
    stage: 'proposed',
    ...extra,
  } as PmOccurrenceReply;
}

const machines = [
  { id: 'vc-10', code: 'VC-10', category: 'VMC' },
  { id: 'vc-2', code: 'VC-2', category: 'VMC' },
  { id: 'tc-1', code: 'TC-1', category: 'Turning' },
];

describe('the year PM plan (Bhaven PM25/PM26)', () => {
  it('puts every PM of the year on its machine row, biggest category first, VC-2 before VC-10', () => {
    const items = [
      date('a', 'vc-10', '2027-02-01', { stage: 'locked', targetOn: '2027-01-30' }),
      date('b', 'vc-10', '2027-08-01'),
      date('c', 'vc-2', '2027-03-01', { intervalDays: null }),
      date('d', 'tc-1', '2027-04-01', { intervalDays: null }),
      date('x', 'tc-1', '2027-05-01', {
        state: 'cancelled',
        stage: 'cancelled',
        intervalDays: null,
      }),
      date('old', 'tc-1', '2026-04-01', { intervalDays: null }),
    ];
    const sheet = yearPlanSheet({ items, machines, year: 2027, today: '2026-12-23' }, words);
    expect(sheet.title).toEqual([words.title, words.docLine, words.note]);
    expect(sheet.header.slice(0, 7)).toEqual([
      'Machine',
      'Category',
      'Job',
      'Tolerance (days)',
      'Planned 1',
      'Due 1',
      'Status 1',
    ]);
    expect(sheet.rows.map((r) => r[0])).toEqual(['VC-2', 'VC-10', 'TC-1']);
    expect(sheet.rows[1]?.slice(4, 10)).toEqual([
      '01-Feb-2027',
      '30-Jan-2027',
      'locked',
      '01-Aug-2027',
      '01-Aug-2027',
      'proposed',
    ]);
    // A cancelled date and last year's dates are not printed.
    expect(sheet.rows[2]?.length).toBe(7);
  });

  it('fills the rest of the year from the frequency, marked Tentative, never before today', () => {
    const items = [
      date('a', 'vc-2', '2026-11-01', { intervalDays: 120, stage: 'done', state: 'done' }),
    ];
    const sheet = yearPlanSheet({ items, machines, year: 2027, today: '2026-12-23' }, words);
    expect(sheet.rows[0]?.slice(4)).toEqual([
      '01-Mar-2027',
      '01-Mar-2027',
      'Tentative',
      '29-Jun-2027',
      '29-Jun-2027',
      'Tentative',
      '27-Oct-2027',
      '27-Oct-2027',
      'Tentative',
    ]);
  });

  it('adds PM jobs no date holds and a machine with no date at all', () => {
    const others = [
      {
        machineId: 'tc-1',
        machineCode: 'TC-1',
        title: 'PM',
        plannedOn: '2027-02-02',
        toleranceDays: 3,
        kind: 'done' as const,
      },
      {
        machineId: 'vc-2',
        machineCode: 'VC-2',
        title: 'PM',
        plannedOn: '2027-06-01',
        toleranceDays: 3,
        kind: 'tentative' as const,
      },
      {
        machineId: 'vc-2',
        machineCode: 'VC-2',
        title: 'PM',
        plannedOn: '2026-06-01',
        toleranceDays: 3,
        kind: 'done' as const,
      },
    ];
    const sheet = yearPlanSheet(
      { items: [], others, machines, year: 2027, today: '2026-12-23' },
      words,
    );
    expect(sheet.rows.map((r) => [r[0], r[6]])).toEqual([
      ['TC-1', 'done'],
      ['VC-2', 'Tentative'],
    ]);
  });

  it('fills the year of a machine with no live date from its plan, once per date, off Sundays', () => {
    const items = [
      date('a', 'vc-2', '2026-10-01', { stage: 'done', state: 'done', intervalDays: 90 }),
    ];
    const others = [
      {
        machineId: 'vc-2',
        machineCode: 'VC-2',
        title: 'PM',
        plannedOn: '2027-02-01',
        toleranceDays: 3,
        kind: 'tentative' as const,
        intervalDays: 90,
      },
    ];
    const sheet = yearPlanSheet(
      { items, others, machines, year: 2027, today: '2026-12-23' },
      words,
    );
    // 2 May 2027 is a Sunday: planned on the Monday, still due on the Sunday.
    expect(sheet.rows[0]?.slice(4)).toEqual([
      ...['01-Feb-2027', '01-Feb-2027', 'Tentative'],
      ...['03-May-2027', '02-May-2027', 'Tentative'],
      ...['31-Jul-2027', '31-Jul-2027', 'Tentative'],
      ...['29-Oct-2027', '29-Oct-2027', 'Tentative'],
    ]);
  });

  it('writes the dates as the plant papers do', () => {
    expect(paperDay('2027-01-05')).toBe('05-Jan-2027');
    expect(paperDay('2027-09-05')).toBe('05-Sep-2027');
  });

  it('writes a workbook whose table starts below the title lines', () => {
    const sheet = yearPlanSheet(
      {
        items: [date('a', 'vc-2', '2027-02-01', { intervalDays: null })],
        machines,
        year: 2027,
        today: '2026-12-23',
      },
      words,
    );
    expect(tableRef(sheet)).toBe('A5:G6');
    const text = new TextDecoder().decode(tableWorkbookBytes(sheet));
    expect(text).toContain('<pane ySplit="5"');
    expect(text).toContain('<tableColumn id="5" name="Planned 1"/>');
    expect(text).toContain('DOC. NO. CE-MTN-F-02');
  });
});
