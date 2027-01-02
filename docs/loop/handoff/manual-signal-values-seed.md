# Plan seed: signal values in manual answers (2 Jan 2027)

Test `apps/server/test/manual-signal-values.test.ts` (made-up passage): a step naming a signal with a value (X21.0=X21.4=1,
X22.6≠1) is kept only when the cited passage gives the same expression; spacing and leading zeros do not matter; a
flipped sign or value drops the step. Build: `groundManualAnswer` in features.ts (PR 1374).
