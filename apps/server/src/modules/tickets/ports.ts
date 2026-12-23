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

/** The people put on the planned date a PM job was raised from, which the pm module keeps; none for a job without one. */
export type PmPlannedPeoplePort = (
  client: PoolClient,
  tenantId: string,
  ticketId: string,
) => Promise<string[]>;

const nobody: PmPlannedPeoplePort = () => Promise.resolve([]);
let plannedPeople: PmPlannedPeoplePort = nobody;

/** Called once, where the modules are registered. Passing nothing takes it away again (a test does). */
export function setPmPlannedPeople(port?: PmPlannedPeoplePort): void {
  plannedPeople = port ?? nobody;
}

/** The people put on a PM job's planned date, worked on it or not; absent on any other ticket and when nobody was. */
export async function plannedOnPm(
  client: PoolClient,
  tenantId: string,
  row: Record<string, unknown>,
): Promise<{ pmPlannedPeople?: string[] }> {
  if (row.raised_channel !== 'pm') return {};
  const people = await plannedPeople(client, tenantId, row.id as string);
  return people.length > 0 ? { pmPlannedPeople: people } : {};
}

/** Called once, where the modules are registered. Passing nothing takes it away again (a test does). */
export function setPmCalendar(port?: PmCalendarPort): void {
  calendar = port ?? unwired;
}

/**
 * The plan a PM job was raised under: its planned date knows it, and the dates are the pm module's (ADR 0278). Null for a
 * job no date holds; such a job is always the full PM.
 */
export type PmJobPlanPort = (
  client: PoolClient,
  tenantId: string,
  ticketId: string,
) => Promise<string | null>;

const noDate: PmJobPlanPort = () => Promise.resolve(null);
let jobPlan: PmJobPlanPort = noDate;

/** Called once, where the modules are registered. Passing nothing takes it away again (a test does). */
export function setPmJobPlan(port?: PmJobPlanPort): void {
  jobPlan = port ?? noDate;
}

export const pmJobPlanOf: PmJobPlanPort = (client, tenantId, ticketId) =>
  jobPlan(client, tenantId, ticketId);

export const pmCalendarOf: PmCalendarPort = (client, tenantId, range, now) =>
  calendar(client, tenantId, range, now);
