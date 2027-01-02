/**
 * Check a CNC program (ADR 0491, screen S98): everything the page works out, kept pure so it can be tested. The
 * program is read in the browser by the machining engine (ADR 0490); nothing is sent to the server or saved.
 */
import type {
  Controller,
  Finding,
  Move,
  RunInput,
  RunResult,
  Stock,
  ToolSpec,
} from '@uptimo/domain/machining';
import type { CapacityReply } from '@uptimo/shared/machine-specs';

/** One tool the program calls, as the person confirms it. A diameter read from the program's own note says so. */
export interface ToolRow {
  number: number;
  diameter: number | null;
  maxRpm: number | null;
  /** The program's heading for this tool, e.g. "T4 DRILL 8.5 TAP HOLES". */
  note: string | null;
  fromNote: boolean;
}

/** What the plant has confirmed about this machine's model (ADR 0280). A value nobody entered is absent. */
export interface MachineFacts {
  code: string;
  model: string | null;
  modelKey: string | null;
  xTravel?: number;
  yTravel?: number;
  zTravel?: number;
  maxRpm?: number;
}

export interface Block {
  x: [number, number];
  y: [number, number];
  z: [number, number];
}

export interface CheckForm {
  program: string;
  controller: Controller;
  rapidRate: number;
  toolChangeSeconds: number;
  tapFeed: 'per-minute' | 'pitch';
  tools: ToolRow[];
  block: Block | null;
}

/**
 * Machine types whose programs the engine reads: milling (VMC, HMC, machining centres, milling machines). Lathes and
 * turning centres use other G-code (diameter X, G71 cycles) and are not offered the check yet.
 */
export function runsPrograms(type: string | null | undefined): boolean {
  const t = type ?? '';
  return !/\b(TURNING|LATHE|VTL)\b/i.test(t) && /\b(VMC|HMC|MACHINING|MILL(ING)?)\b/i.test(t);
}

const TOOL_WORD = /\b(MILL|DRILL|REAMER|BAR|DIA|COUNTERBORE|CUTTER|TAP\s+M)\s*(\d+(?:\.\d+)?)/i;

/** A diameter the program's own note names right after a tool word ("DRILL 8.5", "TAP M10X1.5", "DIA 50"). */
export function diameterFromNote(note: string): number | null {
  const m = TOOL_WORD.exec(note);
  if (!m) return null;
  const d = Number(m[2]);
  return d > 0 && d <= 500 ? d : null;
}

const HEADING = /\(([^)]*\bT(\d+)\b[^)]*)\)/i;
const CALL = /(?:^|[^A-Z])T(\d+)(?=\D|$)/i;

function stripComments(line: string): string {
  return line.replace(/\([^)]*\)/g, '').replace(/;.*$/, '');
}

/** The tools the program changes to, in the order it first calls them, with the note heading each one. */
export function toolsOf(program: string): ToolRow[] {
  const notes = new Map<number, string>();
  const order: number[] = [];
  for (const line of program.split(/\r?\n/)) {
    const heading = HEADING.exec(line);
    if (heading) notes.set(Number(heading[2]), heading[1]!.replace(/-{2,}/g, '').trim());
    const code = stripComments(line);
    if (!/M0?6\b/i.test(code)) continue;
    const call = CALL.exec(code);
    const n = call ? Number(call[1]) : NaN;
    if (Number.isInteger(n) && n > 0 && !order.includes(n)) order.push(n);
  }
  return order.map((number) => {
    const note = notes.get(number) ?? null;
    const diameter = note ? diameterFromNote(note) : null;
    return { number, diameter, maxRpm: null, note, fromNote: diameter !== null };
  });
}

/** Keeps what the person already typed for a tool when the program text changes. */
export function mergeTools(next: ToolRow[], kept: ToolRow[]): ToolRow[] {
  return next.map((row) => kept.find((k) => k.number === row.number) ?? row);
}

const numberOf = (v: unknown): number | undefined =>
  typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : undefined;

/** This machine and the confirmed specs of its model, from the capacity reply. */
export function factsOf(reply: CapacityReply | undefined, machineId: string): MachineFacts | null {
  const machine = reply?.machines.find((m) => m.id === machineId);
  if (!machine) return null;
  const model = reply?.models.find(
    (m) => m.key === machine.modelKey || m.aliases.includes(machine.modelKey ?? ''),
  );
  const spec = (k: 'xTravel' | 'yTravel' | 'zTravel' | 'spindleSpeed') =>
    numberOf(model?.specs[k]?.value);
  const facts: MachineFacts = {
    code: machine.code,
    model: machine.model,
    modelKey: machine.modelKey,
  };
  const x = spec('xTravel');
  const y = spec('yTravel');
  const z = spec('zTravel');
  const rpm = spec('spindleSpeed');
  if (x) facts.xTravel = x;
  if (y) facts.yTravel = y;
  if (z) facts.zTravel = z;
  if (rpm) facts.maxRpm = rpm;
  return facts;
}

/** What the engine runs. D registers follow the common shop habit D n = radius of T n. */
export function runInputOf(form: CheckForm, facts: MachineFacts | null): RunInput {
  const tools: ToolSpec[] = form.tools
    .filter((t) => t.diameter !== null && t.diameter > 0)
    .map((t) => ({
      number: t.number,
      diameter: t.diameter!,
      ...(t.maxRpm ? { maxRpm: t.maxRpm } : {}),
      ...(t.note ? { name: t.note } : {}),
    }));
  const dRegisters = Object.fromEntries(tools.map((t) => [t.number, t.diameter / 2]));
  const input: RunInput = {
    program: form.program,
    machine: {
      controller: form.controller,
      rapidRate: form.rapidRate,
      toolChangeSeconds: form.toolChangeSeconds,
      home: { z: (form.block?.z[1] ?? 0) + 100 },
      peckClearance: 1,
      tapFeed: form.tapFeed,
      ...(facts?.maxRpm ? { maxRpm: facts.maxRpm } : {}),
    },
    tools,
    dRegisters,
  };
  const stock = stockOf(form.block);
  if (stock) input.stock = stock;
  return input;
}

function stockOf(block: Block | null): Stock | null {
  if (!block) return null;
  const ok = ([a, b]: [number, number]) => Number.isFinite(a) && Number.isFinite(b) && b > a;
  if (!ok(block.x) || !ok(block.y) || !ok(block.z)) return null;
  return {
    min: { x: block.x[0], y: block.y[0], z: block.z[0] },
    max: { x: block.x[1], y: block.y[1], z: block.z[1] },
  };
}

export interface Span {
  x: [number, number];
  y: [number, number];
}

/** How far the tool centre goes in X and Y while it cuts or moves at rapid. */
export function spanOf(moves: Move[]): Span | null {
  let span: Span | null = null;
  for (const m of moves) {
    if (m.kind !== 'rapid' && m.kind !== 'feed') continue;
    for (const p of [m.from, m.to]) {
      if (!span) span = { x: [p.x, p.x], y: [p.y, p.y] };
      span.x = [Math.min(span.x[0], p.x), Math.max(span.x[1], p.x)];
      span.y = [Math.min(span.y[0], p.y), Math.max(span.y[1], p.y)];
    }
  }
  return span;
}

/**
 * The machine's travel against how far the program moves. The work offset is not known here, so only a program
 * wider than the whole travel is an error; one that fits still has to be set up where it fits.
 */
export function travelFindings(span: Span | null, facts: MachineFacts | null): Finding[] {
  if (!span || !facts) return [];
  const out: Finding[] = [];
  for (const axis of ['x', 'y'] as const) {
    const travel = axis === 'x' ? facts.xTravel : facts.yTravel;
    const width = span[axis][1] - span[axis][0];
    if (travel && width > travel)
      out.push({
        level: 'error',
        code: 'span-over-travel',
        line: 0,
        message: `The program moves ${Math.round(width)} mm in ${axis.toUpperCase()}; the machine travels ${travel} mm.`,
      });
  }
  return out;
}

const RANK = { error: 0, warning: 1, notice: 2 } as const;

/** Every finding, the engine's and the travel check's, worst first, then by line. */
/** What the person left blank, not a fault in the program: a tool with no diameter, a D with no radius (ADR 0491). */
export const INPUT_GAPS: ReadonlySet<string> = new Set(['tool-unknown', 'comp-no-d']);

export function findingsOf(result: RunResult, facts: MachineFacts | null): Finding[] {
  // The page checks travel itself (as width): the engine's "no travel given" only stands when the model has none.
  const travelKnown = Boolean(facts?.xTravel || facts?.yTravel);
  const engine = result.findings
    .filter((f) => !(travelKnown && f.code === 'no-travel'))
    .map((f): Finding => (INPUT_GAPS.has(f.code) ? { ...f, level: 'warning' } : f));
  const all = [...travelFindings(spanOf(result.moves), facts), ...engine];
  return all.sort((a, b) => RANK[a.level] - RANK[b.level] || a.line - b.line);
}

export interface Counts {
  error: number;
  warning: number;
  notice: number;
}

export function countsOf(findings: Finding[]): Counts {
  const c: Counts = { error: 0, warning: 0, notice: 0 };
  for (const f of findings) c[f.level] += 1;
  return c;
}

/** "28 min 24 s", "1 h 02 min", "45 s". */
export function clock(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (h > 0) return `${h} h ${String(m).padStart(2, '0')} min`;
  if (m > 0) return `${m} min ${String(s % 60).padStart(2, '0')} s`;
  return `${s} s`;
}

/** One program line as the reader counts it (the engine counts from 0). */
export const lineLabel = (line: number): number => line + 1;

export interface TopView {
  viewBox: string;
  rapids: string;
  feeds: string;
  block: { x: number; y: number; w: number; h: number } | null;
}

const f1 = (n: number) => Number(n.toFixed(1));

/** The path seen from above, as SVG path data: Y up, as on the machine. Null when nothing moves. */
export function topViewOf(moves: Move[], block: Block | null): TopView | null {
  const span = spanOf(moves);
  if (!span) return null;
  const stock = stockOf(block);
  const x0 = Math.min(span.x[0], stock?.min.x ?? Infinity);
  const x1 = Math.max(span.x[1], stock?.max.x ?? -Infinity);
  const y0 = Math.min(span.y[0], stock?.min.y ?? Infinity);
  const y1 = Math.max(span.y[1], stock?.max.y ?? -Infinity);
  const pad = Math.max(5, (x1 - x0 + y1 - y0) * 0.03);
  const seg = (m: Move) => `M${f1(m.from.x)} ${f1(-m.from.y)}L${f1(m.to.x)} ${f1(-m.to.y)}`;
  return {
    viewBox: `${f1(x0 - pad)} ${f1(-y1 - pad)} ${f1(x1 - x0 + 2 * pad)} ${f1(y1 - y0 + 2 * pad)}`,
    rapids: moves
      .filter((m) => m.kind === 'rapid')
      .map(seg)
      .join(''),
    feeds: moves
      .filter((m) => m.kind === 'feed')
      .map(seg)
      .join(''),
    block: stock
      ? {
          x: stock.min.x,
          y: -stock.max.y,
          w: stock.max.x - stock.min.x,
          h: stock.max.y - stock.min.y,
        }
      : null,
  };
}
