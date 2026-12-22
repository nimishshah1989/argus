# 0226 — The Live board leads with four states and names who is on each machine

Date: 22 Dec 2026 · Thread "Fix everything in Bhaven's review notes". Bhaven's 22 Dec replies, row 88 (and row 35).
Nimish (21 Dec): take the design calls ourselves, the best one and not the easiest, and tell Bhaven after.

## Context

Row 88: on the browser Live board, put a summary at the top (nobody started, in progress, paused, waiting), the
machines below it, drop "Open breakdowns by age" and the Response today / Repair today tiles for now, and show who is
attending each machine. A ticket has only three open statuses (`open`, `working`, `waiting`); a pause is `waiting`
with a reason from the plant's `wait_reason` list.

## Decision

- **Four states from three statuses.** Nobody started = `open`; In progress = `working`; a `waiting` breakdown is
  **Waiting** when its reason is marked in Settings as a vendor's (`isVendor`) or as stopping the response clock
  (`pausesSla`), so it waits on something outside the team (a spare, a vendor, an approval), and **Paused** for any
  other reason or none (the team paused the job itself). The four always add up to the stopped machines.
- **Who is on it** = the ticket's lead, then `/state/crew` in joining order, by name from the plant's people. Shown on
  each machine tile and each stop row; nothing when nobody is on it. A refused crew read shows the leads alone.
- **Nothing deleted.** The age buckets and the day tiles leave the browser board only; the wall TV keeps them, and
  Park for later links there. Tests for them move to the TV view.
- **Row 35:** the fleet timeline's tooltip lists every machine of a year (no cap), laid in up to four columns of 12,
  and scrolls inside itself (`enterable`) past that height, rather than "and N more".
