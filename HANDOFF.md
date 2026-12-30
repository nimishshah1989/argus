# HANDOFF

_Overwritten every session._

**Updated:** 30 Dec 2026, design sweep thread (PR 1327).

## This PR (1327): Services heading, ranked tables on a phone

- Settings > Services "All service lines": first column (the service type) now headed "Service" (`plant.registers.service`), so "Kind" no longer appears twice. Form, filter and upload template keep "Kind"; uploads still match.
- Phone cards: `asCards` (ui/v2/data-table.tsx) keeps rows when the first column is headed "#" (Annual "Where the downtime comes from").
- Kept on purpose: the sort strip above real card lists (sorting must work on phones) and the kit's 640 px table scroll box.

## Next

- Confirm live on demo, Cosmos and Resource; analytics thread re-walks Annual at 390 px.
- Trap: `git add -A` in a worktree commits node_modules links and breaks CI install; add files by name.
