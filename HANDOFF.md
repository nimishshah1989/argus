# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-20 · **By:** project thread "Rebuild the Desk per Bhaven's review" · **Branch:** claude/project-thread-fjdzs1

## Bhaven's review, Desk rows (73–79, 86) — this PR (1024): rows 73, 74, 75, 78, 79

- Desk = phone app (ADR 0201): `desk/tab-bar.tsx` `DeskTabBar` (nav "Desk", links Open/Mine/Team/Report/Live, aria-current) on every Desk page and the Live board; `phone-app.css` pins it to the bottom on a phone.
- Desk tool row gone: Analytics (main menu), Plant settings/Settings (Settings page), Account (header profile `button.v2-profile-btn`).
- Mine is home for supervisor and admin (`roles.ts`), main menu Desk entry → `/desk/mine` (`nav.ts`); plant head keeps `/desk`.
- Mine top: "Download my day report", "Find a fix". Team top: "Download team day report" (`reports.day_team` only); `pdf.ts` `shareOrSavePdf` uses the share sheet when the phone can share files.
- Settings gains "Severity and SLA" (`settings.sla`), wide and phone menus (`settings/View.tsx` `DeskGroup`).
- Fix Finder out of the Breakdowns tabs (`shell-data.ts`).
- Seed `plan/desk-phone-app-seed`: unit, gallery and e2e tests moved to tab links, `/desk/mine`, header profile.
- Done before: row 76 (PR 1017, ADR 0200), row 86 (PR 1020, ADR 0202).

## Still open (this thread)

- Rows 77 and 80 and the further row 86 ideas wait for Bhaven (proposal doc in the project thread).
- Not verified: WhatsApp share sheet on a real phone; `analytics.spec.ts:416` fails locally with and without this change (CI passes it).
