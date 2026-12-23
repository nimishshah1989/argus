import type { PmDoneBy } from '@uptimo/shared';
import { has } from './permissions/capabilities.js';
import type { ActorContext } from './types.js';

/**
 * Who ticks a check at the machine (ADR 0278). The operator's check is for everyone who may report a problem on that
 * machine; maintenance's own check is for whoever works on jobs. An operator or a supervisor with a cell ticks in it.
 */
export function canTickPmCheck(
  ctx: ActorContext,
  doneBy: PmDoneBy,
  machineCell: string | null,
): boolean {
  if (!has(ctx, 'tickets.raise')) return false;
  if (doneBy === 'maintenance' && !has(ctx, 'tickets.work')) return false;
  if (ctx.role !== 'operator' && ctx.role !== 'supervisor') return true;
  return !ctx.cell || ctx.cell === machineCell;
}
