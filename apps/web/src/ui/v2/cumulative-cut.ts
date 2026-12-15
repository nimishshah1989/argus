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
  return cut.size < ranked.length ? cut : new Set();
}
