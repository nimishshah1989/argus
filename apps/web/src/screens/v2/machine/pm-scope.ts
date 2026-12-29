import type { PmPlanReply } from '@uptimo/shared';

/**
 * S86 (ADR 0348): changing how often a machine has its full PM asks "all machines of this type, or only this one?".
 * `spreadOf` says, before saving, which machines of the type follow the type's setting and which keep their own.
 */
export type Spread = {
  /** Machines of the type, this one included. */
  total: number;
  /** Other machines that will run the new interval: on the type's plan, or on a copy of it (PM setup, ADR 0278). */
  follow: string[];
  /** Other machines with a setting of their own, which "all" leaves alone. */
  keep: { code: string; days: number }[];
  /** Plans to set to the new interval for "all": the other machines' copies of the type's interval. */
  copies: string[];
};

type Place = 'follow' | 'copy' | 'keep';

/** Where one other machine lands: follows as it is, follows by changing its copy, or keeps its own setting. */
function placeOf(mine: number | null, days: number, typeDays: number | null): Place {
  if (mine === null || mine === days) return 'follow';
  return mine === typeDays ? 'copy' : 'keep';
}

/**
 * A machine follows its type when it has no plan of its own, or its own plan runs the type's interval: PM setup gives a
 * machine its own row, copied from the type's plan, when it first gets a date (ADR 0278). Any other interval is the
 * machine's own setting and stays. A type without a plan takes its most common interval (`commonDays`).
 */
export function spreadOf(
  machines: readonly { id: string; code: string }[],
  typePlans: readonly PmPlanReply[],
  machineId: string,
  days: number,
): Spread {
  const own = new Map(typePlans.filter(isOwnPlan).map((plan) => [plan.machineId, plan]));
  const typeDays = typePlans.find(isTypePlan)?.intervalDays ?? commonDays([...own.values()]);
  const spread: Spread = { total: 1, follow: [], keep: [], copies: [] };
  for (const m of machines.filter((one) => one.id !== machineId)) {
    spread.total += 1;
    add(
      spread,
      m.code,
      own.get(m.id),
      placeOf(own.get(m.id)?.intervalDays ?? null, days, typeDays),
    );
  }
  return spread;
}

/**
 * A type with no plan of its own (plans loaded from the plant's file are one per machine): the interval most of its
 * machines run is the type's setting in practice, and those machines follow; no single most common one, none.
 */
export function commonDays(plans: readonly PmPlanReply[]): number | null {
  const counts = new Map<number, number>();
  for (const plan of plans)
    if (plan.intervalDays !== null)
      counts.set(plan.intervalDays, (counts.get(plan.intervalDays) ?? 0) + 1);
  const ranked = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  if (ranked.length === 0 || (ranked.length > 1 && ranked[0]![1] === ranked[1]![1])) return null;
  return ranked[0]![0];
}

const isTypePlan = (plan: PmPlanReply) => plan.active && plan.machineId === null;
const isOwnPlan = (plan: PmPlanReply) => plan.active && plan.machineId !== null;

function add(spread: Spread, code: string, plan: PmPlanReply | undefined, place: Place): void {
  if (place === 'keep') {
    spread.keep.push({ code, days: plan?.intervalDays ?? 0 });
    return;
  }
  spread.follow.push(code);
  if (place === 'copy' && plan) spread.copies.push(plan.id);
}

/** The machines of one type, by the same rule the plans use (category, any case). */
export function machinesOfType<M extends { category: string | null }>(
  machines: readonly M[],
  category: string,
): M[] {
  const key = category.toLowerCase();
  return machines.filter((m) => (m.category ?? '').toLowerCase() === key);
}

/** "VC-04 (60 days), VC-09 (30 days)", at most `limit` named and the rest counted. */
export function keepText(
  keep: Spread['keep'],
  words: { one: (code: string, days: number) => string; more: (count: number) => string },
  limit = 6,
): string {
  const named = keep.slice(0, limit).map((k) => words.one(k.code, k.days));
  return keep.length > limit
    ? [...named, words.more(keep.length - limit)].join(', ')
    : named.join(', ');
}
