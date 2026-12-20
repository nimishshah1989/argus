# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-20 · **By:** project thread "Rebuild the Desk per Bhaven's review" · **Branch:** claude/project-thread-fjdzs1

## Bhaven's review — this PR: rows 83 (photos) and 53 (log row)

- ADR 0215. Photos are `file` rows (kind photo, `ticket_id`, bytes in the row; no migration). Server `tickets/photo-routes.ts` (GET/POST `/tickets/:id/photos`, GET `/tickets/:id/photos/:photoId`), SQL in `files/repo.ts` (only file allowed to name `file`). Web `screens/v2/ticket-photos/` (TicketPhotos, PendingPhotos, PhotoButtons); shrink reuses chat `prepare`.
- ADR 0216. Breakdown log row opens its ticket (`useOpenRow` in `breakdown-log/View.tsx`).
- Seed `plan/photos-log-row-seed`: ADRs, scope rows, route count 284, gallery desk-order lists.
- Done before: PR 1030 (row 56), 1029 (52, 57), 1028 (54, 55, 69, 71, 58), 1026, 1025.

## Still open (this thread)

- Row 51: add `<DocHead register="breakdowns">` to the Breakdown log once the review thread's batch 5b merges (they will say).
- For Nimish: old log's Delete, Import from PDF, Support requests tab (ADR 0216); Work flow sort by hours; row 72 Specialization.
- Desk rows 77 and 80 wait for Bhaven (proposal https://claude.ai/artifact/1CQq17BPToyxdqEawQsC2r).
