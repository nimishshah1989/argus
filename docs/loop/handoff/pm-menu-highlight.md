# PM menu entry lights Team instead of PM (15 Dec 2026)

- Cause: `PM_CALENDAR_ENTRY` in `apps/web/src/screens/v2/pm-calendar/Page.tsx` still said section `people` (from before the seven-entry menu, ADR 0086), so on `/analytics/pm` the rail marked Team. Clicking PM opened the page but the highlight jumped to Team, so it looked like nothing happened.
- Fix: section `pm`. New guard test `rail-marks-own-section.test.ts`: every live page names the section its route sits under (red before the fix, green after).
- Not done (needs a plan + ADR): the PM calendar reads active `pm_plan` rows and open PM tickets (one next-due per plan), not the 435 `pm_occurrence` dates loaded by `pm:dates`, so it shows 13 jobs and 0 % compliance. Reading occurrences crosses the tickets→pm module boundary and the reschedule write path.
- Unverified: not clicked on the new build yet; staging check after deploy.
- Then (Nimish picked "Open on PM dates", 15 Dec): the PM entry opens on `/analytics/pm-dates`; Planned work (the calendar) is the second tab. Test changes live on seed `plan/pm-entry-dates-seed` (ed6c5bf), approved by Nimish on a card. Web vitest: 2,634 pass.
- PM dates layout (Nimish's screenshot, 15 Dec): the list's head sat 60px down inside the clipping card (empty band, first row hidden) and every machine cell was a sticky grey header cell (kit `.v2-table th` hits `th[scope=row]`); fixed in pm-dates.css. Cards stretch to the page width. Cell reads "Cell 7". A plan shared by every row is said once above the list. Checked by injecting the CSS on staging in a browser tab.
- Not done: frequency and last-done per date (the occurrence reply has neither; server contract change).
