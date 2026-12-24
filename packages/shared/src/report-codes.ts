import { z } from 'zod';

/**
 * Part and fault codes a person picked or confirmed at close-out (ADR 0330): where on the machine, which part, what
 * went wrong, why, and what was done. Left out of a report, the server stores only the codes it is sure of from the
 * words, marked as read by the app. Sent, they are stored as the person's. The lists live in `@uptimo/domain`.
 */
export const reportCodesSchema = z
  .object({
    system: z.string().min(1).max(20).optional(),
    part: z.string().min(1).max(20).optional(),
    fault: z.string().min(1).max(20).optional(),
    cause: z.string().min(1).max(20).optional(),
    action: z.string().min(1).max(20).optional(),
    /**
     * The fields the person actually looked at (ADR 0332): every field after "Looks right", only the ones
     * they changed otherwise. Left out, all of them count (reports sent before 24 Dec). The others are stored with
     * the report but never count as a person's check when the reader learns or its accuracy is measured.
     */
    checked: z
      .array(z.enum(['system', 'part', 'fault', 'cause']))
      .max(4)
      .optional(),
  })
  .strict();
export type ReportCodesBody = z.infer<typeof reportCodesSchema>;
