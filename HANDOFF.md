# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-20 · **By:** project thread "Fix everything in Bhaven's review notes" · **Branch:** claude/project-thread-n6xplc · **Issue:** 1018

## Bhaven's 19 Dec review (87 rows), batch 1 of 11

- Source rows: project files `bhaven-review/review-rows.md`. One PR per batch; the Desk rows (73 to 80) run in a parallel thread.
- Row 21: header right = `ProfileMenu` (ui/v2/account-sheet.tsx) with Settings (who holds a settings right) and Guide rows (`profileLinks` in screens/v2/nav.ts). No "?" link.
- Row 22: the bell drew with no handler anywhere, so it opened nothing. The kit header now draws it only when `onAlerts` is given; nobody passes one.
- Row 23: cause was `@media (min-width: 1280px)` fixing the rail open, so a full Chrome window never slid; Claude's narrower browser pane did. Now `.v2-frame[data-rail]` is `slim` by default (hover slides), with a pin button (localStorage `uptimo.rail.pinned`).
- Row 26 and row 3: `shell-data.ts` has a `park` section (roles admin, head; `section.roles`): Park for later list (`/analytics/park`, screens/v2/park), My dashboard, Emergencies, Data checklist. Today keeps one visible tab; Action Center and Team Focus are `hidden` tabs (still mark Today, still searchable).
- Nothing deleted: every parked page keeps its route.
- The slim rail slides open under a resting pointer, so a gallery spec that clicks at the page's left edge moves the pointer onto the page first (`v2-entity-links.spec.ts`). Shell files are protected: they ride on `plan/review-b1-seed`.

## Next

- Batch 2: Today page (rows 2 to 17, 20). Then 3 (row 82), 4 (rows 33, 40), and on per the issue.

## Unverified

- e2e "a head lands on Today with the live figures…" times out locally at the explorer's "All the numbers" (same as on 14 Dec on an untouched tip); CI decides.
