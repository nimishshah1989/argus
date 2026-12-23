import type { TFunction } from 'i18next';
import type { PmChecklistItem } from '@uptimo/shared';
import { machinePmTypeCreateSchema, pmTypeCreateSchema } from '@uptimo/shared/pm-types';
import type { MachinePmType } from '@uptimo/shared/pm-types';
import { en } from '@uptimo/shared/i18n';
import { describe, expect, it } from 'vitest';
import { differsText } from './MachineTypes.js';
import {
  bodyOf,
  categoriesOf,
  draftOf,
  everyText,
  minutesText,
  missingIn,
  type TypeDraft,
} from './model.js';
import { checklistOf, newPoint, pasteLines, pointDraft, pointNeed } from './points-model.js';

const t = ((key: string, values: Record<string, unknown> = {}) =>
  ((en as Record<string, string>)[key] ?? key).replace(/\{\{(\w+)\}\}/g, (_, name: string) =>
    String(values[name] ?? ''),
  )) as unknown as TFunction;

const tick = (id: string, point: number, label: string): PmChecklistItem => ({
  id,
  kind: 'tick',
  point,
  label,
  mandatory: true,
});
const reading: PmChecklistItem = {
  id: 'r1',
  kind: 'reading',
  point: 9,
  metric: 'bx',
  label: 'Backlash',
  unit: 'mm',
};
const named = { ...newPoint('tick', []), label: 'Coolant level' };
const draft = (over: Partial<TypeDraft>): TypeDraft => ({
  ...draftOf(null),
  name: 'Weekly round',
  categories: ['CNC'],
  ...over,
});

describe('the words of a PM type', () => {
  it('says a frequency in the plant’s words where there is one', () => {
    expect(everyText(1, t)).toBe('Every day');
    expect(everyText(7, t)).toBe(en['review.upkeep.freq.week']);
    expect(everyText(11, t)).toBe('Every 11 days');
    expect(everyText(null, t)).toBe('Not set');
  });

  it('says a time as people do', () => {
    expect([15, 60, 90].map((m) => minutesText(m, t))).toEqual(['15 min', '1 h', '1 h 30 min']);
  });
});

describe('the points of the form', () => {
  const before = [tick('a', 1, 'Coolant level'), tick('b', 2, 'Air pressure'), reading];
  const rows = before.map(pointDraft);

  it('sends a list nobody touched back as it was', () => {
    expect(checklistOf(rows)).toEqual([before[0], before[1], { ...reading, point: 3 }]);
  });

  it('keeps ids and rules when a point goes, and closes the numbers up', () => {
    expect(checklistOf(rows.slice(1)).map(({ id, point }) => [id, point])).toEqual([
      ['b', 1],
      ['r1', 2],
    ]);
  });

  it('keeps one number for the points of the plant’s form that share it', () => {
    const axes = ['x', 'y'].map((id) => ({ ...reading, id, point: 4 }));
    const after = checklistOf([rows[0]!, ...axes.map(pointDraft)]);
    expect(after.map((item) => item.point)).toEqual([1, 2, 2]);
  });

  it('makes a point of every pasted line, each with an id of its own', () => {
    const start = [newPoint('tick', [])];
    const pasted = pasteLines(start, 'p1', 'Way oil\n\n Way oil \nFilters');
    expect(checklistOf(pasted!).map((item) => [item.id, item.label])).toEqual([
      ['p1', 'Way oil'],
      ['p2', 'Way oil'],
      ['p3', 'Filters'],
    ]);
    expect(pasteLines(start, 'p1', 'one line')).toBeNull();
  });

  it('stores a measurement with its limits, and says what is wrong with one', () => {
    const row = { ...newPoint('reading', []), label: 'Air pressure', min: '4', max: '6.5' };
    expect(checklistOf([{ ...row, unit: 'bar', mandatory: true }])).toEqual([
      {
        ...{ id: 'p1', kind: 'reading', point: 1, metric: 'value', label: 'Air pressure' },
        ...{ unit: 'bar', min: 4, max: 6.5, mandatory: true },
      },
    ]);
    expect(pointNeed([row])).toBeNull();
    expect(pointNeed([{ ...row, label: ' ' }])).toBe('reading');
    expect(pointNeed([{ ...row, min: '7' }])).toBe('limits');
    expect(pointNeed([{ ...row, max: 'six' }])).toBe('limits');
  });
});

describe('the form', () => {
  it('sends a body the server takes', () => {
    const body = bodyOf(draft({ minutes: '20', points: [named] }), true);
    expect(pmTypeCreateSchema.parse(body)).toMatchObject({
      name: 'Weekly round',
      categories: ['CNC'],
      intervalDays: 7,
      standardMinutes: 20,
      askProduction: false,
    });
    const own = bodyOf(draft({}), false);
    expect(machinePmTypeCreateSchema.parse(own).name).toBe('Weekly round');
  });

  it('never asks production about a PM the operator does', () => {
    const body = bodyOf(draft({ doneBy: 'operator', askProduction: true }), true);
    expect(body.askProduction).toBe(false);
  });

  it('says what is missing, one thing at a time', () => {
    expect(missingIn(draft({ name: ' ' }), true)).toBe('pmtypes.need.name');
    expect(missingIn(draft({ categories: [] }), true)).toBe('pmtypes.need.categories');
    expect(missingIn(draft({ categories: [] }), false)).toBeNull();
    expect(missingIn(draft({ days: '1.5' }), true)).toBe('pmtypes.need.days');
    expect(missingIn(draft({ minutes: 'x' }), true)).toBe('pmtypes.need.minutes');
    expect(missingIn(draft({ points: [{ ...named, label: 'x'.repeat(201) }] }), true)).toBe(
      'pmtypes.need.shorter',
    );
  });

  it('offers the categories the machines have, the biggest first, and keeps one already chosen', () => {
    const machines = ['CNC', 'VMC', 'VMC', null].map((category) => ({ category }));
    expect(categoriesOf(machines, ['Gone'])).toEqual([
      { name: 'VMC', machines: 2 },
      { name: 'CNC', machines: 1 },
      { name: 'Gone', machines: 0 },
    ]);
  });
});

describe('what a machine does differently', () => {
  const type: MachinePmType = {
    typeId: '10000000-0000-4000-8000-000000000001',
    planId: null,
    name: 'Weekly round',
    intervalDays: 14,
    standardMinutes: 20,
    standard: { intervalDays: 7, standardMinutes: 20 },
    doneBy: 'maintenance',
    askProduction: false,
    checklist: [],
    lastDoneOn: null,
    createdAt: '2026-12-23T00:00:00.000Z',
    active: true,
    coveredByBigger: false,
    offReason: null,
    onlyHere: false,
  };

  it('names the usual figure only when this machine’s own differs', () => {
    expect(differsText(type, t)).toBe(`Changed here; usually ${en['review.upkeep.freq.week']}`);
    expect(differsText({ ...type, intervalDays: 7 }, t)).toBe('As the PM type says');
    expect(differsText({ ...type, onlyHere: true }, t)).toBe('This machine only');
    expect(differsText({ ...type, typeId: null }, t)).toBe('Full PM');
  });
});
