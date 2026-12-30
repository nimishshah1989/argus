import { describe, expect, it } from 'vitest';
import type { MachineModelPage } from '@uptimo/shared/machine-specs';
import { LOOKUP_FIXTURE, PLATE_FIXTURE } from './sample.js';
import {
  corrected,
  modelBody,
  platePatch,
  plateRows,
  shrunkSize,
  siteOf,
  tickedCount,
  webRows,
} from './model.js';

const page = (model: MachineModelPage['model'] = null): MachineModelPage => ({
  model,
  name: 'TL500',
  machines: [],
  sheets: [],
  may: { edit: true },
});

describe('the plate values (ADR 0380)', () => {
  it('starts with the reader’s ticks, every field listed, a blank as an empty row', () => {
    const rows = plateRows(PLATE_FIXTURE.values);
    expect(rows).toHaveLength(9);
    expect(tickedCount(rows)).toBe(7);
    expect(rows.find((r) => r.key === 'controllerSerial')).toMatchObject({
      value: '',
      ticked: false,
    });
    expect(rows.find((r) => r.key === 'powerKw')).toMatchObject({
      ticked: false,
      doubt: expect.any(String),
    });
  });
  it('saves only ticked values, numbers as numbers, and names a number that is not one', () => {
    const rows = plateRows(PLATE_FIXTURE.values);
    const { patch, bad } = platePatch(rows);
    expect(patch).toMatchObject({ make: 'ACME Machine Tools', year: 2021, capacityKva: 25 });
    expect(patch).not.toHaveProperty('powerKw');
    expect(bad).toEqual([]);
    const typedWrong = rows.map((r) => (r.key === 'powerKw' ? corrected(r, '10 HP') : r));
    expect(platePatch(typedWrong).bad).toEqual(['powerKw']);
    const typedRight = rows.map((r) => (r.key === 'powerKw' ? corrected(r, '11') : r));
    expect(platePatch(typedRight).patch.powerKw).toBe(11);
  });
  it('ticks a corrected value and unticks an emptied one', () => {
    const row = plateRows(PLATE_FIXTURE.values)[0]!;
    expect(corrected({ ...row, ticked: false }, 'ACME').ticked).toBe(true);
    expect(corrected(row, ' ').ticked).toBe(false);
  });
});

describe('the values found online', () => {
  it('start unticked, with their page and what the model holds now', () => {
    const saved = page({
      key: 'TL500',
      name: 'TL500',
      make: 'ACME',
      envelope: 'turning',
      aliases: [],
      specs: {
        chuckSize: {
          value: 300,
          by: null,
          at: '2026-12-01T00:00:00.000Z',
          fileName: null,
          page: null,
        },
      },
      updatedAt: '2026-12-01T00:00:00.000Z',
    } as unknown as MachineModelPage['model']);
    const rows = webRows(LOOKUP_FIXTURE.found, saved);
    expect(tickedCount(rows)).toBe(0);
    expect(rows.find((r) => r.key === 'chuckSize')!.saved).toBe('300');
    expect(siteOf(rows[0]!.url)).toBe('acme-machine.example');
  });
  it('save ticked values with their page; a corrected one as typed, with no page', () => {
    const rows = webRows(LOOKUP_FIXTURE.found, null).map((r) =>
      r.key === 'swingDiameter'
        ? { ...r, ticked: true }
        : r.key === 'spindleSpeed'
          ? corrected(r, '2400')
          : r,
    );
    const { body, bad } = modelBody(rows, page(), 'ACME Machine Tools');
    expect(bad).toEqual([]);
    expect(body).toMatchObject({
      name: 'TL500',
      make: 'ACME Machine Tools',
      envelope: 'turning',
      aliases: [],
    });
    expect(body!.specs.swingDiameter).toEqual({
      value: 600,
      source: { url: 'https://www.acme-machine.example/lathes/tl500', kind: 'maker' },
    });
    expect(body!.specs.spindleSpeed).toEqual({ value: 2400, source: null });
    expect(body!.specs).not.toHaveProperty('chuckSize');
  });
  it('sends nothing when nothing is ticked, and refuses a value that is not a number', () => {
    const rows = webRows(LOOKUP_FIXTURE.found, null);
    expect(modelBody(rows, page(), null).body).toBeNull();
    const wrong = rows.map((r) => (r.key === 'chuckSize' ? corrected(r, 'big') : r));
    expect(modelBody(wrong, page(), null).bad).toEqual(['chuckSize']);
  });
});

describe('a phone photo before it goes up', () => {
  it('shrinks the long side to 2,000 px and keeps a small photo as it is', () => {
    expect(shrunkSize(4000, 3000)).toEqual({ width: 2000, height: 1500 });
    expect(shrunkSize(3000, 4000)).toEqual({ width: 1500, height: 2000 });
    expect(shrunkSize(1200, 900)).toEqual({ width: 1200, height: 900 });
  });
});
