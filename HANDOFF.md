# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-20 · **By:** project thread "Rebuild the Desk per Bhaven's review" · **Branch:** claude/project-thread-fjdzs1

## Bhaven's review — this PR: row 56 (Edit a breakdown report)

- ADR 0214. `PUT /api/v1/tickets/:id/report` (`tickets/report-edit-routes.ts`, `repo/report-edit.ts`, `shared/report-edit.ts`), admin only; audit action `ticket.report_edit`.
- Migration 0100: `breakdown_report_person.removed_at`; a name taken off is marked, every people read filters `removed_at IS NULL`.
- Web `screens/v2/breakdown-edit/` (`/desk/<id>/edit`), reuses `breakdown-add/Form.tsx` (`editing` prop). Edit button on the ticket page.
- Seed `plan/report-edit-seed`: ADR 0214, migration 0100 + down, migration-runner artifacts, route count 281, scope rows.
- Done before: PR 1029 (rows 52, 57), PR 1028 (rows 54, 55, 69, 71, 58), PR 1026, PR 1025.

## Still open (this thread)

- Rows 51 (document header, reuse the register's from row 24), 53 (table as old), 83 photos.
- Desk rows 77 and 80 wait for Bhaven (proposal https://claude.ai/artifact/1CQq17BPToyxdqEawQsC2r).
