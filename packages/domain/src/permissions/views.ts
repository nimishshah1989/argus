import type { ActorContext } from '../types.js';

export function canDayReport(ctx: ActorContext): boolean {
  if (ctx.role === 'technician') return true; // own only is enforced by the query, not this gate
  if (
    ctx.role === 'supervisor' ||
    ctx.role === 'head' ||
    ctx.role === 'plant_head' ||
    ctx.role === 'admin'
  )
    return true;
  return false;
}

/** The team day report (DOMAIN §3): the plant head's view, and an option for supervisors, heads and admins. */
export function canTeamDayReport(ctx: ActorContext): boolean {
  return (
    ctx.role === 'supervisor' ||
    ctx.role === 'head' ||
    ctx.role === 'plant_head' ||
    ctx.role === 'admin'
  );
}

export function canLiveBoard(ctx: ActorContext, floorLive: boolean): boolean {
  return ctx.role === 'operator' ? floorLive : true;
}

export function canMoney(ctx: ActorContext): boolean {
  return ctx.role === 'head' || ctx.role === 'plant_head' || ctx.role === 'admin';
}

export function canAnalytics(ctx: ActorContext): boolean {
  return (
    ctx.role === 'supervisor' ||
    ctx.role === 'head' ||
    ctx.role === 'plant_head' ||
    ctx.role === 'admin'
  );
}

/** Who sees every login's closed-without-report tickets; everyone else sees their own (DOMAIN §3). */
export function seesAllNeedReport(ctx: Pick<ActorContext, 'role'>): boolean {
  return ctx.role === 'supervisor' || ctx.role === 'head' || ctx.role === 'admin';
}

/**
 * Who sees the AI diagnosis on a breakdown: supervisors, heads, the plant head and admin (DATA-MAP §8 question 22;
 * the plant head added by Nimish's S29 approval, 13 Dec 2026). The technician working it waits for that question.
 */
export function canSeeDiagnosis(ctx: Pick<ActorContext, 'role'>): boolean {
  return (
    ctx.role === 'supervisor' ||
    ctx.role === 'head' ||
    ctx.role === 'plant_head' ||
    ctx.role === 'admin'
  );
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
