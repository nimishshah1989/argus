import type { PoolClient } from 'pg';
import { rosterAvailability } from './ports.js';
import { busyOnSameDay } from './repo/assignments.js';
import type { OccurrenceRow } from './repo/occurrences.js';

/** The states whose people still have the day ahead of them. A date that has ended has nobody to warn about. */
const LIVE = new Set(['proposed', 'notified', 'confirmed', 'locked']);

/**
 * The people on each live date who are not free on its day: on another confirmed or locked PM that day, or away on
 * the roster. A move keeps the people on a date (ADR 0096), so the page warns about them instead of dropping them;
 * a person is never taken off here. Keys are `<occurrence id>:<person id>`.
 */
export async function notFreeOnDay(
  client: PoolClient,
  tenantId: string,
  rows: readonly OccurrenceRow[],
  assignments: readonly { occurrenceId: string; personId: string }[],
): Promise<Set<string>> {
  const live = new Map(rows.filter((r) => LIVE.has(r.state)).map((r) => [r.id, r.plannedOn]));
  const on = assignments.filter((a) => live.has(a.occurrenceId));
  const out = new Set<string>();
  if (on.length === 0) return out;
  const busy = await busyOnSameDay(client, tenantId, unique(on.map((a) => a.occurrenceId)));
  for (const pair of busy) out.add(`${pair.occurrenceId}:${pair.personId}`);
  for (const day of unique([...live.values()])) {
    const here = on.filter((a) => live.get(a.occurrenceId) === day);
    if (here.length === 0) continue;
    const roster = await rosterAvailability(client, tenantId, {
      from: day,
      to: day,
      personIds: unique(here.map((a) => a.personId)),
    });
    const away = new Set(roster.filter((r) => !r.available).map((r) => r.personId));
    for (const a of here) if (away.has(a.personId)) out.add(`${a.occurrenceId}:${a.personId}`);
  }
  return out;
}

const unique = (list: readonly string[]): string[] => [...new Set(list)];
