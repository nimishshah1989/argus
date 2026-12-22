import { describe, expect, it } from 'vitest';
import type { CapacityReply, MachineModel, MachineModelPage } from '@uptimo/shared/machine-specs';
import { bodyOf, draftOf } from './form.js';
import { fitLines, lostShare, missingCore, modelLines, partOf, summaryOf } from './model.js';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const AT = '2026-12-01T00:00:00.000Z';

function spec(value: number | string) {
  return { value, confirmedBy: id(99), confirmedAt: AT, source: null };
}

function model(key: string, specs: Record<string, number | string>): MachineModel {
  return {
    key,
    name: key,
    make: null,
    envelope: 'table',
    aliases: [],
    specs: Object.fromEntries(Object.entries(specs).map(([k, v]) => [k, spec(v)])),
    updatedAt: AT,
  } as MachineModel;
}

function machine(n: number, modelName: string | null, modelKey: string | null) {
  return {
    id: id(n),
    code: `M-${n}`,
    category: 'VMC',
    model: modelName,
    modelKey,
    status: 'active' as const,
    stopped: false,
  };
}

const big = model('VX800', { xTravel: 800, yTravel: 500, tableLoad: 600 });
const half = model('VX500', { xTravel: 500 });

const reply: CapacityReply = {
  asOf: '2026-12-22',
  from: '2026-09-23',
  months: 3,
  models: [big, half],
  machines: [
    machine(1, 'VX 800', 'VX800'),
    machine(2, 'VX-800', 'VX800'),
    machine(3, 'VX500', 'VX500'),
    machine(4, 'TL 9', null),
    machine(5, null, null),
  ],
  steps: [
    {
      category: 'VMC',
      size: { envelope: 'table', x: 800, y: 500, load: 600, height: null },
      models: ['VX800'],
      machineIds: [id(1), id(2)],
      ableIds: [id(1), id(2)],
      availableHours: 1000,
      breakdownHours: 12.34,
      pmHours: 4,
    },
  ],
  stopped: [
    { ticketId: id(10), ref: 'BD-1', machineId: id(1), reportedAt: AT, backupIds: [] },
    { ticketId: id(11), ref: 'BD-2', machineId: id(4), reportedAt: AT, backupIds: null },
  ],
  may: { edit: true },
};

describe('capacity page figures', () => {
  it('counts sized machines, thin sizes and stops with no backup (missing specs are not "no backup")', () => {
    expect(summaryOf(reply)).toEqual({
      withSpecs: 2,
      all: 5,
      thin: 1,
      alone: 1,
      lostHours: 16.3,
      availableHours: 1000,
    });
    expect(lostShare(16.34, 1000)).toBe(1.6);
    expect(lostShare(5, 0)).toBeNull();
  });

  it('lists the specs a model still needs before it has a size', () => {
    expect(missingCore(big)).toEqual([]);
    expect(missingCore(half)).toEqual(['yTravel', 'tableLoad']);
    const lathe = { ...model('TL9', { swingDiameter: 400 }), envelope: 'turning' as const };
    expect(missingCore(lathe)).toEqual(['turningLength']);
  });

  it('puts models with no specs first and machines with no model last', () => {
    const lines = modelLines(reply);
    expect(lines.map((l) => [l.key, l.state, l.machines.length])).toEqual([
      ['TL9', 'none', 1],
      ['VX500', 'partly', 1],
      ['VX800', 'ready', 2],
      ['', 'none', 1],
    ]);
  });

  it('answers "specs missing" for a machine whose model has none, never "no"', () => {
    const part = partOf('block', { length: '700', width: '400', height: '200', weight: '300' });
    expect(part).not.toBeNull();
    const lines = fitLines(reply, part!);
    expect(lines[0]!.fit.verdict).not.toBe('unknown');
    const four = lines.find((l) => l.machine.code === 'M-4')!;
    expect(four.fit).toEqual({ verdict: 'unknown', reasons: ['specsMissing'] });
  });

  it('needs every size of the part as a positive number', () => {
    expect(partOf('block', { length: '700', width: '400', height: '', weight: '3' })).toBeNull();
    expect(partOf('round', { diameter: '-1', length: '5', weight: '1' })).toBeNull();
    expect(partOf('round', { diameter: '200', length: '300', weight: '10' })).toEqual({
      shape: 'round',
      diameter: 200,
      length: 300,
      weight: 10,
    });
  });
});

describe('specs form', () => {
  const page: MachineModelPage = {
    model: big,
    name: 'VX800',
    machines: [],
    sheets: [],
    may: { edit: true },
  };

  it('sends only changed values and leaves unticked read values out', () => {
    const draft = draftOf(page);
    draft.specs.zTravel = {
      text: '450',
      read: { key: 'zTravel', value: 450, page: 2, line: 'Z axis 450 mm', fileName: 'vx.pdf' },
      ticked: false,
    };
    draft.specs.spindleSpeed = { text: '8000', read: null, ticked: false };
    const { body, unticked } = bodyOf(draft);
    expect(unticked).toBe(1);
    expect(body?.specs).toEqual({ spindleSpeed: { value: 8000, source: null } });
  });

  it('sends a ticked read value with its page, and clears a saved value emptied', () => {
    const draft = draftOf(page);
    draft.specs.zTravel = {
      text: '450',
      read: { key: 'zTravel', value: 450, page: 2, line: 'Z axis 450 mm', fileName: 'vx.pdf' },
      ticked: true,
    };
    draft.specs.tableLoad = { text: '', read: null, ticked: false };
    expect(bodyOf(draft).body?.specs).toEqual({
      zTravel: { value: 450, source: { fileName: 'vx.pdf', page: 2 } },
      tableLoad: { value: null, source: null },
    });
  });

  it('blocks Save on a value that is not a number', () => {
    const draft = draftOf(page);
    draft.specs.xTravel = { text: 'eight hundred', read: null, ticked: false };
    expect(bodyOf(draft).body).toBeNull();
  });
});
