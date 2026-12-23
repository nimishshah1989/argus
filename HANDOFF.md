# HANDOFF

## Where this session stopped (23 Dec 2026, thread "Fix everything in Bhaven's review notes")

- PR "Park for later off the menu" (this branch, ADR 0320, seed plan/park-off-the-menu-seed): the `park` section is `offMenu` (no menu entry, no search hit; `/analytics/park` still opens for admin and head). My dashboard is in the profile menu (account-sheet kind `dashboard`), Emergencies and the Data checklist are in Settings › Records and system (settings/View.tsx `linksOf`), Shift KPIs is the explorer row's last item, and the three ex-Park tabs are hidden tabs of Today (tab-level `roles` keeps the dashboard and checklist to admin and head).
- "Open tickets past their clock" (ParkedTickets) goes to the Desk's Open tab in the Desk thread's redesign PR; until then it is on the Park page.
- Quarterly averages: nothing was removed. They are in MTTR and MTBF › "as in the old software" › By cell or By age.

## Since

- PR 1182 merged by Nimish 07:58Z, live on Cosmos + demo (e6aa94e). Its Team and PM column heads were `<header>`
  elements; desk.spec.ts reads the ticket's status pill from `header`, so "Waiting" matched twice once Team was
  mounted under the ticket page. Follow-up PR makes those heads plain `div`s (no test change).

## Next

- After merge: live check on Cosmos and the demo (menu, profile menu, Settings › Records, explorer row).
- Then: month charts start at the first month with data and end at the last, part months are marked, and "Show the numbers" becomes a small button (coordinator, 23 Dec 07:11Z).
- Then: quarter averages in every month-by-month table as one shared feature (coordinator, 23 Dec 07:09Z).
