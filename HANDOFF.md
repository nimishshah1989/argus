# HANDOFF

## Where this session stopped (23 Dec 2026, thread "Set one design rhythm for every page", round 3)

- Branch claude/project-thread-6tlkrk on seed plan/one-font-row-buttons-seed (ADR 0313): row "Open" is a kit
  button (`RowOpenButton`, ui/v2/row-open-button.tsx) pinned to the table's right edge; tables fill their card (only
  <=3-column tables hug, rhythm.css section 1); one font (tokens `--font-v2-num`/`--font-v2-mono` -> Inter); PM date
  page "Open the job" is a small secondary button; emergency page font; rows-behind "Cell Cell A" fixed (bareCell).
- Coordinator's 4 fixes in: >=10-column tables pad 10 px and show the arrow-only button (Machines, Breakdown log fit
  at 1440); PM dates chip hugs; Machines register stack gap 12; PagedTable bands from the drawn rows (log bands
  follow the shown dates).
- Seed holds the protected lines (tokens.css, entity-chip.css, language.test.ts, LANGUAGE.md, ADR 0313,
  rows-behind-adapter.ts); Nimish said yes on the card 23 Dec 06:23Z; seed pushed.
- Pictures: /mnt/project-files/design-rhythm/round3/.

## Next

- After the yes: push the seed, PR with `Plan-base:` the seed sha, CI green, merge in turn with the PM thread, live
  check on Cosmos and the demo.
- Later cleanup: Geist woff2 files in ui/v2/fonts are unused.
