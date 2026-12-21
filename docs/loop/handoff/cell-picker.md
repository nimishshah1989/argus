# Handoff: a cell's shared phone lists its cell first (ADR 0251, 21 Dec 2026)

- Built: `GET /auth/acting` returns `inCell` per person and orders the cell's people first
  (`identity/repo/acting.ts`, cells match loosely: "Cell 3" = "cell 03" = "3"); the web picker sorts by it (`who/model.ts`).
- Who may be chosen is unchanged: a cell phone still lists everyone of its teams, after its own cell.
- Tests: `apps/server/test/acting-choices.test.ts` (seed plan/cell-picker-seed, Plan-base 2dfffbb), `who/model-cell.test.ts`.
- Setting up on Cosmos (Bhaven, Settings > People & Access): one shared operator login per cell with its cell set, and
  each person's cell set on their page.
- Also in this PR: `tools/people-hr.ts` read only accept/reject from the answers file, so `link` never reached the
  planner (found on the Cosmos dry run). It now reads `link` and a new `name` override (`tools/people-hr-answers.test.ts`).
