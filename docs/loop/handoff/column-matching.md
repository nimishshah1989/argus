# Column matching for a company's own file (S83, ADR 0342), PR 1221

## Done

- Rules in `packages/shared/src/setup-columns.ts` (`guessColumns`, `frequencyDays`, the `x-setup-columns` header).
- CSV parser moved to `packages/shared/src/csv-grid.ts` so the browser and server read a CSV the same way.
- Server `readTable(step, grid, chosen?)`: with a choice, only chosen columns are read; Every (days) reads frequency
  words; dates take a two-digit year.
- Web: `setup/read-head.ts` (top of the file in the browser), `setup/column-match.ts` (proposal, remembered layout),
  `setup/Columns.tsx` (the table), `Upload.tsx` new `columns` phase before the preview.

## Not built

- Matching values to the plant's lists ("Compresor" → Compressor).
- Remembered layout per plant on the server (browser only).

## Next

- If Nimish wants layouts shared across computers: a small table keyed by plant, step, heading words.
