import type { ActorContext } from '../types.js';

type Who = Pick<ActorContext, 'role'>;
const is = (ctx: Who, ...roles: string[]): boolean => roles.includes(ctx.role);

/** Who reads the spare list and the picker: everyone who works a job or runs maintenance. */
export const canSeeSpares = (ctx: Who): boolean =>
  is(ctx, 'technician', 'supervisor', 'head', 'plant_head', 'admin');

/** Who writes a spare line on a job. The plant head starts and closes no ticket (DOMAIN §3), so writes none. */
export const canIssueSpares = (ctx: Who): boolean =>
  is(ctx, 'technician', 'supervisor', 'head', 'admin');

/**
 * Who runs the stock file, the consumption file, the storekeeper's queue and the critical list (ADR 0090). There is no
 * stores role yet: the stores person signs in as a supervisor.
 */
export const canManageSpares = (ctx: Who): boolean => is(ctx, 'supervisor', 'head', 'admin');
