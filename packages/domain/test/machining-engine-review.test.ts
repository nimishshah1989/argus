import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  runProgram,
  type MachineSpec,
  type RunInput,
  type ToolSpec,
} from '../src/machining/index.js';

// Cases from the first code review of PR 1361 (ADR 0490).
const machine = (over: Partial<MachineSpec> = {}): MachineSpec => ({
  controller: 'fanuc-0i',
  rapidRate: 24000,
  toolChangeSeconds: 10,
  home: { z: 300 },
  peckClearance: 1,
  tapFeed: 'per-minute',
  ...over,
});
const T = (number: number, diameter: number, extra: Partial<ToolSpec> = {}): ToolSpec => ({
  number,
  diameter,
  ...extra,
});
const run = (program: string, over: Partial<RunInput> = {}) =>
  runProgram({ program, machine: machine(), tools: [T(1, 10), T(2, 20)], ...over });
const codes = (r: ReturnType<typeof run>) => r.findings.map((f) => f.code);
const feeds = (r: ReturnType<typeof run>) => r.moves.filter((m) => m.kind === 'feed');
const HEAD = 'G21 G17 G90 G94\nT1 M06\nS1000 M03\nG43 Z50. H01\n';

describe('machining review cases', () => {
  it('the TP-01 profile really has corner points 25 mm from the corner centre', () => {
    const program = readFileSync(
      new URL('./fixtures/machining/tp-01-o2001.nc', import.meta.url),
      'utf8',
    );
    const tools = Array.from({ length: 16 }, (_, i) => T(i + 1, i === 1 ? 20 : 10));
    const r = runProgram({
      program,
      machine: machine(),
      tools,
      dRegisters: { 2: 10, 12: 6, 14: 5, 15: 2 },
    });
    const corner = r.moves
      .filter(
        (m) =>
          m.tool === 2 &&
          m.kind === 'feed' &&
          Math.abs(m.to.z + 8) < 1e-9 &&
          m.to.x > 85 &&
          m.to.y > 60,
      )
      .map((m) => Math.hypot(m.to.x - 85, m.to.y - 60));
    expect(corner.length).toBeGreaterThan(5);
    for (const d of corner) expect(d).toBeCloseTo(25, 2);
  });

  it('stops reading at M30', () => {
    const r = run(`${HEAD}G00 X0 Y0\nM30\nG00 X500.`);
    expect(r.moves.at(-1)!.to.x).toBe(0);
  });

  it('reads G95 feeds in inches and per revolution, for moves and cycles', () => {
    const r = run(`${HEAD}G20 G95\nG00 X0 Y0 Z0.1\nG01 X1. F0.01\nG81 X2. Y0 Z-0.5 R0.1\nG80\nM30`);
    const [line, hole] = feeds(r);
    expect(line!.feed).toBeCloseTo(0.01 * 25.4 * 1000, 6);
    expect(hole!.feed).toBeCloseTo(0.01 * 25.4 * 1000, 6);
  });

  it('scales peck depth and tap feed in inches', () => {
    const peck = run(`${HEAD}G20\nG00 X0 Y0 Z0.5\nG83 X0 Y0 Z-1. R0.1 Q0.5 F2.\nG80\nM30`);
    expect(feeds(peck)).toHaveLength(3); // 1.1 in deep in 0.5 in pecks
    const tap = run(`${HEAD}G20\nG00 X0 Y0 Z0.5\nG84 X0 Y0 Z-0.5 R0.2 F10.\nG80\nM30`);
    expect(feeds(tap)[0]!.feed).toBeCloseTo(254, 6);
  });

  it('G40 or G41 on a line with no move takes effect on the next move', () => {
    const prog = `${HEAD}G00 X0 Y-20. Z2.\nG01 Z-1. F100\nG41 D1\nG01 Y0\nG01 X50.\nG40\nG01 Y-20.\nM30`;
    const r = run(prog, { dRegisters: { 1: 5 } });
    expect(codes(r)).not.toContain('comp-not-cancelled');
    const along = feeds(r).find((m) => m.line === 8)!;
    expect(along.to.y).toBeCloseTo(5, 6);
  });

  it('a tool change shows the spindle stopped', () => {
    const r = run(`${HEAD}T2 M06\nM30`);
    const changes = r.moves.filter((m) => m.kind === 'toolChange');
    expect(changes).toHaveLength(2);
    expect(changes.every((m) => m.spindle === 0)).toBe(true);
  });

  it('reports rotary and extra axes it cannot move', () => {
    expect(codes(run(`${HEAD}G01 X10. A90. F100\nM30`))).toContain('axis-unsupported');
  });

  it('a cycle with no feed is an error', () => {
    expect(
      codes(run(`G21 G90 G94\nT1 M06\nS500 M03\nG43 Z50. H01\nG81 X0 Y0 Z-5. R3.\nM30`)),
    ).toContain('no-feed');
  });

  it('an arc ending one controller step (0.001 mm) past its start is not a full turn', () => {
    const r = run(`${HEAD}G00 X10. Y0\nG03 X10. Y0.001 I-10. J0 F100\nM30`);
    expect(feeds(r).reduce((s, m) => s + m.seconds, 0)).toBeLessThan(0.01);
  });

  it('an arc radius beyond any machine is an error, not a hang', () => {
    const r = run(`${HEAD}G00 X0 Y0\nG02 X1. Y0 R1000000000. F100\nM30`);
    expect(codes(r)).toContain('arc-bad');
  });

  it('a full circle of 5 m radius is cut into a bounded number of chords', () => {
    const r = run(`${HEAD}G00 X0 Y0\nG02 X0 Y0 I5000. J0 F100\nM30`);
    expect(codes(r)).not.toContain('arc-bad');
    expect(feeds(r).length).toBeGreaterThan(1);
    expect(feeds(r).length).toBeLessThanOrEqual(20000);
  });

  it('a move too long to check closely says so', () => {
    const r = run(`${HEAD}G00 X100000. Y0\nM30`);
    expect(codes(r)).toContain('move-too-long');
    expect(codes(run(`${HEAD}G00 X500. Y0\nM30`))).not.toContain('move-too-long');
  });

  it('a point past a stock edge that is not a whole cell is not material', () => {
    const thin = 'G21 G17 G90 G94\nT3 M06\nS1000 M03\nG43 Z50. H03\n';
    const r = run(`${thin}G00 X0.9 Y0.9\nG00 Z-5.\nM30`, {
      tools: [T(3, 0.2)],
      stock: { min: { x: 0, y: 0, z: -10 }, max: { x: 0.1, y: 0.1, z: 0 } },
    });
    expect(codes(r)).not.toContain('rapid-into-material');
  });

  it('a thin tool between cell centres still finds material', () => {
    const stock = { min: { x: 0, y: 0, z: -10 }, max: { x: 10, y: 10, z: 0 } };
    const r = run(`${HEAD}G00 X5. Y5.\nG00 Z-2.\nM30`, { stock, tools: [T(1, 0.6)] });
    expect(codes(r)).toContain('rapid-into-material');
  });

  it('survives a bad cell size and a bad rapid rate', () => {
    const stock = { min: { x: 0, y: 0, z: -10 }, max: { x: 10, y: 10, z: 0 } };
    const r = run(`${HEAD}G00 X5. Y5.\nM30`, {
      stock,
      cell: 0,
      machine: machine({ rapidRate: 0 }),
    });
    expect(codes(r)).toContain('machine-rapid');
    expect(Number.isFinite(r.totalSeconds)).toBe(true);
  });

  it('has no time row for the moves before the first tool', () => {
    expect(run(`G21 G90\nG91 G28 Z0\nG90\n${HEAD}M30`).times.map((t) => t.tool)).toEqual([1]);
  });

  it('checks travel before the first tool change', () => {
    const r = run('G21 G90\nG00 X900.\nM30', { machine: machine({ travel: { x: [-400, 400] } }) });
    expect(codes(r)).toContain('travel');
  });

  it('checks a tool speed even when no move follows it', () => {
    const r = run(`${HEAD}S9000 M03\nM30`, { tools: [T(1, 10, { maxRpm: 8000 })] });
    expect(codes(r)).toContain('rpm-tool');
  });

  it('G76 shifts the way the machine is set, and says when it had to assume', () => {
    const prog = `${HEAD}G00 X0 Y0 Z10.\nG76 X0 Y0 Z-5. R2. Q0.3 F50\nG80\nM30`;
    const assumed = run(prog);
    expect(codes(assumed)).toContain('bore-shift-assumed');
    const set = run(prog, { machine: machine({ boringShift: 'y-' }) });
    const shifted = set.moves.find((m) => m.kind === 'rapid' && m.to.y < 0)!;
    expect(shifted.to.y).toBeCloseTo(-0.3, 6);
  });
});
