# 0147 — Today, Desk and Ticket elevated: number first, shape second

Date: 15 Dec 2026 · Decided by: Nimish (project chat, 15 Dec 06:20Z "you have my approvals for all screen ... and bhavin style charts and all - get them all live"; 07:21Z "we had decided all our existing pages will get elevated")

## Context

Bhavin's visual catalogue (item 1, pattern 1 "number first, shape second") and the shared elevation kit (PR 962) left three work pages on their own layouts: Today (`/analytics/today`), the Desk (`/desk`) and the Ticket (`/desk/:id`). Today hid the breakdown-free count under "Show detail"; the Desk's counts were tall empty cards; the Ticket's minutes were a list of words with no picture of where the time went.

## Decision

- **Today**: breakdown-free machines become a hero band above the headline tiles: the count large ("N of M"), its change against 30 days earlier, a 30-day area with the 30-day average and the 365-day record drawn as lines, and how far today is from the record. The tile under "Show detail" goes; nothing else moves.
- The engine's `dashboard.breakdown-free` value gains `days` (the same count on each of the last 30 plant days, oldest first, ending on the as-of date), `record` (highest daily count in the last 365 days) and `recordDay`. A past day counts only breakdowns logged on or before it; the as-of day reads exactly as the headline does. `runningClean` and `inService` and the drill are unchanged.
- **Desk**: each count tile shows its share of the plant's machines as a thin bar under the number; every ticket row's clock gets a bar scaled to the longest clock on the list. No control is added, removed or reordered (desk-order spec).
- **Ticket**: the Minutes card leads with the downtime number and a stacked bar of the time since reported: hands-on, waiting, and the rest (not yet started or between people), with its legend. The words under it stay.
- Kit files are not edited: each page's look lives in its own `elevate-*.css` beside the screen, tokens only.

## Consequences

- A widget or export reading `dashboard.breakdown-free` gets three more keys; readers that pick `runningClean` and `inService` are unaffected.
- The record looks back 365 days only; a plant with less history shows the best day it has.
