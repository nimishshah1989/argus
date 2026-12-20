import type { TicketPhoto } from '@uptimo/shared';
import { blobOf, http } from '../../../data/index.js';
import { prepare } from '../chat/Files.js';

/** Photos on a breakdown (Bhaven's review row 83, ADR 0215). */
const base = (ticketId: string) => `/api/v1/tickets/${encodeURIComponent(ticketId)}/photos`;

export const photosKey = (ticketId: string) => ['ticket-photos', ticketId] as const;

export const listPhotos = (ticketId: string): Promise<{ photos: TicketPhoto[] }> =>
  http(base(ticketId));

/** A photo goes up shrunk on the phone (as in chat), as raw bytes; the server checks what it is. */
export async function uploadPhoto(ticketId: string, file: File): Promise<{ photo: TicketPhoto }> {
  const ready = await prepare(file);
  return http(base(ticketId), {
    method: 'POST',
    headers: {
      'content-type': 'application/octet-stream',
      'x-file-name': encodeURIComponent(ready.name),
    },
    body: ready.blob,
  });
}

/** A photo's bytes as a page-local address for an <img>; the caller lets it go when done. */
export async function photoUrl(ticketId: string, photoId: string): Promise<string> {
  return URL.createObjectURL(await blobOf(`${base(ticketId)}/${encodeURIComponent(photoId)}`));
}
