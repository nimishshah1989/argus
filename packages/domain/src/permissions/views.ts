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

/** What a login's header search looks through. */
export interface SearchScope {
  machines: boolean;
  tickets: boolean;
  people: boolean;
}

/**
 * Who may search for what (DOMAIN §3). Machines and tickets are what everyone on the floor and at the desk already
 * reads (the floor's machine picker, the ticket list), so every signed-in person finds them. People are found only by
 * those who read the figures, because a person's page is an analysis page. The TV board signs in to show, not to look
 * things up, so it searches nothing.
 */
export function searchScope(ctx: Pick<ActorContext, 'role'>): SearchScope {
  if (ctx.role === 'board') return { machines: false, tickets: false, people: false };
  return {
    machines: true,
    tickets: true,
    people: canAnalytics({ role: ctx.role, loginId: '', personId: null, shared: false }),
  };
}
