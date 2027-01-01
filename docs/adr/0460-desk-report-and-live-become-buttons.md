# 0460 — The Desk's Report and Live tabs become buttons: six tabs

Date: 1 Jan 2027 · Thread "Keep the Desk menu simple". Nimish (1 Jan 08:49Z) asked that new features (leave, travel and expense requests, plant tasks, machine manuals) fit Uptimo's structure so "desk will [not] become like a 15 menu thing". The Desk had eight tabs: Open, Mine, PM, Team, Chat, Actions, Report, Live. Two of them were not Desk lists: Report opened the Floor's report form (`/floor`) and Live opened the Live board (`/desk/board`). Nimish chose "Make both buttons (6 tabs)" on a decision card (1 Jan 08:53Z).

## Decision

1. **The Desk tab bar has six tabs at most**: Open, Mine, PM, Team, Chat, Actions (each still shown only to a login that may open it).
2. **Report a problem** is a button at the right of the Desk's head row ("Updated · sync"), on every Desk page, going to `/floor`. It uses the words the Floor's own heading and the Desk's "Not available" card already use.
3. **Live board** is a second button in the same row on the Team tab only, going to `/desk/board`.
4. The Live board page keeps the Desk tab bar as its way back; no tab is marked current there.
5. New Desk features go into existing tabs, not new ones: personal requests open from one "My requests" page (person menu and a Mine shortcut), plant tasks sit in Open's Work list and Mine, approvals in Actions' "Waiting on you", manuals in Fix Finder and the ticket page. A new tab needs Nimish's yes.

## Why

On a 360 px phone eight tabs are about 45 px each; six give about 60 px and room for one word labels in Gujarati. Neither removed tab was a list of Desk work, so nothing is lost: each is one tap away as a button. Team keeps everything it had (Nimish, 23 Dec: nothing removed from Team).

## Consequences

- e2e `desk-lists.spec.ts`, `landing.spec.ts`, `board.spec.ts` and the gallery order lists (`desk-order.spec.ts`, `board-settings-order-data.ts`, `-wide.ts`) change on the seed.
- `DeskTab` keeps `'report'` and `'live'` as values so the board page can pass its own key; neither is drawn as a tab.
