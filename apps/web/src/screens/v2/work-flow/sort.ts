import type { FlowMonth } from '@uptimo/domain/workflow';

/** How the people rows are ordered: by name (as the server sends them), or by hours logged. */
export type PeopleSort = 'name' | 'hours';

/**
 * The old page's "Sort: Name / Hours logged" (Bhaven's review row 69, ADR 0218, Nimish's yes on 21 Dec over
 * ADR 0110 §4): Name keeps the server's name order; Hours logged puts the most hours first, a tie in name order.
 * It orders the people grid and the Workload table, as the old page did. The reply is never mutated.
 */
export function sortPeople(flow: FlowMonth, sort: PeopleSort): FlowMonth {
  if (sort === 'name') return flow;
  const people = [...flow.people].sort(
    (a, b) => b.workedMin - a.workedMin || a.name.localeCompare(b.name),
  );
  return { ...flow, people };
}
