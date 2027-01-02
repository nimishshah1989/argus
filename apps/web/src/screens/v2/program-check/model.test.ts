import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { runProgram } from '@uptimo/domain/machining';
import type { CapacityReply } from '@uptimo/shared/machine-specs';
import {
  clock,
  countsOf,
  diameterFromNote,
  factsOf,
  findingsOf,
  INPUT_GAPS,
  mergeTools,
  runInputOf,
  runsPrograms,
  spanOf,
  toolsOf,
  topViewOf,
  travelFindings,
  type CheckForm,
} from './model.js';

// TP-01 is an invented test plate (ADR 0490): no plant data.
const TP01 = readFileSync(
  new URL(
    '../../../../../../packages/domain/test/fixtures/machining/tp-01-o2001.nc',
    import.meta.url,
  ),
  'utf8',
);

const form = (over: Partial<CheckForm> = {}): CheckForm => ({
  program: TP01,
  controller: 'mitsubishi-m80',
  rapidRate: 24000,
  toolChangeSeconds: 6,
  tapFeed: 'pitch',
  tools: toolsOf(TP01),
  block: null,
  ...over,
});

const reply = (specs: Record<string, number>): CapacityReply =>
  ({
    machines: [
      {
        id: 'm1',
        code: 'VMC-07',
        category: 'VMC',
        model: 'VX 800',
        modelKey: 'VX800',
        status: 'active',
        stopped: false,
      },
    ],
    models: [
      {
        key: 'VX800',
        name: 'VX 800',
        make: null,
        envelope: 'table',
        aliases: [],
        specs: Object.fromEntries(
          Object.entries(specs).map(([k, value]) => [
            k,
            { value, confirmedBy: null, confirmedAt: '2027-01-01T00:00:00.000Z', source: null },
          ]),
        ),
        updatedAt: '2027-01-01T00:00:00.000Z',
      },
    ],
  }) as unknown as CapacityReply;

describe('program check: tools', () => {
  it('lists TP-01 tools in the order the program first calls them', () => {
    const tools = toolsOf(TP01);
    expect(tools.map((t) => t.number)).toEqual([
      1, 2, 10, 11, 13, 3, 4, 5, 6, 7, 8, 9, 12, 14, 15, 16,
    ]);
  });

  it('reads a diameter only right after a tool word, and says it came from the note', () => {
    expect(diameterFromNote('T1 FACE MILL 63')).toBe(63);
    expect(diameterFromNote('T4 DRILL 8.5 TAP HOLES')).toBe(8.5);
    expect(diameterFromNote('T5 TAP M10X1.5 RIGID')).toBe(10);
    expect(diameterFromNote('T13 BORING BAR DIA 50 H7')).toBe(50);
    expect(diameterFromNote('T3 SPOT DRILL AND COUNTERSINK')).toBeNull();
    expect(diameterFromNote('T15 CHAMFER 1 X 45')).toBeNull();
    const t4 = toolsOf(TP01).find((t) => t.number === 4)!;
    expect(t4).toMatchObject({ diameter: 8.5, fromNote: true });
    expect(toolsOf(TP01).find((t) => t.number === 3)).toMatchObject({
      diameter: null,
      fromNote: false,
    });
  });

  it('ignores a T number inside a comment or on a line with no tool change', () => {
    expect(toolsOf('(T9 NOT CALLED)\nT2\nT3 M06\nM30').map((t) => t.number)).toEqual([3]);
  });

  it('keeps what the person typed when the program changes', () => {
    const typed = [{ number: 3, diameter: 6, maxRpm: 8000, note: null, fromNote: false }];
    expect(mergeTools(toolsOf('T3 M06\nT4 M6'), typed)).toEqual([
      typed[0],
      { number: 4, diameter: null, maxRpm: null, note: null, fromNote: false },
    ]);
  });
});

describe('program check: machine facts', () => {
  it('takes travel and top speed from the confirmed model specs', () => {
    expect(factsOf(reply({ xTravel: 800, yTravel: 500, spindleSpeed: 8000 }), 'm1')).toEqual({
      code: 'VMC-07',
      model: 'VX 800',
      modelKey: 'VX800',
      xTravel: 800,
      yTravel: 500,
      maxRpm: 8000,
    });
  });

  it('leaves a spec nobody entered out, and knows no machine it was not given', () => {
    expect(factsOf(reply({}), 'm1')).toEqual({
      code: 'VMC-07',
      model: 'VX 800',
      modelKey: 'VX800',
    });
    expect(factsOf(reply({}), 'other')).toBeNull();
    expect(factsOf(undefined, 'm1')).toBeNull();
  });

  it('offers the check on milling machines only (lathe G-code is not read yet)', () => {
    expect(runsPrograms('VMC')).toBe(true);
    expect(runsPrograms('Vertical machining centre')).toBe(true);
    expect(runsPrograms('HMC')).toBe(true);
    expect(runsPrograms('CNC turning centre')).toBe(false);
    expect(runsPrograms('CNC lathe')).toBe(false);
    expect(runsPrograms('Press')).toBe(false);
    expect(runsPrograms(null)).toBe(false);
  });
});

describe('program check: the run', () => {
  it('passes only tools with a diameter, D n as the radius of T n, and the machine top speed', () => {
    const input = runInputOf(form(), { code: 'VMC-07', model: null, modelKey: null, maxRpm: 8000 });
    expect(input.tools.map((t) => t.number)).not.toContain(3);
    expect(input.dRegisters?.[2]).toBe(10);
    expect(input.machine.maxRpm).toBe(8000);
    expect(input.stock).toBeUndefined();
  });

  it('sends the raw block only when every side is a real range', () => {
    const block = { x: [-150, 150], y: [-75, 75], z: [-25, 1] } as CheckForm['block'];
    expect(runInputOf(form({ block }), null).stock).toEqual({
      min: { x: -150, y: -75, z: -25 },
      max: { x: 150, y: 75, z: 1 },
    });
    const bad = { x: [10, -10], y: [-75, 75], z: [-25, 1] } as CheckForm['block'];
    expect(runInputOf(form({ block: bad }), null).stock).toBeUndefined();
  });

  it('times TP-01 at about 28 minutes when the tap feed is read as pitch', () => {
    const result = runProgram(runInputOf(form(), null));
    expect(result.totalSeconds / 60).toBeGreaterThan(20);
    expect(result.totalSeconds / 60).toBeLessThan(40);
    expect(clock(result.totalSeconds)).toMatch(/^\d+ min \d{2} s$/);
  });

  it('flags a program wider than the machine travel, and nothing when it fits', () => {
    const result = runProgram(runInputOf(form(), null));
    const span = spanOf(result.moves)!;
    expect(span.x[1] - span.x[0]).toBeGreaterThan(200);
    const small = { code: 'A', model: null, modelKey: null, xTravel: 100, yTravel: 1000 };
    expect(travelFindings(span, small).map((f) => f.code)).toEqual(['span-over-travel']);
    const big = { ...small, xTravel: 1000 };
    expect(travelFindings(span, big)).toEqual([]);
  });

  it('says travel was not checked only when the model has no travel', () => {
    const result = runProgram(runInputOf(form(), null));
    expect(findingsOf(result, null).map((f) => f.code)).toContain('no-travel');
    const known = { code: 'A', model: null, modelKey: null, xTravel: 1100 };
    expect(findingsOf(result, known).map((f) => f.code)).not.toContain('no-travel');
  });

  it('puts the worst first and counts each level', () => {
    const result = runProgram(runInputOf(form({ tools: [] }), null));
    const findings = findingsOf(result, null);
    const rank = { error: 0, warning: 1, notice: 2 };
    const ranks = findings.map((f) => rank[f.level]);
    expect(ranks).toEqual([...ranks].sort((a, b) => a - b));
    const c = countsOf(findings);
    expect(c.error + c.warning + c.notice).toBe(findings.length);
  });

  it('reads a blank diameter as a gap to fill, not a fault in the program', () => {
    const result = runProgram(runInputOf(form({ tools: [] }), null));
    const gaps = findingsOf(result, null).filter((f) => INPUT_GAPS.has(f.code));
    expect(gaps.length).toBeGreaterThan(0);
    expect(gaps.every((f) => f.level === 'warning')).toBe(true);
  });
});

describe('program check: words and drawing', () => {
  it('writes times as a person reads them', () => {
    expect(clock(45)).toBe('45 s');
    expect(clock(1704)).toBe('28 min 24 s');
    expect(clock(3720)).toBe('1 h 02 min');
  });

  it('draws the path from above with rapids apart from cuts', () => {
    const result = runProgram(runInputOf(form(), null));
    const view = topViewOf(result.moves, null)!;
    expect(view.feeds.length).toBeGreaterThan(0);
    expect(view.rapids.length).toBeGreaterThan(0);
    expect(view.viewBox.split(' ')).toHaveLength(4);
    expect(topViewOf([], null)).toBeNull();
  });
});
