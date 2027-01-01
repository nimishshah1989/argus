/**
 * Cutter radius compensation (G41/G42) on the programmed path.
 * Arcs are broken into short chords first; each chord is offset by the radius;
 * outside corners get an arc round the corner, inside corners meet where the
 * offset lines cross. A crossing outside both chords is reported as a gouge.
 */
import { EPS, arcPoints, distXY, intersect } from './geometry.js';
import type { CompSide, Motion } from './path.js';
import type { Finding, Vec3 } from './types.js';

interface Seg {
  a: Vec3;
  b: Vec3;
  src: Motion;
}

interface OffsetSeg {
  s: Vec3;
  e: Vec3;
  dir: { x: number; y: number };
  src: Motion;
  vertex: Vec3;
  /** Points of the arc round an outside corner after this piece. */
  after: Vec3[];
}

type Piece = OffsetSeg | { vertical: Seg };

/** Straight-line pieces of one motion (arcs split into chords). */
export function pieces(m: Motion): Seg[] {
  if (!m.arc) return [{ a: m.from, b: m.to, src: m }];
  const out: Seg[] = [];
  let prev = m.from;
  for (const p of arcPoints(m.from, m.to, m.arc.centre, m.arc.cw)) {
    out.push({ a: prev, b: p, src: m });
    prev = p;
  }
  return out;
}

function plainMove(src: Motion, from: Vec3, to: Vec3): Motion {
  const { comp: _c, arc: _a, ...rest } = src;
  return { ...rest, from, to };
}

function offset(s: Seg, side: CompSide, r: number): Piece {
  const len = distXY(s.a, s.b);
  if (len < EPS) return { vertical: s };
  const dir = { x: (s.b.x - s.a.x) / len, y: (s.b.y - s.a.y) / len };
  const n = side === 'left' ? { x: -dir.y * r, y: dir.x * r } : { x: dir.y * r, y: -dir.x * r };
  return {
    s: { x: s.a.x + n.x, y: s.a.y + n.y, z: s.a.z },
    e: { x: s.b.x + n.x, y: s.b.y + n.y, z: s.b.z },
    dir,
    src: s.src,
    vertex: s.b,
    after: [],
  };
}

/** Joins two neighbouring offset pieces: an arc outside, a trim inside. */
function join(
  p: OffsetSeg,
  q: OffsetSeg,
  comp: { side: CompSide; radius: number },
  findings: Finding[],
): void {
  const { side, radius: r } = comp;
  if (distXY(p.e, q.s) < 1e-4) return;
  const cross = p.dir.x * q.dir.y - p.dir.y * q.dir.x;
  const outside = side === 'left' ? cross < 1e-9 : cross > -1e-9;
  if (outside) {
    const v = p.vertex;
    p.after = arcPoints({ ...p.e, z: v.z }, { ...q.s, z: v.z }, v, side === 'left');
    return;
  }
  const hit = intersect(p.s, p.dir, q.s, q.dir);
  if (!hit) return;
  const within = (t: number, a: Vec3, b: Vec3) => t > -1e-6 && t < distXY(a, b) + 1e-6;
  if (!within(hit.t, p.s, p.e) || !within(hit.s, q.s, q.e))
    findings.push({
      level: 'error',
      code: 'comp-gouge',
      line: q.src.line,
      message: `Cutter radius ${r} is too large for this inside corner; the tool would cut into the part.`,
    });
  const x = { x: p.s.x + p.dir.x * hit.t, y: p.s.y + p.dir.y * hit.t };
  p.e = { ...x, z: p.e.z };
  q.s = { ...x, z: q.s.z };
}

/** Tool-centre moves through the offset pieces, starting at `at`. */
function walk(list: Piece[], at: Vec3, out: Motion[]): Vec3 {
  for (const o of list) {
    if ('vertical' in o) {
      const to = { x: at.x, y: at.y, z: o.vertical.b.z };
      if (Math.abs(to.z - at.z) > EPS) out.push(plainMove(o.vertical.src, at, to));
      at = to;
      continue;
    }
    if (distXY(at, o.s) > 1e-4 || Math.abs(at.z - o.s.z) > EPS) out.push(plainMove(o.src, at, o.s));
    out.push(plainMove(o.src, o.s, o.e));
    at = o.e;
    for (const p of o.after) {
      out.push(plainMove(o.src, at, p));
      at = p;
    }
  }
  return at;
}

/**
 * Resolves one compensated run: the start move, the moves while on, and the
 * cancel move (if the program has one). Returns tool-centre motions.
 */
export function compensate(run: Motion[], findings: Finding[]): Motion[] {
  const first = run[0]!;
  const { side, radius } = first.comp!;
  const last = run[run.length - 1]!;
  const ends = last.comp?.phase === 'end';
  const list = run
    .slice(1, ends ? -1 : undefined)
    .flatMap(pieces)
    .map((s) => offset(s, side, radius));
  const flat = list.filter((o): o is OffsetSeg => 'dir' in o);
  for (let i = 0; i + 1 < flat.length; i++)
    join(flat[i]!, flat[i + 1]!, { side, radius }, findings);

  const start = { ...(flat[0]?.s ?? first.to), z: first.to.z };
  const out: Motion[] = [plainMove(first, first.from, start)];
  const at = walk(list, start, out);
  if (ends) out.push(plainMove(last, at, last.to));
  else
    findings.push({
      level: 'warning',
      code: 'comp-not-cancelled',
      line: last.line,
      message: 'Cutter radius compensation is still on here (no G40 before this point).',
    });
  return out;
}

/** Walks the whole programmed path and resolves every compensated run. */
export function resolveComp(motions: Motion[], findings: Finding[]): Motion[] {
  const out: Motion[] = [];
  let i = 0;
  while (i < motions.length) {
    const m = motions[i]!;
    if (m.comp?.phase !== 'start') {
      // Arcs become chords here so timing and checks follow the real path.
      out.push(...pieces(m).map((p) => plainMove(m, p.a, p.b)));
      i++;
      continue;
    }
    let j = i + 1;
    while (j < motions.length && motions[j]!.comp?.phase === 'on') j++;
    const end = j < motions.length && motions[j]!.comp?.phase === 'end' ? j + 1 : j;
    out.push(...compensate(motions.slice(i, end), findings));
    i = end;
  }
  return out;
}
