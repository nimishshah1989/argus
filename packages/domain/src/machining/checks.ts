/**
 * Checks on the tool-centre moves: rapids into material, clamps and other
 * keep-out boxes, axis travel, and spindle speed against tool and machine.
 */
import { HeightMap, MAX_SAMPLES, samples } from './stock.js';
import { dist } from './geometry.js';
import type { Finding, Keepout, Move, RunInput, ToolSpec, Vec3 } from './types.js';

export function toolRadius(tool: ToolSpec | undefined): number {
  if (!tool) return 0;
  return (tool.tipDiameter ?? tool.diameter) / 2;
}

type Speeds = { line: number; tool: number; rpm: number }[];

class Checker {
  readonly out: Finding[] = [];
  private readonly seen = new Set<string>();
  private readonly tools: Map<number, ToolSpec>;
  private readonly map: HeightMap | null;
  private readonly cell: number;

  constructor(private readonly input: RunInput) {
    this.tools = new Map(input.tools.map((t) => [t.number, t]));
    this.cell = cellSize(input.cell);
    this.map = input.stock ? new HeightMap(input.stock, this.cell) : null;
  }

  add(level: Finding['level'], code: string, line: number, message: string): void {
    const key = `${code}:${line}`;
    if (this.seen.has(key)) return;
    this.seen.add(key);
    this.out.push({ level, code, line, message });
  }

  unknownTools(moves: Move[]): void {
    const done = new Set<number>();
    for (const m of moves) {
      if (!m.tool || done.has(m.tool)) continue;
      done.add(m.tool);
      if (!this.tools.has(m.tool))
        this.add('error', 'tool-unknown', m.line, `T${m.tool} is not in the tool list.`);
    }
  }

  path(moves: Move[]): void {
    const step = Math.max(0.5, Math.min(2, this.cell * 1.5));
    for (const m of moves) {
      if (m.kind !== 'rapid' && m.kind !== 'feed') continue;
      if (dist(m.from, m.to) / step > MAX_SAMPLES)
        this.add(
          'warning',
          'move-too-long',
          m.line,
          `Move of ${dist(m.from, m.to).toFixed(0)} mm is checked only every ${(dist(m.from, m.to) / MAX_SAMPLES).toFixed(1)} mm; a narrow clamp or wall could be missed.`,
        );
      const tool = this.tools.get(m.tool);
      for (const p of samples(m.from, m.to, step)) this.point(m, p, tool);
    }
  }

  private point(m: Move, p: Vec3, tool: ToolSpec | undefined): void {
    this.travel(m, p);
    // Before the first tool change only travel is checked.
    if (!m.tool) return;
    const r = toolRadius(tool);
    // One cell of slack so the edge of a hole already cut does not count as material.
    if (m.kind === 'rapid' && this.map?.hits(p, Math.max(0, r - this.cell)))
      this.add(
        'error',
        'rapid-into-material',
        m.line,
        `Rapid move goes into material at ${at(p)}.`,
      );
    if (m.kind === 'feed') this.map?.cut(p, r);
    for (const k of this.input.keepouts ?? [])
      if (touches(k, p, tool)) this.add('error', 'keepout', m.line, `Tool hits ${k.name}.`);
  }

  private travel(m: Move, p: Vec3): void {
    const travel = this.input.machine.travel;
    for (const axis of ['x', 'y', 'z'] as const) {
      const lim = travel?.[axis];
      if (!lim || (p[axis] >= lim[0] - 1e-6 && p[axis] <= lim[1] + 1e-6)) continue;
      const v = p[axis].toFixed(1);
      this.add(
        'error',
        'travel',
        m.line,
        `${axis.toUpperCase()} ${v} is outside the machine's travel ${lim[0]} to ${lim[1]}.`,
      );
    }
  }

  speeds(moves: Move[], speeds: Speeds): void {
    const max = this.input.machine.maxRpm;
    for (const s of speeds)
      if (max && s.rpm > max)
        this.add('error', 'rpm-machine', s.line, `S${s.rpm} is above the spindle's ${max} rpm.`);
    for (const s of speeds) this.toolRpm(s.tool, s.rpm, s.line);
    for (const m of moves) this.toolRpm(m.tool, m.spindle, m.line);
  }

  private toolRpm(number: number, rpm: number, line: number): void {
    const tool = this.tools.get(number);
    if (tool?.maxRpm && rpm > tool.maxRpm)
      this.add(
        'error',
        'rpm-tool',
        line,
        `S${rpm} is above the ${tool.maxRpm} rpm allowed for T${tool.number}.`,
      );
  }

  notices(): void {
    if (!this.input.stock)
      this.add(
        'notice',
        'no-stock',
        0,
        'No raw block given: rapids into material were not checked.',
      );
    if (!this.input.machine.travel)
      this.add('notice', 'no-travel', 0, 'No machine travel given: axis limits were not checked.');
  }
}

/** Cell size kept to 0.1-10 mm so a bad value cannot stall or break the run. */
export function cellSize(cell: number | undefined): number {
  if (cell === undefined || !Number.isFinite(cell)) return 1;
  return Math.min(10, Math.max(0.1, cell));
}

function at(p: Vec3): string {
  return `X${p.x.toFixed(1)} Y${p.y.toFixed(1)} Z${p.z.toFixed(1)}`;
}

/** True when the tool body, tip at p, overlaps a keep-out box. */
function touches(k: Keepout, p: Vec3, tool: ToolSpec | undefined): boolean {
  if (p.z >= k.max.z) return false;
  const dx = Math.max(k.min.x - p.x, 0, p.x - k.max.x);
  const dy = Math.max(k.min.y - p.y, 0, p.y - k.max.y);
  const reach = p.z + (tool?.length ?? 0);
  return Math.hypot(dx, dy) < (tool?.diameter ?? 0) / 2 && reach > k.min.z;
}

export function checkMoves(moves: Move[], input: RunInput, speeds: Speeds): Finding[] {
  const c = new Checker(input);
  c.unknownTools(moves);
  c.path(moves);
  c.speeds(moves, speeds);
  c.notices();
  return c.out;
}
