# PM menu entry lights Team instead of PM (15 Dec 2026)

- Cause: `PM_CALENDAR_ENTRY` in `apps/web/src/screens/v2/pm-calendar/Page.tsx` still said section `people` (from before the seven-entry menu, ADR 0086), so on `/analytics/pm` the rail marked Team. Clicking PM opened the page but the highlight jumped to Team, so it looked like nothing happened.
- Fix: section `pm`. New guard test `rail-marks-own-section.test.ts`: every live page names the section its route sits under (red before the fix, green after).
- Not done (needs a plan + ADR): the PM calendar reads active `pm_plan` rows and open PM tickets (one next-due per plan), not the 435 `pm_occurrence` dates loaded by `pm:dates`, so it shows 13 jobs and 0 % compliance. Reading occurrences crosses the tickets→pm module boundary and the reschedule write path.
- Unverified: not clicked on the new build yet; staging check after deploy.
