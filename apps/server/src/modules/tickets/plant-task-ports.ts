import type { PoolClient } from 'pg';

/**
 * Who is on approved full-day leave on a plant day (ADR 0450 point 5). The leave module owns leave, and the tickets
 * module may not call it, so it is wired in where the modules are registered. Until it is, nobody is away.
 */
export type TaskLeavePort = (
  client: PoolClient,
  tenantId: string,
  personIds: readonly string[],
  day: string,
) => Promise<ReadonlySet<string>>;

const nobodyAway: TaskLeavePort = () => Promise.resolve(new Set<string>());
let leave: TaskLeavePort = nobodyAway;

/** Called once, where the modules are registered. Passing nothing takes it away again (a test does). */
export function setTaskLeave(port?: TaskLeavePort): void {
  leave = port ?? nobodyAway;
}

export function awayOn(
  client: PoolClient,
  tenantId: string,
  personIds: readonly string[],
  day: string,
): Promise<ReadonlySet<string>> {
  const ids = [...new Set(personIds)];
  return ids.length === 0 ? Promise.resolve(new Set<string>()) : leave(client, tenantId, ids, day);
}
