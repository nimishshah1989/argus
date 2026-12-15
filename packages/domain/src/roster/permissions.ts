import { has } from '../permissions/capabilities.js';
import type { ActorContext } from '../types.js';

type Who = Pick<ActorContext, 'role' | 'shared' | 'grants'>;

/**
 * The manpower planner (ADR 0100), after the three levels of Bhavin's tool (view, edit, admin) and his named
 * approvers. Who holds each capability is the plant's access map (ADR 0130); the built-in default is supervisors
 * plan, heads and the plant head approve and lock, the admin keeps the settings.
 */
export const canViewPlanner = (ctx: Who): boolean => has(ctx, 'planner.view');

/** A change to the board is audited with a login, so a shared phone cannot make one. */
export const canEditPlanner = (ctx: Who): boolean => !ctx.shared && has(ctx, 'planner.edit');

/** Approving a plan and locking it for a period puts a name on it. */
export const canApprovePlanner = (ctx: Who): boolean => !ctx.shared && has(ctx, 'planner.approve');

/** Shifts, rules and roles. */
export const canSetUpPlanner = (ctx: Who): boolean => !ctx.shared && has(ctx, 'planner.setup');
