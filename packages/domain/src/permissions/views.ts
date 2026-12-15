import type { ActorContext } from '../types.js';
import { has, type Grantee } from './capabilities.js';

export function canDayReport(ctx: ActorContext): boolean {
  // own only is enforced by the query, not this gate
  return (
    has(ctx, 'reports.day_own') || has(ctx, 'reports.day_anyone') || has(ctx, 'reports.day_team')
  );
}

/** The team day report (DOMAIN §3): the plant head's view, and an option for supervisors, heads and admins. */
export function canTeamDayReport(ctx: ActorContext): boolean {
  return has(ctx, 'reports.day_team');
}

/**
 * Whose day a login may ask for: `team_only` is the plant head's view (the team, never one person), `own_only` the
 * technician's, `anyone` the rest. Null when the day report is not theirs at all.
 */
export function dayReportReach(ctx: Grantee): 'anyone' | 'own_only' | 'team_only' | null {
  if (has(ctx, 'reports.day_anyone')) return 'anyone';
  if (has(ctx, 'reports.day_own')) return 'own_only';
  return has(ctx, 'reports.day_team') ? 'team_only' : null;
}

export function canLiveBoard(ctx: ActorContext, floorLive: boolean): boolean {
  return has(ctx, 'board.view') || (floorLive && has(ctx, 'board.view_if_floor_on'));
}

export function canMoney(ctx: ActorContext): boolean {
  return has(ctx, 'money.view');
}

export function canAnalytics(ctx: ActorContext): boolean {
  return has(ctx, 'analytics.view');
}

/** Who sees every login's closed-without-report tickets; everyone else sees their own (DOMAIN §3). */
export function seesAllNeedReport(ctx: Pick<ActorContext, 'role' | 'grants'>): boolean {
  return has(ctx, 'tickets.need_report_all');
}

/**
 * Who sees the AI diagnosis on a breakdown: supervisors, heads, the plant head and admin (DATA-MAP §8 question 22;
 * the plant head added by Nimish's S29 approval, 13 Dec 2026). The technician working it waits for that question.
 */
export function canSeeDiagnosis(ctx: Pick<ActorContext, 'role' | 'grants'>): boolean {
  return has(ctx, 'tickets.diagnosis');
}

// Spares (ADR 0090) -----------------------------------------------------------------------------------------------

const spareRole = (ctx: Pick<ActorContext, 'role'>, ...roles: ActorContext['role'][]): boolean =>
  roles.includes(ctx.role);

/** Who reads the spare list and the picker: everyone who works a job or runs maintenance. */
export const canSeeSpares = (ctx: Pick<ActorContext, 'role'>): boolean =>
  spareRole(ctx, 'technician', 'supervisor', 'head', 'plant_head', 'admin');

/** Who writes a spare line on a job. The plant head starts and closes no ticket (DOMAIN §3), so writes none. */
export const canIssueSpares = (ctx: Pick<ActorContext, 'role'>): boolean =>
  spareRole(ctx, 'technician', 'supervisor', 'head', 'admin');

/**
 * Who runs the stock file, the consumption file, the storekeeper's queue and the critical list (ADR 0090). There is no
 * stores role yet: the stores person signs in as a supervisor.
 */
export const canManageSpares = (ctx: Pick<ActorContext, 'role'>): boolean =>
  spareRole(ctx, 'supervisor', 'head', 'admin');
