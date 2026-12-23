# HANDOFF

## Where this session stopped (23 Dec 2026, thread "Rebuild the Desk per Bhaven's review")

- PR 1182 (branch claude/desk-pm-board-17980114177193, seed plan/desk-board-seed 821a92d1, ADR 0299). Nimish
  approved on his card 23 Dec 07:25Z ("Ship it as shown"); pictures in /mnt/project-files/desk-board-23dec/.
- Desk PM tab is a flow board (pm-tab/board-model.ts pure, Board.tsx, board.css): strip of PMs due in 7 days not
  agreed by production; window tiles (Overdue + 15 days default, Overdue, Today, Tomorrow, Next 7, Next 15) filter
  the three planning columns; six stage columns, 8 cards each with Show more; one column at a time below 1100 px.
- Team: job cards in Working now / Waiting / Not started (team-board.tsx), each job once, time once; Closed and
  Cancelled as a card grid; PM jobs kept and marked PM (Nimish 07:17Z). Open tab: "Open tickets past their clock"
  for admin and head (moved from Park for later).
- Seed changes: ADR 0299, desk scope coverage, team-view.test.ts and gallery desk-order TEAM order, team-pm.test.ts
  toMatchObject (rows carry `pm`).

## Next

- CI green, merge, live check on Cosmos and the demo; tell the review thread that past-their-clock is live.
- The PM thread will add optional `typeName`, `standardMinutes`, `direct` to PM dates; the board card has room for
  `typeName` and should read `direct` once it lands (next step from proposed becomes Start).
