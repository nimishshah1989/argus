import { z } from 'zod';

/**
 * The signatures on a filed PM report (ADR 0276 rule 5, form CE-MTN-F-10): the maintenance supervisor signs the work,
 * production takes the machine back (the handover), and the maintenance head or works manager reviews it with
 * remarks. Each is one person, from their own login, signed once; the name is kept as it was when they signed.
 */
export const PM_SIGN_SLOTS = ['maintenance', 'production', 'review'] as const;
export const pmSignSlotSchema = z.enum(PM_SIGN_SLOTS);
export type PmSignSlot = z.infer<typeof pmSignSlotSchema>;

export const pmSignatureSchema = z
  .object({
    personId: z.guid(),
    name: z.string().min(1).max(200),
    at: z.string().datetime({ offset: true }),
    remarks: z.string().min(1).max(1000).optional(),
  })
  .strict();
export type PmSignature = z.infer<typeof pmSignatureSchema>;

export const pmSignoffsSchema = z
  .object({
    maintenance: pmSignatureSchema.optional(),
    production: pmSignatureSchema.optional(),
    review: pmSignatureSchema.optional(),
  })
  .strict();
export type PmSignoffs = z.infer<typeof pmSignoffsSchema>;

/** `POST /api/v1/tickets/:id/pm-signoff`: sign one place on the form, with optional remarks. */
export const pmSignoffWriteSchema = z
  .object({
    as: pmSignSlotSchema,
    remarks: z.string().max(1000).optional(),
  })
  .strict();
export type PmSignoffWrite = z.infer<typeof pmSignoffWriteSchema>;

export const pmSignoffReplySchema = z.object({ signoffs: pmSignoffsSchema }).strict();
export type PmSignoffReply = z.infer<typeof pmSignoffReplySchema>;

/** Where a filed PM report stands: handed over once production has taken it (ADR 0276 rule 6). */
export type PmStage = 'submitted' | 'reviewed' | 'handed_over';

export function pmStage(signoffs: PmSignoffs | undefined): PmStage {
  if (signoffs?.production) return 'handed_over';
  return signoffs?.review ? 'reviewed' : 'submitted';
}

/** What the PDF's status line names as missing, in the form's order; empty once all three have signed. */
export function pmMissingSignatures(signoffs: PmSignoffs | undefined): PmSignSlot[] {
  return PM_SIGN_SLOTS.filter((slot) => !signoffs?.[slot]);
}
