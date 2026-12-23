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
  checklistOf,
  draftOf,
  everyText,
  minutesText,
  missingIn,
  type TypeDraft,
} from './model.js';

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
  label: 'Backlash',
} as never;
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

describe('the checklist typed as lines', () => {
  const before = [tick('a', 1, 'Coolant level'), tick('b', 2, 'Air pressure'), reading];

  it('keeps the id and the rules of a line that was there, wherever it moves', () => {
    const after = checklistOf('Air pressure\nCoolant level', before);
    expect(after.slice(0, 2)).toEqual([
      { ...before[1], point: 1 },
      { ...before[0], point: 2 },
    ]);
  });

  it('gives a new line its own id and leaves the measurements alone', () => {
    const after = checklistOf('Coolant level\n\n  Way oil \nWay oil', [
      ...before,
      tick('p1', 3, 'x'),
    ]);
    expect(after.map((item) => item.id)).toEqual(['a', 'p2', 'p3', 'r1']);
    expect(after.at(-1)).toEqual(reading);
  });
});

describe('the form', () => {
  it('sends a body the server takes', () => {
    const body = bodyOf(draft({ minutes: '20', points: 'Coolant level' }), [], true);
    expect(pmTypeCreateSchema.parse(body)).toMatchObject({
      name: 'Weekly round',
      categories: ['CNC'],
      intervalDays: 7,
      standardMinutes: 20,
      askProduction: false,
    });
    const own = bodyOf(draft({}), [], false);
    expect(machinePmTypeCreateSchema.parse(own).name).toBe('Weekly round');
  });

  it('never asks production about a PM the operator does', () => {
    const body = bodyOf(draft({ doneBy: 'operator', askProduction: true }), [], true);
    expect(body.askProduction).toBe(false);
  });

  it('says what is missing, one thing at a time', () => {
    expect(missingIn(draft({ name: ' ' }), true)).toBe('pmtypes.need.name');
    expect(missingIn(draft({ categories: [] }), true)).toBe('pmtypes.need.categories');
    expect(missingIn(draft({ categories: [] }), false)).toBeNull();
    expect(missingIn(draft({ days: '1.5' }), true)).toBe('pmtypes.need.days');
    expect(missingIn(draft({ minutes: 'x' }), true)).toBe('pmtypes.need.minutes');
    expect(missingIn(draft({ points: 'x'.repeat(201) }), true)).toBe('pmtypes.need.shorter');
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
    onlyHere: false,
  };

  it('names the usual figure only when this machine’s own differs', () => {
    expect(differsText(type, t)).toBe(`Changed here; usually ${en['review.upkeep.freq.week']}`);
    expect(differsText({ ...type, intervalDays: 7 }, t)).toBe('As the PM type says');
    expect(differsText({ ...type, onlyHere: true }, t)).toBe('This machine only');
    expect(differsText({ ...type, typeId: null }, t)).toBe('Full PM');
  });
});
