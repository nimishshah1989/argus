# 0215 — Photos on a breakdown: kept in the file row, added by whoever works tickets

Date: 20 Dec 2026 · Thread "Rebuild the Desk per Bhaven's review" (batch 7). Bhaven's review notes (19 Dec), row 83.

## Decision

1. **Where.** A breakdown carries photos: "Take photo" (the phone's camera) and "Choose from gallery" (several at a
   time) on "+ Add breakdown" (they go up once the breakdown is saved), on Edit (row 56) and on the ticket page, which
   is the Desk's ticket. The ticket shows them as thumbnails after the breakdown report; a tap opens one full size.
2. **Storage.** The `file` table already has `kind = 'photo'`, `ticket_id`, `name` and room for the bytes in the row
   (up to 10 MB, migration 0080), as chat photos do (ADR 0125). No migration, no new table. The weekly dump keeps them.
3. **What goes up.** The phone shrinks a photo first (longest side 1,600 px, JPEG), as chat does. The server decides
   what it is from its first bytes: JPEG, PNG or WebP up to 5 MB; anything else is refused. A breakdown keeps at most
   20 photos. The same picture sent twice to one breakdown is kept once (a resend after a dropped line answers the
   first). Each photo added is an audit line, `ticket.photo_add`.
4. **Who.** Anyone signed in to the plant who can open the ticket sees its photos. Whoever works tickets
   (`tickets.work`: technician, supervisor, head, admin) adds them. Nobody deletes one here (history cannot be lost,
   migration 0009).
5. **Routes.** `GET /api/v1/tickets/:id/photos` (the list), `POST /api/v1/tickets/:id/photos` (raw bytes,
   `x-file-name`), `GET /api/v1/tickets/:id/photos/:photoId` (the bytes, sandboxed, never sniffed).

## Not built here

Taking a photo off a breakdown, photos on the Floor's report form (operators), photos in the breakdown PDF.
