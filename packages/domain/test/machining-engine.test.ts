import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  parseBlock,
  runProgram,
  type MachineSpec,
  type RunInput,
  type ToolSpec,
} from '../src/machining/index.js';

const fixture = (name: string) =>
  readFileSync(new URL(`./fixtures/machining/${name}`, import.meta.url), 'utf8');

const machine = (over: Partial<MachineSpec> = {}): MachineSpec => ({
  controller: 'mitsubishi-m80',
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
  runProgram({ program, machine: machine(), tools: [T(1, 10), T(2, 20), T(3, 16)], ...over });
const codes = (r: ReturnType<typeof run>) => r.findings.map((f) => f.code);
const HEAD = 'G21 G17 G90 G94\nT1 M06\nS1000 M03\nG43 Z50. H01\n';

// TP-01 is a made-up test part (drawing marked "sample - for software test only").
const tp01Tools = [
  T(1, 63),
  T(2, 20),
  T(3, 16, { tipDiameter: 1 }),
  T(4, 8.5),
  T(5, 10, { pitch: 1.5 }),
  T(6, 9.8),
  T(7, 10),
  T(8, 9),
  T(9, 15),
  T(10, 22),
  T(11, 16),
  T(12, 12),
  T(13, 50),
  T(14, 10),
  T(15, 10, { tipDiameter: 1 }),
  T(16, 0.6),
];
const tp01 = (over: Partial<MachineSpec> = {}) =>
  runProgram({
    program: fixture('tp-01-o2001.nc'),
    machine: machine({ maxRpm: 12000, ...over }),
    tools: tp01Tools,
    dRegisters: { 2: 10, 12: 6, 14: 5, 15: 2 },
    stock: { min: { x: -105, y: -80, z: -35 }, max: { x: 105, y: 80, z: 5 } },
    keepouts: [
      { name: 'front clamp', min: { x: -75, y: -108, z: -80 }, max: { x: 75, y: -80, z: -32 } },
      { name: 'back clamp', min: { x: -75, y: 80, z: -80 }, max: { x: 75, y: 108, z: -32 } },
    ],
  });

describe('machining: reading blocks (ADR 0490)', () => {
  it('keeps comments apart and drops block numbers', () => {
    const b = parseBlock('N120 G01 X85. Y-60.5 F600 (PROFILE)', 0);
    expect(b.words).toEqual([
      ['G', 1],
      ['X', 85],
      ['Y', -60.5],
      ['F', 600],
    ]);
    expect(b.comment).toBe('PROFILE');
  });

  it('reads Mitsubishi comma words and reports what it cannot read', () => {
    const b = parseBlock('G84 X10. Z-20. R5. ,R1 F1.5 #100', 3);
    expect(b.commaWords).toEqual({ R: 1 });
    expect(b.unread).toEqual(['#100']);
  });
});

describe('machining: the TP-01 program', () => {
  const r = tp01();

  it('changes tools sixteen times and lists every QC stop with its note', () => {
    expect(r.moves.filter((m) => m.kind === 'toolChange')).toHaveLength(16);
    const qc = r.stops.filter((s) => s.note?.startsWith('QC')).map((s) => s.note!.slice(0, 3));
    expect(qc).toEqual(['QC1', 'QC2', 'QC3', 'QC4']);
    expect(r.stops.at(-1)!.code).toBe('M30');
  });

  it('flags the tap feed F1.5 under G94 as a likely pitch', () => {
    const tap = r.findings.find((f) => f.code === 'tap-feed-pitch');
    expect(tap?.level).toBe('error');
    expect(tap?.message).toContain('F should be 450');
  });

  it('has no rapid into material, clamp hit, gouge or unknown tool', () => {
    for (const c of [
      'rapid-into-material',
      'keepout',
      'comp-gouge',
      'tool-unknown',
      'no-length-comp',
      'spindle-off',
    ])
      expect(codes(r)).not.toContain(c);
  });

  it('offsets the outside profile by the cutter radius, corners included', () => {
    const pass = r.moves.filter(
      (m) => m.tool === 2 && m.kind === 'feed' && Math.abs(m.to.z + 8) < 1e-9,
    );
    const onEdge = pass.filter((m) => m.to.x > 30).map((m) => m.to);
    expect(Math.max(...onEdge.map((p) => p.x))).toBeCloseTo(110, 3);
    expect(Math.max(...onEdge.map((p) => p.y))).toBeCloseTo(85, 3);
    const corner = onEdge
      .filter((p) => p.x > 85 && p.y > 60)
      .map((p) => Math.hypot(p.x - 85, p.y - 60));
    for (const d of corner) expect(d).toBeCloseTo(25, 2);
  });

  it('keeps the pocket finish pass inside the 40 x 36 pocket', () => {
    const fin = r.moves
      .filter((m) => m.tool === 12 && m.kind === 'feed' && m.line >= 343 && m.line <= 355)
      .map((m) => m.to);
    expect(Math.min(...fin.map((p) => p.x))).toBeCloseTo(-66, 3);
    expect(Math.max(...fin.map((p) => p.x))).toBeCloseTo(-38, 3);
    expect(Math.max(...fin.map((p) => Math.abs(p.y)))).toBeCloseTo(12, 3);
  });

  it('takes about half an hour when the controller reads tap F as pitch', () => {
    const p = tp01({ tapFeed: 'pitch' });
    expect(codes(p)).not.toContain('tap-feed-pitch');
    expect(p.totalSeconds / 60).toBeGreaterThan(20);
    expect(p.totalSeconds / 60).toBeLessThan(40);
    expect(r.totalSeconds).toBeGreaterThan(p.totalSeconds * 5);
  });
});

describe('machining: drilling cycles', () => {
  const r = runProgram({
    program: fixture('plate-drill-groove.nc'),
    machine: machine(),
    tools: [T(1, 16, { tipDiameter: 1 }), T(2, 18), T(3, 16)],
    dRegisters: { 3: 8 },
    stock: { min: { x: 0, y: -100, z: -20 }, max: { x: 600, y: 100, z: 0 } },
  });

  it('drills six holes with each tool and pecks 5 mm at a time', () => {
    const drill = r.moves.filter((m) => m.tool === 2 && m.kind === 'feed');
    // 26 + 3 = 29 mm in 5 mm pecks = 6 feeds per hole.
    expect(drill).toHaveLength(36);
    const bottoms = drill
      .filter((m) => Math.abs(m.to.z + 26) < 1e-9)
      .map((m) => `${m.to.x},${m.to.y}`);
    expect(bottoms).toEqual(['150,50', '150,-50', '300,-50', '300,50', '450,50', '450,-50']);
  });

  it('returns to R between G99 holes and to the start level after G98', () => {
    const ups = r.moves.filter(
      (m) => m.tool === 2 && m.kind === 'rapid' && m.to.z > m.from.z && m.from.z < -20,
    );
    expect(ups.slice(0, 5).every((m) => m.to.z === 3)).toBe(true);
    expect(ups.at(-1)!.to.z).toBe(50);
  });

  it('cuts the groove walls 12 mm either side of the centre', () => {
    const walls = r.moves.filter(
      (m) =>
        m.tool === 3 &&
        m.kind === 'feed' &&
        m.line >= 56 &&
        m.line <= 66 &&
        Math.abs(m.from.y - m.to.y) > 100,
    );
    expect(walls.map((m) => m.to.x).sort((a, b) => a - b)).toEqual([221, 229]);
    expect(codes(r)).not.toContain('rapid-into-material');
  });

  it('a motion code ends the cycle', () => {
    const x = run(`${HEAD}G81 X0 Y0 Z-5. R3. F60\nG00 X50.\nM30`);
    expect(x.moves.filter((m) => m.kind === 'feed')).toHaveLength(1);
  });
});

describe('machining: checks', () => {
  const stock = { min: { x: -50, y: -50, z: -20 }, max: { x: 50, y: 50, z: 0 } };

  it('finds a rapid into uncut material', () => {
    const r = run(`${HEAD}G00 X0 Y0\nG00 Z-5.\nM30`, { stock });
    expect(r.findings.find((f) => f.code === 'rapid-into-material')?.line).toBe(5);
  });

  it('allows a rapid back into a hole already drilled', () => {
    const r = run(`${HEAD}G00 X0 Y0 Z3.\nG01 Z-10. F100\nG00 Z3.\nG00 Z-8.\nM30`, { stock });
    expect(codes(r)).not.toContain('rapid-into-material');
  });

  it('finds a clamp in the way', () => {
    const keepouts = [
      { name: 'clamp', min: { x: 20, y: -10, z: -30 }, max: { x: 40, y: 10, z: 5 } },
    ];
    const r = run(`${HEAD}G00 X0 Y0 Z2.\nG01 X60. F500\nM30`, { keepouts });
    expect(r.findings.find((f) => f.code === 'keepout')?.message).toBe('Tool hits clamp.');
  });

  it('finds travel and spindle limits', () => {
    const r = run(`${HEAD}S20000 M03\nG00 X900.\nM30`, {
      machine: machine({ maxRpm: 12000, travel: { x: [-400, 400] } }),
      tools: [T(1, 10, { maxRpm: 8000 })],
    });
    expect(codes(r)).toEqual(expect.arrayContaining(['travel', 'rpm-machine', 'rpm-tool']));
  });

  it('finds a cut with no length offset, a stopped spindle, an unknown tool and a wrong H', () => {
    const r = run('G21 G90 G94\nT9 M06\nG00 X0 Y0 Z5.\nG01 Z-1. F100\nG43 Z50. H3\nM30');
    expect(codes(r)).toEqual(
      expect.arrayContaining(['no-length-comp', 'spindle-off', 'tool-unknown', 'h-not-t']),
    );
  });

  it('finds an inside corner too tight for the cutter', () => {
    // 8 mm wide slot with a 12 mm cutter: the offset lines cannot meet.
    const prog = `${HEAD}G00 X0 Y0 Z2.\nG01 Z-2. F100\nG01 G41 D1 X4. Y0.\nG01 Y20.\nG01 X-4.\nG01 Y0.\nG01 X4.\nG01 G40 X0 Y0\nM30`;
    const r = run(prog, { dRegisters: { 1: 6 } });
    expect(codes(r)).toContain('comp-gouge');
  });

  it('needs a radius in the D register', () => {
    const r = run(`${HEAD}G00 X0 Y0\nG01 G41 D7 X10. F100\nG01 G40 X0\nM30`);
    expect(codes(r)).toContain('comp-no-d');
  });
});

describe('machining: motion', () => {
  it('reads arcs given by radius, both ways round', () => {
    const short = run(`${HEAD}G00 X0 Y0\nG02 X20. Y0 R10. F100\nM30`);
    const long = run(`${HEAD}G00 X0 Y0\nG02 X10. Y10. R-10. F100\nM30`);
    const arcLen = (r: ReturnType<typeof run>) =>
      r.moves
        .filter((m) => m.kind === 'feed')
        .reduce((s, m) => s + Math.hypot(m.to.x - m.from.x, m.to.y - m.from.y), 0);
    expect(arcLen(short)).toBeCloseTo(Math.PI * 10, 1);
    expect(arcLen(long)).toBeCloseTo(1.5 * Math.PI * 10, 1);
  });

  it('reads incremental moves and inches', () => {
    const r = run(`${HEAD}G00 X0 Y0\nG91 G00 X10. Y5.\nG20 G00 X1.\nM30`);
    const last = r.moves.at(-1)!.to;
    expect(last.x).toBeCloseTo(35.4, 6);
    expect(last.y).toBe(5);
  });

  it('times feeds, rapids and tool changes', () => {
    const r = run(`${HEAD}G00 X0 Y0 Z0\nG01 X100. F600\nM30`);
    const feed = r.moves.find((m) => m.kind === 'feed')!;
    expect(feed.seconds).toBeCloseTo(10, 6);
    expect(r.times.find((t) => t.tool === 1)?.changing).toBe(10);
  });
});
