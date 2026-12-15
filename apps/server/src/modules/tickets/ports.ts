import type { PoolClient } from 'pg';
import type { PmCalendarReply } from '@uptimo/shared';

/**
 * The PM calendar for a stretch of days (ADR 0148): the pm module owns it, because the planned PM dates are its own,
 * and the tickets module may not call that module. The move of an open PM job asks it whether the target day is full.
 * It is wired in where the modules are registered.
 */
export type PmCalendarPort = (
  client: PoolClient,
  tenantId: string,
  range: { from: string; to: string },
  now: Date,
) => Promise<PmCalendarReply>;

const unwired: PmCalendarPort = () =>
  Promise.reject(new Error('The PM calendar is not wired: setPmCalendar was never called'));

let calendar: PmCalendarPort = unwired;

/** Called once, where the modules are registered. Passing nothing takes it away again (a test does). */
export function setPmCalendar(port?: PmCalendarPort): void {
  calendar = port ?? unwired;
}

export const pmCalendarOf: PmCalendarPort = (client, tenantId, range, now) =>
  calendar(client, tenantId, range, now);
