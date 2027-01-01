/** Drilling, tapping and boring cycles (G73, G76, G81-G89) as programmed motions. */
import { word, type Block } from './parse.js';
import type { Motion } from './path.js';
import type { Finding, MachineSpec, Vec3 } from './types.js';

export interface CycleParams {
  code: number;
  /** Bottom of the hole, absolute. */
  z: number;
  /** R plane, absolute. */
  r: number;
  q?: number;
  /** Dwell, ms. */
  p?: number;
  /** Feed to use in the hole, mm/min (already converted for taps). */
  feed: number;
  returnTo: 'initial' | 'r';
  initialZ: number;
}

export interface HoleArgs {
  at: Vec3;
  x: number;
  y: number;
  cycle: CycleParams;
  machine: MachineSpec;
  base: Pick<Motion, 'line' | 'tool' | 'spindle' | 'operation'>;
}

export const CYCLES = new Set([73, 74, 76, 81, 82, 83, 84, 85, 86, 87, 88, 89]);
const SUPPORTED = new Set([73, 76, 81, 82, 83, 84, 85, 86, 89]);
const FEED_OUT = new Set([84, 85, 89]);
const DWELL = new Set([82, 89]);
const SHIFT = {
  'x+': { x: 1, y: 0 },
  'x-': { x: -1, y: 0 },
  'y+': { x: 0, y: 1 },
  'y-': { x: 0, y: -1 },
} as const;

/** Feed for a tapping cycle, mm/min, with a finding when F looks like a pitch under G94. */
export function tapFeed(
  b: Block,
  ctx: { spindle: number; perRev: boolean; scale: number; machine: MachineSpec },
  findings: Finding[],
): number {
  const { spindle, perRev, machine } = ctx;
  const f = (word(b, 'F') ?? 0) * ctx.scale;
  if (perRev || machine.tapFeed === 'pitch') return f * spindle;
  if (f > 0 && f < 5 * ctx.scale && spindle > 50)
    findings.push({
      level: 'error',
      code: 'tap-feed-pitch',
      line: b.line,
      message:
        `Tap feed F${f} at S${spindle} in G94 reads as ${f} mm/min, not a pitch. ` +
        `If this controller takes the pitch in F here, set the machine's tap feed to "pitch"; ` +
        `otherwise F should be ${+(f * spindle).toFixed(1)} (pitch x rpm).`,
    });
  return f;
}

class Hole {
  readonly motions: Motion[] = [];
  constructor(
    public p: Vec3,
    private readonly a: HoleArgs,
  ) {}

  rapid(to: Partial<Vec3>): void {
    const n = { x: to.x ?? this.p.x, y: to.y ?? this.p.y, z: to.z ?? this.p.z };
    this.motions.push({ ...this.a.base, kind: 'rapid', from: this.p, to: n, feed: 0 });
    this.p = n;
  }

  feed(z: number): void {
    const n = { ...this.p, z };
    this.motions.push({
      ...this.a.base,
      kind: 'feed',
      from: this.p,
      to: n,
      feed: this.a.cycle.feed,
    });
    this.p = n;
  }

  dwell(ms: number): void {
    if (ms > 0)
      this.motions.push({
        ...this.a.base,
        kind: 'dwell',
        from: this.p,
        to: this.p,
        feed: 0,
        seconds: ms / 1000,
      });
  }

  /** G83 goes back to R after each peck; G73 only backs off a little. */
  peck(q: number): void {
    const { cycle: c, machine } = this.a;
    const full = c.code === 83;
    let depth = c.r;
    while (depth > c.z + 1e-9) {
      if (full && depth < c.r) this.rapid({ z: depth + machine.peckClearance });
      depth = Math.max(depth - q, c.z);
      this.feed(depth);
      if (depth > c.z + 1e-9) this.rapid({ z: full ? c.r : depth + machine.peckClearance });
    }
  }

  out(): void {
    const c = this.a.cycle;
    const back = c.returnTo === 'initial' ? Math.max(c.initialZ, c.r) : c.r;
    if (FEED_OUT.has(c.code)) {
      this.feed(c.r);
      this.rapid({ z: back });
      return;
    }
    // G76: orient, shift off the wall by Q, rapid out, shift back. The shift direction is a machine parameter.
    const q = c.code === 76 ? (c.q ?? 0) : 0;
    const dir = SHIFT[this.a.machine.boringShift ?? 'x+'];
    this.rapid({ x: this.a.x + dir.x * q, y: this.a.y + dir.y * q });
    this.rapid({ z: back });
    this.rapid({ x: this.a.x, y: this.a.y });
  }
}

/** Motions for one hole, starting from `at`. Returns the motions and where the tool ends. */
export function holeMotions(a: HoleArgs, findings: Finding[]): { motions: Motion[]; end: Vec3 } {
  const c = a.cycle;
  const line = a.base.line;
  if (!SUPPORTED.has(c.code))
    findings.push({
      level: 'warning',
      code: 'cycle-unsupported',
      line,
      message: `Cycle G${c.code} is not simulated; shown as a straight feed.`,
    });
  if (c.code === 76 && !a.machine.boringShift)
    findings.push({
      level: 'notice',
      code: 'bore-shift-assumed',
      line,
      message: 'G76 shift direction not set for this machine; shown as +X.',
    });
  if (c.r < c.z)
    findings.push({
      level: 'error',
      code: 'cycle-r-below-z',
      line,
      message: 'R plane is below the hole bottom.',
    });
  const h = new Hole(a.at, a);
  h.rapid({ x: a.x, y: a.y });
  h.rapid({ z: c.r });
  const peck = (c.code === 83 || c.code === 73) && (c.q ?? 0) > 0;
  if (peck) h.peck(c.q!);
  else h.feed(c.z);
  if (DWELL.has(c.code)) h.dwell(c.p ?? 0);
  h.out();
  return { motions: h.motions.filter((m) => m.kind !== 'rapid' || distance(m) > 0), end: h.p };
}

function distance(m: Motion): number {
  return Math.hypot(m.to.x - m.from.x, m.to.y - m.from.y, m.to.z - m.from.z);
}
