/** Plane geometry for the machining engine: arcs to points, lengths. */
import type { Vec3 } from './types.js';

export const EPS = 1e-6;
/** Largest gap between an arc and the chords that stand for it, mm. */
export const CHORD_TOLERANCE = 0.01;
const MAX_ARC_POINTS = 20000;
/** Largest arc radius read as real, mm. A VMC table is far smaller. */
export const MAX_ARC_RADIUS = 10000;

export function dist(a: Vec3, b: Vec3): number {
  return Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
}

export function distXY(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

/** Centre of an arc given by radius (R word). Negative R takes the long way round. */
export function centreFromRadius(
  from: Vec3,
  to: Vec3,
  r: number,
  cw: boolean,
): { x: number; y: number } | null {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const chord = Math.hypot(dx, dy);
  const rad = Math.abs(r);
  if (chord < EPS || chord > 2 * rad + 1e-4) return null;
  const h = Math.sqrt(Math.max(0, rad * rad - (chord / 2) ** 2));
  const mx = from.x + dx / 2;
  const my = from.y + dy / 2;
  // Left of the chord for a short CCW arc; flip for CW and for the long way.
  let sign = cw ? -1 : 1;
  if (r < 0) sign = -sign;
  return { x: mx - (sign * h * dy) / chord, y: my + (sign * h * dx) / chord };
}

/** Sweep angle in radians, signed (CCW positive). A closed arc is a full turn. */
export function sweep(from: Vec3, to: Vec3, c: { x: number; y: number }, cw: boolean): number {
  const a0 = Math.atan2(from.y - c.y, from.x - c.x);
  const a1 = Math.atan2(to.y - c.y, to.x - c.x);
  // Same end point = a full turn; otherwise go round in the given direction.
  if (distXY(from, to) < EPS) return cw ? -2 * Math.PI : 2 * Math.PI;
  let da = a1 - a0;
  if (cw) {
    while (da >= 0) da -= 2 * Math.PI;
  } else {
    while (da <= 0) da += 2 * Math.PI;
  }
  return da;
}

/** Points along an arc (helical when z changes), excluding the start, including the end. */
export function arcPoints(from: Vec3, to: Vec3, c: { x: number; y: number }, cw: boolean): Vec3[] {
  const r = distXY(from, c);
  const tolerance = CHORD_TOLERANCE;
  const da = sweep(from, to, c, cw);
  const step = r > tolerance ? 2 * Math.acos(1 - tolerance / r) : Math.PI / 8;
  // Capped so a huge radius cannot stall the run (the chord error then grows past the tolerance).
  const n = Math.min(
    MAX_ARC_POINTS,
    Math.max(2, Math.ceil(Math.abs(da) / Math.min(step, Math.PI / 8))),
  );
  const a0 = Math.atan2(from.y - c.y, from.x - c.x);
  const out: Vec3[] = [];
  for (let k = 1; k <= n; k++) {
    const t = k / n;
    out.push(
      k === n
        ? { ...to }
        : {
            x: c.x + r * Math.cos(a0 + da * t),
            y: c.y + r * Math.sin(a0 + da * t),
            z: from.z + (to.z - from.z) * t,
          },
    );
  }
  return out;
}

/** Where two infinite lines p + t·u and q + s·v meet, with t and s. */
export function intersect(
  p: { x: number; y: number },
  u: { x: number; y: number },
  q: { x: number; y: number },
  v: { x: number; y: number },
): { t: number; s: number } | null {
  const den = u.x * v.y - u.y * v.x;
  if (Math.abs(den) < 1e-12) return null;
  const wx = q.x - p.x;
  const wy = q.y - p.y;
  return { t: (wx * v.y - wy * v.x) / den, s: (wx * u.y - wy * u.x) / den };
}

/** Centre of a G02/G03 arc from I/J or R, or a plain reason it cannot be drawn. */
export function arcCentre(
  from: Vec3,
  to: Vec3,
  cw: boolean,
  given: { i: number; j: number } | { r: number },
): { x: number; y: number } | string {
  const centre =
    'r' in given
      ? centreFromRadius(from, to, given.r, cw)
      : { x: from.x + given.i, y: from.y + given.j };
  if (!centre) return 'Arc end point cannot be reached with this radius.';
  const radius = distXY(from, centre);
  if (radius > MAX_ARC_RADIUS)
    return `Arc radius ${radius.toFixed(0)} mm is over ${MAX_ARC_RADIUS} mm; not a real arc.`;
  const gap = Math.abs(distXY(from, centre) - distXY(to, centre));
  if (gap > 0.01) return `Arc start and end radii differ by ${gap.toFixed(3)} mm.`;
  return centre;
}
