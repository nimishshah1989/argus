/**
 * The rows that together make up half of an additive loss (Bhavin's "top 50% of downtime hours", kept by the kit): the
 * largest first, until their running share reaches `share`; the row that crosses it is in, with any row of the same size. A table where nothing
 * would be left out (everything is in the half) or where there is nothing to add up has no cut.
 */
export function cumulativeCut<R>(
  rows: readonly R[],
  keyOf: (row: R) => string,
  valueOf: (row: R) => number,
  share = 0.5,
): ReadonlySet<string> {
  const ranked = rows
    .map((row) => ({ key: keyOf(row), v: valueOf(row) }))
    .filter((r) => Number.isFinite(r.v) && r.v > 0)
    .sort((a, b) => b.v - a.v);
  const total = ranked.reduce((s, r) => s + r.v, 0);
  const cut = new Set<string>();
  if (total <= 0 || ranked.length < 2) return cut;
  let running = 0;
  let last = 0;
  for (const r of ranked) {
    // Rows of one size are in together or out together: a tie is no reason to shade one and not the other.
    if (running / total >= share && r.v !== last) break;
    cut.add(r.key);
    running += r.v;
    last = r.v;
  }
  // Shading says something only when it picks out a few rows: when half the rows or more are needed to reach half the
  // total, the loss is spread out and the table is not shaded (23 Dec, "4 of 5 rows shaded says nothing").
  return cut.size * 2 <= ranked.length ? cut : new Set();
}

/**
 * Each row's running share of the total, largest first: the first row's own share, then that plus the next, up to 1.
 * Only rows with something to add are in it. Rows of one size read the same running share, so a tie never looks ranked.
 */
export function runningShare<R>(
  rows: readonly R[],
  keyOf: (row: R) => string,
  valueOf: (row: R) => number,
): ReadonlyMap<string, number> {
  const ranked = rows
    .map((row) => ({ key: keyOf(row), v: valueOf(row) }))
    .filter((r) => Number.isFinite(r.v) && r.v > 0)
    .sort((a, b) => b.v - a.v);
  const total = ranked.reduce((s, r) => s + r.v, 0);
  const share = new Map<string, number>();
  let running = 0;
  let at = 0;
  while (at < ranked.length) {
    const size = ranked[at]!.v;
    const tied = ranked.filter((r) => r.v === size);
    running += size * tied.length;
    for (const r of tied) share.set(r.key, running / total);
    at += tied.length;
  }
  return share;
}
