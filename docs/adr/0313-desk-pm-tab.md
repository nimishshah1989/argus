# 0313 — The Desk has a PM tab where all PM work starts; closed PM jobs show as done PMs

Date: 23 Dec 2026 · Thread "Build the PM workflow end to end". Nimish, 23 Dec: "PM flow should be separately on desk
as a separate tab; all PM work / workflow would initiate from that place". Approved on his card the same morning
("Approve, PM jobs only here"), with desktop and phone pictures (`/mnt/project-files/pm-desk-tab/`).

## Context

- PM work was spread over PM dates (start a date), the ticket page (fill the checklist), Floor > PM jobs and the
  Desk's Mine list. Nimish could not find where to start a PM or where its checklist was.
- The 23 Dec demo check found that PM jobs closed with no planned date (history from before ADR 0095; all 84 on the
  demo) never showed on the PM calendar, and "Breakdowns after PM" read "0 of 0 done PMs".

## Decision

1. `/desk/pm`, the Desk's PM tab, sits between Mine and Team on the phone's bottom bar and the wide screen's tab
   row, for every Desk role. It holds "Add a PM" (a machine with a PM plan and any day from today, Monday to
   Saturday; for whoever may plan PMs) and five lists in the order the work goes: Being worked (Fill in the
   checklist), Due now (Start the job now), Waiting for production (Confirm), Coming up (Open the date: lock,
   people, move, cancel) and Done in the last 14 days (Open the report: sign-off and PDF). Each row has one button,
   picked by the PM dates rules (`movesFor`); a row's date opens as a full page with every other move.
2. The Mine list and its badge leave PM jobs out. Open never listed them. Team keeps them (Nimish, 23 Dec: "dont
   remove anything from Team - like dont remove PM from team"): the same job shows in both tabs and opens the same page.
3. A PM job closed with no planned date prints on the calendar as a done PM on its plant close day (not movable,
   no slot), and counts as a done PM for "Breakdowns after PM". PM on time still judges stored dates only.
4. The PM menu entry keeps the calendar, PM dates and compliance; its start buttons lead to the same job.
5. The tab's "Add a PM" refuses a Sunday on the screen. The server's `POST /pm/occurrences` keeps taking any day
   from today: existing tests and loaders add dates on any day, so a server rule is a separate change.

## Consequences

- A technician looks for their own PM jobs on the PM tab, not Mine.
- Cosmos's PM history closed as jobs appears on its calendar in green; its after-PM figure changes accordingly.
