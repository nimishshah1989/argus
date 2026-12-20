import { z } from 'zod';
import { isoDateTimeSchema } from './ticket-reply.js';

/** A photo on a breakdown (Bhaven's review row 83, ADR 0215): the bytes come from their own address. */
export const ticketPhotoSchema = z
  .object({
    id: z.string().uuid(),
    name: z.string(),
    size: z.number().int(),
    uploadedBy: z.string().uuid().nullable(),
    createdAt: isoDateTimeSchema,
  })
  .strict();
export type TicketPhoto = z.infer<typeof ticketPhotoSchema>;

export const ticketPhotosReplySchema = z.object({ photos: z.array(ticketPhotoSchema) }).strict();
export const ticketPhotoReplySchema = z.object({ photo: ticketPhotoSchema }).strict();

/** The most photos one breakdown keeps. */
export const TICKET_PHOTOS_MAX = 20;
