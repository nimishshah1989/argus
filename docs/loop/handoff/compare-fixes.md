# Handoff: Compare fixes after the one-row picker

## Done

- Seed (plan/compare-one-row-seed): the gallery and e2e Compare checks pick through the chips and "Add a machine"; live.test expects every cause, heavier machine first per row.
- While fewer than two machines are picked, the verdict and figures are hidden (picker `onPending`).
- "What is different" lists every cause either machine has (worse machine's hours first), named "ATC (Automatic Tool Changer)" from the plant's failure_code / maint_code lists; each row puts the machine with more hours on that cause first, in red.

## Unverified

- Real phones; Cosmos lists' names (demo has failure-code names).

## Next

- PR 1186 (main-green PR) takes the two e2e test commits after Nimish's yes.
