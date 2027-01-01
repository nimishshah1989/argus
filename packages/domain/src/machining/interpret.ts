/**
 * Runs a program block by block into programmed motions (before cutter
 * compensation), with the stops and findings met on the way.
 */
import { CYCLES, holeMotions, tapFeed } from './cycles.js';
import { arcCentre } from './geometry.js';
import { codes, parseProgram, word, type Block } from './parse.js';
import type { Motion } from './path.js';
import { AXES, KNOWN_G, KNOWN_M, MODAL, STOPS, type Modes } from './modal.js';
import type { Finding, MachineSpec, RunInput, Stop, Vec3 } from './types.js';

export interface Interpreted {
  motions: Motion[];
  stops: Stop[];
  findings: Finding[];
  /** Spindle speed per line where it was set, for checks. */
  speeds: { line: number; tool: number; rpm: number }[];
}

interface Cycle {
  code: number;
  z: number;
  r: number;
  q?: number;
  p?: number;
  f: number;
  initial: number;
}

class Interpreter {
  readonly out: Interpreted = { motions: [], stops: [], findings: [], speeds: [] };
  private readonly machine: MachineSpec;
  private blocks: Block[] = [];
  private pos: Vec3;
  private modes: Modes = { absolute: true, scale: 1, perRev: false, returnInitial: true };
  private motion = 0;
  private feed = 0;
  private spindle = 0;
  private spindleOn = false;
  private tool = 0;
  private pending = 0;
  private lengthComp = false;
  private cycle: Cycle | null = null;
  private comp: { side: 'left' | 'right'; radius: number } | null = null;
  private operation = 'Start';
  private ended = false;
  /** Compensation turned on or off by a block with no move takes effect on the next move. */
  private pendingPhase: 'start' | 'end' | null = null;

  constructor(private readonly input: RunInput) {
    this.machine = input.machine;
    this.pos = { x: 0, y: 0, z: input.machine.home.z };
  }

  run(): Interpreted {
    this.blocks = parseProgram(this.input.program);
    for (const b of this.blocks) {
      this.block(b);
      if (this.ended) break;
    }
    return this.out;
  }

  private warn(
    line: number,
    code: string,
    message: string,
    level: Finding['level'] = 'warning',
  ): void {
    this.out.findings.push({ level, code, line, message });
  }

  private block(b: Block): void {
    const heading = b.comment === undefined ? null : /^---\s*(.*?)\s*---$/.exec(b.comment);
    if (heading) this.operation = heading[1]!;
    for (const bad of b.unread) this.warn(b.line, 'unread-word', `Could not read "${bad}".`);
    if (!b.words.length) return;
    const g = codes(b, 'G');
    const m = codes(b, 'M');
    this.unknownCodes(b, g, m);
    this.otherAxes(b);
    for (const c of g) MODAL[c]?.(this.modes);
    this.settings(b, m);
    this.toolCodes(b, g, m);
    this.moveCodes(b, g);
    this.stop(b, m);
  }

  private unknownCodes(b: Block, g: number[], m: number[]): void {
    for (const c of g)
      if (!KNOWN_G.has(c)) this.warn(b.line, 'unsupported-code', `G${c} is not simulated.`);
    for (const c of m)
      if (!KNOWN_M.has(c))
        this.warn(b.line, 'unsupported-code', `M${c} is not simulated.`, 'notice');
    if (g.includes(18) || g.includes(19))
      this.warn(b.line, 'plane', 'Only the XY plane (G17) is simulated.', 'error');
  }

  private otherAxes(b: Block): void {
    const other = b.words.filter(([l]) => 'ABCUVW'.includes(l)).map(([l]) => l);
    for (const l of new Set(other))
      this.warn(
        b.line,
        'axis-unsupported',
        `${l} axis moves are not simulated; this block is shown without them.`,
        'error',
      );
  }

  private cancelComp(b: Block): void {
    if (this.comp && !this.has(b, 'XYZIJ')) this.pendingPhase = 'end';
    this.comp = null;
  }

  private settings(b: Block, m: number[]): void {
    const f = word(b, 'F');
    if (f !== undefined) this.feed = f * this.modes.scale;
    const s = word(b, 'S');
    if (s !== undefined) {
      this.spindle = s;
      this.out.speeds.push({ line: b.line, tool: this.tool, rpm: s });
    }
    const t = word(b, 'T');
    if (t !== undefined) this.pending = t;
    if (m.includes(3) || m.includes(4)) this.spindleOn = true;
    if (m.includes(5)) this.spindleOn = false;
  }

  private toolCodes(b: Block, g: number[], m: number[]): void {
    if (m.includes(6)) this.toolChange(b);
    if (g.includes(43)) this.lengthOffset(b);
    if (g.includes(49)) this.lengthComp = false;
    if (g.includes(40)) this.cancelComp(b);
    if (g.includes(80)) this.cycle = null;
    for (const c of [0, 1, 2, 3]) if (g.includes(c)) this.motion = c;
  }

  private toolChange(b: Block): void {
    if (this.comp)
      this.warn(
        b.line,
        'toolchange-with-comp',
        'Tool change while radius compensation is on.',
        'error',
      );
    if (this.cycle)
      this.warn(
        b.line,
        'toolchange-in-cycle',
        'Tool change while a drilling cycle is active (no G80).',
      );
    const at = this.pos;
    this.tool = this.pending;
    this.spindleOn = false;
    this.push(b, {
      kind: 'toolChange',
      from: at,
      to: at,
      feed: 0,
      seconds: this.machine.toolChangeSeconds,
    });
    this.lengthComp = false;
    this.cycle = null;
  }

  private lengthOffset(b: Block): void {
    this.lengthComp = true;
    const h = word(b, 'H');
    if (h !== undefined && h !== this.tool)
      this.warn(
        b.line,
        'h-not-t',
        `Length offset H${h} does not match tool T${this.tool}. Check it is meant.`,
      );
  }

  private push(b: Block, m: Omit<Motion, 'line' | 'tool' | 'spindle' | 'operation'>): void {
    const spindle = this.spindleOn ? this.spindle : 0;
    this.out.motions.push({
      line: b.line,
      tool: this.tool,
      spindle,
      operation: this.operation,
      ...m,
    });
  }

  private target(b: Block): Vec3 {
    const { absolute, scale } = this.modes;
    const get = (axis: (typeof AXES)[number]) => {
      const v = word(b, axis.toUpperCase());
      if (v === undefined) return this.pos[axis];
      return absolute ? v * scale : this.pos[axis] + v * scale;
    };
    return { x: get('x'), y: get('y'), z: get('z') };
  }

  private has(b: Block, letters: string): boolean {
    return [...letters].some((l) => word(b, l) !== undefined);
  }

  private moveCodes(b: Block, g: number[]): void {
    if (g.includes(4)) return this.dwell(b);
    if (g.includes(28)) return this.home(b);
    this.cycleCodes(b, g);
    if (this.cycle && this.has(b, 'XY')) return this.hole(b, this.cycle);
    const starts = g.includes(41) || g.includes(42);
    if (starts) this.startComp(b, g.includes(41) ? 'left' : 'right');
    if (this.has(b, 'XYZIJ')) return this.move(b, this.phase(starts, g));
    if (starts) this.pendingPhase = 'start';
    if (starts)
      this.warn(
        b.line,
        'comp-no-move',
        'G41/G42 without a move: compensation starts on the next move.',
        'notice',
      );
  }

  private cycleCodes(b: Block, g: number[]): void {
    const code = g.find((c) => CYCLES.has(c));
    if (code !== undefined) return this.defineCycle(b, code);
    // A motion code (G00-G03) ends a drilling cycle, as on FANUC and Mitsubishi.
    if ([0, 1, 2, 3].some((c) => g.includes(c))) this.cycle = null;
  }

  private phase(starts: boolean, g: number[]): 'start' | 'on' | 'end' | undefined {
    if (starts) return 'start';
    if (g.includes(40)) return 'end';
    const pending = this.pendingPhase;
    this.pendingPhase = null;
    return pending ?? (this.comp ? 'on' : undefined);
  }

  private dwell(b: Block): void {
    const x = word(b, 'X');
    const seconds = x ?? (word(b, 'P') ?? 0) / 1000;
    this.push(b, { kind: 'dwell', from: this.pos, to: this.pos, feed: 0, seconds });
  }

  /** G28: through the intermediate point (given axes only), then home on those axes. */
  private home(b: Block): void {
    const via = this.target(b);
    const axes = AXES.filter((a) => word(b, a.toUpperCase()) !== undefined);
    const mid = { ...this.pos };
    for (const a of axes) mid[a] = via[a];
    this.push(b, { kind: 'rapid', from: this.pos, to: mid, feed: 0 });
    const home = { ...mid };
    for (const a of axes) home[a] = this.machine.home[a] ?? home[a];
    this.push(b, { kind: 'rapid', from: mid, to: home, feed: 0 });
    this.pos = home;
  }

  private defineCycle(b: Block, code: number): void {
    const z = word(b, 'Z');
    const r = word(b, 'R');
    if (z === undefined || r === undefined) {
      this.warn(b.line, 'cycle-missing', `G${code} needs both Z and R.`, 'error');
      return;
    }
    const { absolute, scale } = this.modes;
    const level = (v: number) => (absolute ? v * scale : this.pos.z + v * scale);
    const tap = code === 84 || code === 74;
    const f = tap
      ? tapFeed(
          b,
          { spindle: this.spindle, perRev: this.modes.perRev, scale, machine: this.machine },
          this.out.findings,
        )
      : this.modes.perRev
        ? this.feed * this.spindle
        : this.feed;
    if (f <= 0) this.warn(b.line, 'no-feed', `G${code} with no feed rate set.`, 'error');
    const q = word(b, 'Q');
    const initial = this.cycle?.initial ?? this.pos.z;
    this.cycle = {
      code,
      z: level(z),
      r: level(r),
      q: q === undefined ? undefined : q * scale,
      p: word(b, 'P'),
      f,
      initial,
    };
    if (!absolute)
      this.warn(
        b.line,
        'cycle-incremental',
        'Incremental cycles read Z and R from the start point.',
        'notice',
      );
  }

  private hole(b: Block, c: Cycle): void {
    this.cuttingChecks(b);
    const to = this.target(b);
    const params = {
      ...c,
      feed: c.f,
      returnTo: this.modes.returnInitial ? 'initial' : 'r',
      initialZ: c.initial,
    } as const;
    const base = {
      line: b.line,
      tool: this.tool,
      spindle: this.spindleOn ? this.spindle : 0,
      operation: this.operation,
    };
    const res = holeMotions(
      { at: this.pos, x: to.x, y: to.y, cycle: params, machine: this.machine, base },
      this.out.findings,
    );
    this.out.motions.push(...res.motions);
    this.pos = res.end;
  }

  private cuttingChecks(b: Block): void {
    if (!this.tool) return;
    if (!this.spindleOn)
      this.warn(b.line, 'spindle-off', 'Cutting with the spindle stopped.', 'error');
    if (!this.lengthComp)
      this.warn(
        b.line,
        'no-length-comp',
        'Cutting without tool length compensation (G43).',
        'error',
      );
  }

  private startComp(b: Block, side: 'left' | 'right'): void {
    const d = word(b, 'D');
    const radius = d === undefined ? undefined : this.input.dRegisters?.[d];
    if (radius === undefined)
      this.warn(
        b.line,
        'comp-no-d',
        `No radius known for D${d ?? '?'}; compensation is shown as zero.`,
        'error',
      );
    this.comp = { side, radius: radius ?? 0 };
  }

  private move(b: Block, phase: 'start' | 'on' | 'end' | undefined): void {
    const to = this.target(b);
    const side = this.comp?.side ?? 'left';
    const comp = phase ? { comp: { side, radius: this.comp?.radius ?? 0, phase } } : {};
    if (this.motion === 0) {
      this.push(b, { kind: 'rapid', from: this.pos, to, feed: 0, ...comp });
    } else {
      const feed = this.modes.perRev ? this.feed * this.spindle : this.feed;
      if (feed <= 0) this.warn(b.line, 'no-feed', 'Feed move with no feed rate set.', 'error');
      this.cuttingChecks(b);
      const arc = this.motion > 1 ? this.arc(b, to) : undefined;
      this.push(b, { kind: 'feed', from: this.pos, to, feed, ...comp, ...(arc ? { arc } : {}) });
    }
    this.pos = to;
  }

  private arc(b: Block, to: Vec3): Motion['arc'] {
    const cw = this.motion === 2;
    const { scale } = this.modes;
    const r = word(b, 'R');
    const ij = { i: (word(b, 'I') ?? 0) * scale, j: (word(b, 'J') ?? 0) * scale };
    const res = arcCentre(this.pos, to, cw, r === undefined ? ij : { r: r * scale });
    if (typeof res === 'string') {
      this.warn(b.line, 'arc-bad', res, 'error');
      return undefined;
    }
    return { centre: res, cw };
  }

  private stop(b: Block, m: number[]): void {
    const hit = STOPS.find(([c]) => m.includes(c));
    if (!hit) return;
    const note = b.comment ?? this.blocks[b.line - 1]?.comment;
    this.out.stops.push({ line: b.line, code: hit[1], ...(note ? { note } : {}) });
    if (hit[1] === 'M30' || hit[1] === 'M02') this.ended = true;
  }
}

export function interpret(input: RunInput): Interpreted {
  return new Interpreter(input).run();
}
