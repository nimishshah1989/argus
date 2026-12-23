# 0320 — Park for later leaves the menu; its pages get homes

Date: 23 Dec 2026 · Thread "Fix everything in Bhaven's review notes". Nimish, 23 Dec: "remove 'park for later'". Coordinator, 23 Dec: the homes below; nothing is deleted.

## Context

Bhaven's review (19 Dec) moved everything it took off the main screens to a "Park for later" page in the menu (ADRs 0220–0226), for the admin and the head. It held a list of parked items plus four tabs: its list, My dashboard, Emergencies and the Data checklist. Nimish now wants the entry gone from the menu. The scope rule still holds: a redesign never reduces scope, so each page keeps an address and a way in.

## Decision

1. The `park` section is marked `offMenu`: no menu entry for any role and no search hit. `/analytics/park` still opens, for the admin and the head, with its list unchanged.
2. My dashboard opens from the profile menu, first, for the admin and the head (the roles that had it under Park).
3. Emergencies (for `emergency.close`) and the Data checklist are listed in Settings under Records and system. The Data checklist is also the header's records pill, as before.
4. Those three pages are tabs of Today that draw no tab (their addresses sit under `/analytics/today` already). My dashboard and the Data checklist stay in the map and search for the admin and the head only (a tab-level `roles`), so a plant head's search does not gain them.
5. Shift KPIs becomes the last item of the Breakdown explorer's second row ("Shift KPIs"); the explorer tab no longer folds the page in.
6. "Open tickets past their clock" moves to the Desk's Open tab, in the Desk thread's redesign. Until then it stays on the Park page.
7. The other parked items (the old Live board tiles, which the TV view keeps, SLA timers, machine tasks, the reliability fit, the bell note) stay reachable by their own addresses and from the Park page. Nothing is deleted.

## Consequences

- The menu reads Today, Breakdowns, Machines (Spares), PM, Team, Reports, Chat, Desk for every role.
- `parkedUnder` is gone: the dashboards page and the emergencies log mark Today.
- Tests: `menu-questions.test.ts`, `nav.test.ts`, `question-tabs.test.ts`, `shell-data.test.ts`, `park-homes.test.ts`; e2e menus and the Settings gallery pins list the new order.
