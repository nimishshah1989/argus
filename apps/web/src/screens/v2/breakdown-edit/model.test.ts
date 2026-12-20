import { describe, expect, it } from 'vitest';
import type { BreakdownReport } from '../../../api.js';
import { editBody, editReady, editValues, unchanged } from './model.js';

const A = '00000000-0000-4000-8000-00000000000a';
const B = '00000000-0000-4000-8000-00000000000b';
const C = '00000000-0000-4000-8000-00000000000c';
const D = '00000000-0000-4000-8000-00000000000d';
const E = '00000000-0000-4000-8000-00000000000e';

const REPORT = {
  id: 'r',
  machineId: 'm',
  date: '2026-12-18',
  shiftCode: '1',
  problem: 'Spindle alarm',
  ticketId: 't',
  observedBy: 'Operator 3',
  correctiveAction: 'Changed the fuse',
  breakdownCategory: 'E',
  maintCode: 'E',
  spareUsed: null,
  rootCause: null,
  handoverPersonId: null,
  handoverName: null,
  submittedByPersonId: A,
  downtimeMin: 45,
  responseMin: 5,
  repairMin: null,
  failureComponent: 'E',
  failureMode: null,
  failureCause: null,
  failureAction: null,
  pmReport: null,
  submittedAt: '2026-12-18T05:00:00.000Z',
  people: [
    { personId: A, role: 'done' },
    { personId: B, role: 'done' },
    { personId: C, role: 'done' },
    { personId: D, role: 'done' },
    { personId: E, role: 'supported' },
  ],
} as BreakdownReport;

describe('editing a breakdown report (row 56)', () => {
  it('fills the form from the report', () => {
    const values = editValues(REPORT);
    expect(values).toMatchObject({
      date: '2026-12-18',
      shiftCode: '1',
      doneBy: [A, B, C],
      supportedBy: E,
      downtimeMin: '45',
      responseMin: '5',
      repairMin: '',
      failureComponent: 'E',
      breakdownCategory: 'E',
    });
    expect(editReady(values)).toBe(true);
  });

  it('sends nothing when nothing changed, even a value the form has no option for', () => {
    expect(unchanged(editBody(REPORT, editValues(REPORT), ''))).toBe(true);
  });

  it('sends only what changed, and keeps a fourth "done by" the form has no box for', () => {
    const values = { ...editValues(REPORT), downtimeMin: '60', repairMin: '30' };
    values.doneBy = [A, '', C];
    expect(editBody(REPORT, values, ' Paper said 60 ')).toEqual({
      reason: 'Paper said 60',
      report: { downtimeMin: 60, repairMin: 30, doneByPersonIds: [A, C, D] },
    });
  });

  it('empties a box with null, and a changed code goes as the maintenance code', () => {
    const values = { ...editValues(REPORT), correctiveAction: ' ', failureComponent: 'M' };
    expect(editBody(REPORT, values, '').report).toEqual({
      correctiveAction: null,
      maintCode: 'M',
    });
  });
});
