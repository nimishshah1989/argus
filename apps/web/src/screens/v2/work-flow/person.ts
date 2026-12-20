import type { WorkFlowReply } from './model.js';

/** A person id as the work-flow reply carries it: an opaque id, never a name. */
const PERSON = /^[A-Za-z0-9_-]{1,64}$/;

/** The `?person=` of the Work flow address, or null when there is none or it is not an id. */
export const personParam = (value: string | null): string | null =>
  value !== null && PERSON.test(value) ? value : null;

/** Where a person's own work flow opens (Bhaven's review row 70): the Work flow page narrowed to them. */
export const personFlowHref = (personId: string, month?: string): string => {
  const q = new URLSearchParams();
  if (month) q.set('month', month);
  q.set('person', personId);
  return `/analytics/work-flow?${q.toString()}`;
};

/** The month narrowed to one person: their row of the people grid, their line of the day, their row of who fixes what. */
export function focusOn(flow: WorkFlowReply, personId: string): WorkFlowReply {
  const mine = <T extends { personId?: unknown }>(rows: readonly T[]): T[] =>
    rows.filter((row) => row.personId === personId);
  return {
    ...flow,
    people: mine(flow.people),
    fixes: { ...flow.fixes, rows: mine(flow.fixes.rows) },
    day: flow.day ? { ...flow.day, people: mine(flow.day.people) } : null,
  };
}

/** The person's name as the month knows it, or null when they logged nothing this month. */
export function personName(flow: WorkFlowReply, personId: string): string | null {
  const row = [...flow.people, ...flow.fixes.rows, ...(flow.day?.people ?? [])].find(
    (r) => r.personId === personId,
  );
  return typeof row?.name === 'string' ? row.name : null;
}
