import { z } from 'zod';
import { isoDateTimeSchema } from './ticket-reply.js';

/**
 * A document or photo kept on a machine (Bhaven's review row 84, ADR 0222): its bytes come from their own address.
 * `type` is what the server read from the file's first bytes, as a MIME type.
 */
export const machineFileSchema = z
  .object({
    id: z.string().uuid(),
    name: z.string(),
    type: z.string(),
    size: z.number().int(),
    uploadedBy: z.string().nullable(),
    createdAt: isoDateTimeSchema,
  })
  .strict();
export type MachineFile = z.infer<typeof machineFileSchema>;

export const machineFilesReplySchema = z
  .object({
    files: z.array(machineFileSchema),
    /** What the signed-in login may do here: add a file, remove one. */
    may: z.object({ add: z.boolean(), remove: z.boolean() }).strict(),
  })
  .strict();
export type MachineFilesReply = z.infer<typeof machineFilesReplySchema>;
export const machineFileReplySchema = z.object({ file: machineFileSchema }).strict();

/** The most documents one machine keeps on its page. */
export const MACHINE_FILES_MAX = 100;
