/**
 * Repeat-fault clusters: three or more days whose first and last are within thirty days, counted once and then
 * skipped (a greedy run). Money and Team-focus health both score a machine's repeats this way. Sorts `days`.
 */
export function repeatClusters(days: number[]): number {
  days.sort((left, right) => left - right);
  let clusters = 0;
  let index = 0;
  while (index < days.length) {
    let end = index;
    while (end + 1 < days.length && (days[end + 1] ?? 0) - (days[index] ?? 0) <= 30) end += 1;
    if (end - index + 1 >= 3) {
      clusters += 1;
      index = end + 1;
    } else index += 1;
  }
  return clusters;
}
