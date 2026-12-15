# Handoff: stored glossary readings (thread "Store cleaned glossary terms on tickets", 14 Dec 2026)

Split from "Add voice entry in Gujarati" (T5). Server and domain only; no screen.

## Done

- Migration `0041_normalised_text.sql` (T5's block) and ADR 0106: `problem_norm`/`problem_terms` on `ticket`; the same
  plus `action_…` and `cause_…` on `breakdown_report`. A trigger empties a reading when its words change.
- Raise and close store the reading in the same transaction (`tickets/repo/reading.ts`, `report-row.ts`), read with
  `plantGlossary` (built-in table plus the plant's active `glossary_term` rows).
- `rereadFloorText` (`tickets/reread.ts`): dry run with counts per field and per term, apply, no-op on a second run.
  Reached by `pnpm glossary:backfill --tenant <slug> [--apply]` and the nightly job `glossary.reread`.
- Proof: `apps/server/test/floor-text-reading.test.ts` (14 tests) and the 0041 line in
  `packages/db/test/migration-runner.test.ts`.

## Blocked

Nothing.

## Next

- Run the backfill on staging after the real-data load (`infra/STAGING.md`, part 4, last section). Read the dry run
  first.
- Nothing reads the columns yet. Candidates: the Problem Analysis words table, ticket search, the AI diagnosis
  "similar past breakdowns" lookup. Each is its own decision (Problem Analysis reproduces Bhavin's answer key today).
- Unverified: the re-read on real data and its run time on a full year (it reads 500 rows a page in one transaction
  per plant).
- Migrations 0042 to 0044 and ADRs 0107 to 0109 of T5's block are unused.
