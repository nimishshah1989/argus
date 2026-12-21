# 0224 — Settings grouped under five headings

Date: 21 Dec 2026 · Thread "Fix everything in Bhaven's review notes". Bhaven's review notes (19 Dec), row 81.
Nimish asked for rows 18, 81 and 85 to be built and merged (21 Dec). Three layouts were put to him on a card (grouped
side menu, tiles home page, group tabs on top); the grouped side menu was recommended and built while he chooses.

## Context

Row 81: Settings and Plant settings "do not look right"; break them into easier access, plant settings live here, not
in the Desk; keep every existing setting. Settings was one flat list of 19 pages under a "Desk" group (Open, Live) and
a "Plant" heading, and the main menu marked Desk as the current page. Row 82 had already put the menu beside the page.

## Decision

- **Five headings, same pages.** `PLANT_PAGES` entries carry a `group`: Plant (Company setup, Company, Machines,
  Segments and groups, Shifts), Maintenance (PM plans, Asset register, Duty roster, Escalation ladder, Severity and
  SLA), People and access (People, Logins, Who sees what), Lists and words (Lists, Glossary, Analytics profile,
  Translations), Records and system (Audit trail, Audit pack, Background jobs). A heading with no page for this login
  is left out. Wide and phone list the same groups; the phone adds each page's sub line.
- **Not in the Desk.** The Desk group (Open, Live) and the phone's "Back to desk" leave Settings; no main menu item is
  marked current on Settings (it opens from the profile menu, row 21). The Desk stays one click away in the main menu.
- Routes, rights and page bodies are unchanged.

## Consequences

If Nimish picks the tiles or tabs layout, only `settings/View.tsx` and the order lock change; the groups stay.
