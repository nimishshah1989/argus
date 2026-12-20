# 0222 — Documents on a machine

Date: 20 Dec 2026 · Thread "Fix everything in Bhaven's review notes". Bhaven's review notes (19 Dec), row 84.
Nimish asked for the whole review to be built (20 Dec) and said yes to plan/ seed branches and merging each green batch.

## Context

Row 84: users upload PDF, Word, Excel, images and other files for a machine (manuals and any machine document), list
them with name, type, date and uploader, open them on the Desk and on a phone, and only authorised users delete.
Manuals for the AI already have their own table (`document`, ADR 0165), which reads a PDF into searchable passages;
these files are not for the AI and must not appear in the manuals list.

## Decision

- **Storage.** A machine's documents are `file` rows of kind `document` (photos stay `photo`) with the new
  `machine_id`, bytes in the row as for chat files and breakdown photos (10 MB a document, 5 MB a photo; migration
  0060/0080 limits). The server reads each file's first bytes (`sniff`): photos, PDF, Word, Excel and PowerPoint, old
  formats without macros. Anything else is refused with a message.
- **Removal keeps the file.** The app cannot DELETE (0009). "Remove" sets the new `removed_at`; the list leaves the
  row out and the audit records who removed it. The bytes stay for a restore.
- **Who.** Read and open: whoever may ask a machine's manual (`manuals.ask`: floor and desk, not the board login).
  Upload: whoever works tickets or manages manuals. Remove: whoever manages manuals (maintenance head, admin).
- **Routes.** `GET /machines/:id/files`, `POST /machines/:id/files` (raw bytes, name in `X-File-Name`),
  `GET /machines/:id/files/:fileId` (inline, sandboxed), `POST /machines/:id/files/:fileId/remove`. They live in the
  plant module (it owns machines) and call the files module's repo.

## Consequences

- Migration 0105 adds two nullable columns and an index to `file`; no row changes. Review2 takes migrations 0105–0109.
- A PDF over 10 MB is refused here; a long manual still goes in as a manual (50 MB) on the manuals screen.
- Files stay in the database until they move to S3 with the rest.
