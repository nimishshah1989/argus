# Plan seed: long alarms keep every step (2 Jan 2027)

Test `apps/server/test/manual-long-alarms.test.ts` (made-up rows only):

- a step that slipped into the next alarm's row goes back even when that row repeats its merged code cell (seen on Cosmos: alarm 1090's "4. ATC ARM NOT AT IN POSITION" was dropped after PR 1367);
- a grounded answer keeps up to 10 steps (alarm 1100 has 9 checks; the old limit was 6).

Build: skip repeated code cells in `slipBack` (codes.ts); raise the step limit to 10 in features.ts (task text + MAX_STEPS) and the stored schema (packages/shared/src/manuals.ts).
