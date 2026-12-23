import type { PmOccurrenceStage, PmStoredRequest } from '@uptimo/shared';
import { PM_REQUESTS_MAX } from '@uptimo/shared';
import { has } from './permissions/capabilities.js';
import type { ActorContext } from './types.js';

/**
 * Production's requests on a planned PM (ADR 0316): who may write one, who may answer it, and until when. Both rules
 * stand on capabilities every plant's access map already has, so a plant that changed a role's list needs no edit.
 */

/** The stages in which the PM is still ahead or under way. */
const ENDED: ReadonlySet<PmOccurrenceStage> = new Set(['done', 'missed', 'cancelled']);
export const pmStillOpen = (stage: PmOccurrenceStage): boolean => !ENDED.has(stage);

/**
 * Who reads the coming PMs and their requests: everyone who reads the PM dates, may raise a complaint, or watches the
 * live board. That is every role of a plant as it comes; a role the plant has emptied reads nothing (ADR 0130).
 */
export function canReadPmRequests(ctx: ActorContext): boolean {
  return has(ctx, 'pm.view') || has(ctx, 'tickets.raise') || has(ctx, 'board.view');
}

/**
 * Production's side: whoever reports problems but does not repair them (the operator), and whoever answers a PM date
 * for production (supervisor, plant head, admin). A login with a cell asks only for machines of that cell.
 */
export function canAskOnPm(ctx: ActorContext, machineCell: string | null): boolean {
  if (!has(ctx, 'tickets.raise')) return false;
  if (has(ctx, 'tickets.work') && !has(ctx, 'pm.answer')) return false;
  if (ctx.role !== 'operator' && ctx.role !== 'supervisor') return true;
  return !ctx.cell || ctx.cell === machineCell;
}

/** Maintenance's side: whoever reads the PM dates and works on jobs (technician, supervisor, head, admin). */
export function canAnswerPmRequest(ctx: ActorContext): boolean {
  return has(ctx, 'pm.view') && has(ctx, 'tickets.work');
}

/** Whether a request can be added now: the PM is not over and has room. */
export const pmTakesRequests = (stage: PmOccurrenceStage, count: number): boolean =>
  pmStillOpen(stage) && count < PM_REQUESTS_MAX;

/**
 * Whether a request's answer can be written now. While the PM is open an answer can be given and changed. Once it is
 * done only a missing answer can still be added: the report is signed with the words it shows, so they do not change.
 */
export function pmTakesAnswer(
  stage: PmOccurrenceStage,
  request: Pick<PmStoredRequest, 'answer'>,
): boolean {
  if (pmStillOpen(stage)) return true;
  return stage === 'done' && request.answer === null;
}
