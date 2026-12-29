import { z } from 'zod';
import { actionCenterBoardSchema } from './action-center.js';
import { focusNotesReplySchema } from './team-focus-notes.js';

/**
 * `GET /api/v1/desk/actions` (ADR 0350): what the Desk's Actions board draws, for a login with the Actions right
 * whether or not it has Analytics. The Action Center board without its good news, the month's Team Focus actions
 * (the figure's own value, money left out, as the Team Focus page reads it) and that month's saved notes. Nothing
 * else from the figures.
 */
export const deskActionsReplySchema = z
  .object({
    asOf: z.string(),
    board: actionCenterBoardSchema,
    /** The Team Focus figure's value; null while the plant has too little history for it. */
    focus: z.unknown().nullable(),
    notes: focusNotesReplySchema.nullable(),
  })
  .strict();
export type DeskActionsReply = z.infer<typeof deskActionsReplySchema>;
