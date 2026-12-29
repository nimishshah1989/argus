# Desk list titles (29 Dec 2026)

## Done

- `apps/web/src/screens/v2/desk/elevate-desk.css` only: the three Open-tab list cards get a full-width title band
  (tint + 4 px top rule + title in the meaning ink): Breakdowns loss, Tasks risk, Work planned. The paused Waiting
  card under Breakdowns gets the same red rule. Bands keep one height side by side (88 px from 1024 px).
- Row tidy in the narrow columns: clock text and its Longest tag on one line with the bar under; a task's reason
  and date go full width under its lines instead of squeezing the problem into half the column.
- No .tsx change, so no scope doc or seed. Selectors rely on View.tsx drawing the lists in the order
  Breakdowns, Tasks, Work (comment in the CSS says so).

## Checked

- Throwaway gallery harness (not committed) at 1360 px light/dark and iPhone 13. `pnpm ui:check` clean, prettier
  clean, desk vitest folder passes. tools/answer-key, no-utility-guess, pii, pseudonymise fail locally only
  because private data is not pulled (ADR 0241), unrelated.

## Blocked

- Nothing.

## Not verified

- Live Cosmos look until the deploy runs.
