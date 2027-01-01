/**
 * A height map of the block: each cell holds the top of the material there.
 * Cutting lowers it under a flat-bottomed tool. Used to find rapids that go
 * into material; not a finished-shape model (drill points and tapers are flat).
 */
import type { Stock, Vec3 } from './types.js';

export class HeightMap {
  readonly nx: number;
  readonly ny: number;
  readonly top: Float64Array;

  constructor(
    readonly stock: Stock,
    readonly cell: number,
  ) {
    this.nx = Math.max(1, Math.ceil((stock.max.x - stock.min.x) / cell));
    this.ny = Math.max(1, Math.ceil((stock.max.y - stock.min.y) / cell));
    this.top = new Float64Array(this.nx * this.ny).fill(stock.max.z);
  }

  private each(p: Vec3, radius: number, fn: (index: number) => boolean | void): boolean {
    const { min } = this.stock;
    const r = Math.max(radius, this.cell / 2);
    const i0 = Math.max(0, Math.floor((p.x - r - min.x) / this.cell));
    const i1 = Math.min(this.nx - 1, Math.floor((p.x + r - min.x) / this.cell));
    const j0 = Math.max(0, Math.floor((p.y - r - min.y) / this.cell));
    const j1 = Math.min(this.ny - 1, Math.floor((p.y + r - min.y) / this.cell));
    for (let j = j0; j <= j1; j++) {
      const cy = min.y + (j + 0.5) * this.cell;
      for (let i = i0; i <= i1; i++) {
        const cx = min.x + (i + 0.5) * this.cell;
        if ((cx - p.x) ** 2 + (cy - p.y) ** 2 <= r * r && fn(j * this.nx + i)) return true;
      }
    }
    return this.own(p, fn);
  }

  /** The cell under p itself, so a thin tool between cell centres is not missed. */
  private own(p: Vec3, fn: (index: number) => boolean | void): boolean {
    const { min, max } = this.stock;
    if (p.x < min.x || p.x > max.x || p.y < min.y || p.y > max.y) return false;
    const i = Math.floor((p.x - this.stock.min.x) / this.cell);
    const j = Math.floor((p.y - this.stock.min.y) / this.cell);
    if (i < 0 || j < 0 || i >= this.nx || j >= this.ny) return false;
    return fn(j * this.nx + i) === true;
  }

  /** Lowers material under a flat tool of this radius with its tip at p. */
  cut(p: Vec3, radius: number): void {
    if (p.z >= this.stock.max.z) return;
    this.each(p, radius, (k) => {
      if (this.top[k]! > p.z) this.top[k] = Math.max(p.z, this.stock.min.z);
    });
  }

  /** True when a tool of this radius with its tip at p would be inside material. */
  hits(p: Vec3, radius: number, margin = 0.05): boolean {
    if (p.z >= this.stock.max.z) return false;
    return this.each(
      p,
      radius,
      (k) => this.top[k]! > p.z + margin && this.top[k]! > this.stock.min.z,
    );
  }
}

/** Points every `step` mm along a straight move, excluding the start. */
export const MAX_SAMPLES = 20000;

export function samples(a: Vec3, b: Vec3, step: number): Vec3[] {
  const len = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
  // Capped so a wild move cannot stall the run; 20,000 points cover 10 m at 0.5 mm.
  const n = Math.min(MAX_SAMPLES, Math.max(1, Math.ceil(len / step)));
  const out: Vec3[] = [];
  for (let k = 1; k <= n; k++) {
    const t = k / n;
    out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t });
  }
  return out;
}
