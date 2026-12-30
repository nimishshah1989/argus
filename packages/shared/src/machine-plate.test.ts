import { describe, expect, it } from 'vitest';
import {
  groundLookup,
  modelLookupOutputSchema,
  plateNumber,
  plateValues,
  sourceKindOf,
  type ModelLookupOutput,
  type PlateReadOutput,
} from './machine-plate.js';

/** Made-up plates only (ADR 0380: the repo is public). */
const field = (
  key: PlateReadOutput['fields'][number]['key'],
  value: string | null,
  clear = true,
) => ({
  key,
  value,
  clear,
  doubt: clear ? null : 'oil on the plate',
});

describe('a printed number (ADR 0380)', () => {
  it('reads plain numbers, a comma decimal and the field’s own unit', () => {
    expect(plateNumber('7.5', 'powerKw')).toBe(7.5);
    expect(plateNumber('7,5 kW', 'powerKw')).toBe(7.5);
    expect(plateNumber('25 KVA', 'capacityKva')).toBe(25);
    expect(plateNumber('2019', 'year')).toBe(2019);
  });
  it('refuses another unit, a range or a year out of range: never converted, never guessed', () => {
    expect(plateNumber('10 HP', 'powerKw')).toBeNull();
    expect(plateNumber('25 kW', 'capacityKva')).toBeNull();
    expect(plateNumber('7.5-11', 'powerKw')).toBeNull();
    expect(plateNumber('1850', 'year')).toBeNull();
    expect(plateNumber(String(new Date().getUTCFullYear() + 2), 'year')).toBeNull();
    expect(plateNumber('0', 'powerKw')).toBeNull();
  });
});

describe('the plate as the person checks it', () => {
  it('ticks only clear readings; a doubtful one and a wrong unit start unticked with the reason', () => {
    const values = plateValues({
      isPlate: true,
      fields: [
        field('make', ' ACME  Machine Tools '),
        field('serial', 'TL5-21-0417', false),
        field('powerKw', '10 HP'),
        field('year', '2021'),
      ],
    });
    const by = Object.fromEntries(values.map((v) => [v.key, v]));
    expect(by.make).toEqual({
      key: 'make',
      value: 'ACME Machine Tools',
      ticked: true,
      doubt: null,
    });
    expect(by.serial).toMatchObject({ ticked: false, doubt: 'oil on the plate' });
    expect(by.powerKw).toMatchObject({ value: '10 HP', ticked: false });
    expect(by.powerKw!.doubt).toMatch(/number/);
    expect(by.year!.ticked).toBe(true);
  });
  it('never pre-ticks the serial, however clear: a person checks it against the photo (ADR 0384 item 8)', () => {
    const values = plateValues({ isPlate: true, fields: [field('serial', '914866')] });
    expect(values.find((v) => v.key === 'serial')).toMatchObject({
      value: '914866',
      ticked: false,
      doubt: 'Check against the photo',
    });
  });
  it('leaves a field it could not read blank and unticked, and lists every field', () => {
    const values = plateValues({
      isPlate: true,
      fields: [field('model', null), field('model', 'X1')],
    });
    expect(values).toHaveLength(9);
    expect(values.find((v) => v.key === 'model')).toMatchObject({ value: null, ticked: false });
    expect(values.find((v) => v.key === 'controller')).toMatchObject({
      value: null,
      ticked: false,
    });
  });
  it('offers nothing when the photo is not a plate', () => {
    expect(plateValues({ isPlate: false, fields: [field('make', 'ACME')] })).toEqual([]);
  });
});

describe('values found online', () => {
  it('names the maker’s own site, a listing and anything else', () => {
    expect(sourceKindOf('https://www.acme-machine.example/tl500', 'ACME Machine Tools')).toBe(
      'maker',
    );
    expect(sourceKindOf('https://used-machines.example/acme', 'ACME')).toBe('dealer');
    expect(sourceKindOf('https://www.indiamart.com/acme-tl500', 'ACME')).toBe('dealer');
    expect(sourceKindOf('https://wiki.example/lathes', 'ACME')).toBe('other');
    expect(sourceKindOf('ftp://acme.example/x', 'ACME')).toBe('other');
  });

  const output: ModelLookupOutput = {
    found: [
      {
        key: 'spindleSpeed',
        value: 2500,
        url: 'https://used-machines.example/a?ref=1',
        title: null,
        quote: '2500 rpm',
      },
      {
        key: 'swingDiameter',
        value: '600',
        url: 'https://acme-machine.example/tl500/',
        title: 'TL500',
        quote: 'Swing 600 mm',
      },
      {
        key: 'swingDiameter',
        value: 610,
        url: 'https://acme-machine.example/tl500',
        title: null,
        quote: 'Swing 610',
      },
      {
        key: 'chuckSize',
        value: 380,
        url: 'https://invented.example/page',
        title: null,
        quote: 'Chuck 380',
      },
      {
        key: 'tableLoad',
        value: -5,
        url: 'https://acme-machine.example/tl500',
        title: null,
        quote: 'load',
      },
      {
        key: 'toolCount',
        value: 12,
        url: 'https://acme-machine.example/tl500',
        title: null,
        quote: '  ',
      },
    ],
  };
  it('keeps every valid, quoted value on a real page as a candidate, maker first; the page check decides (ADR 0384)', () => {
    const { found, dropped } = groundLookup(output, 'ACME');
    expect(found.map((f) => [f.key, f.value, f.sourceKind])).toEqual([
      ['swingDiameter', 600, 'maker'],
      ['swingDiameter', 610, 'maker'],
      ['chuckSize', 380, 'other'],
      ['spindleSpeed', 2500, 'dealer'],
    ]);
    expect(dropped).toBe(2);
  });
  it('drops a value whose url is not an https page', () => {
    const odd: ModelLookupOutput = {
      found: [
        {
          key: 'chuckSize',
          value: 380,
          url: 'ftp://acme.example/x',
          title: null,
          quote: 'Chuck 380',
        },
      ],
    };
    expect(groundLookup(odd, 'ACME').found).toEqual([]);
  });
  it('skips entries with no value or no url instead of refusing the whole answer (ADR 0384)', () => {
    const parsed = modelLookupOutputSchema.safeParse({
      found: [
        { key: 'chuckSize', value: null, url: null, title: null, quote: '' },
        {
          key: 'toolCount',
          value: '',
          url: 'https://acme-machine.example/tl500',
          title: null,
          quote: 'x',
        },
        {
          key: 'spindleSpeed',
          value: 2500,
          url: 'https://acme-machine.example/tl500',
          title: null,
          quote: '2500 rpm',
        },
      ],
    });
    expect(parsed.success).toBe(true);
    expect(parsed.data?.found.map((f) => f.key)).toEqual(['spindleSpeed']);
  });
});
