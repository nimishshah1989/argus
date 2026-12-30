# Coverage: Settings shell + Background jobs (v2, `screens/v2/settings/`)

Built from v1 `screens/settings/Plant.tsx` (`PlantSettings`, `Home`, `NoAccess`) and `Jobs.tsx` (`JobsScreen`), e2e `settings-plant.spec.ts` and `settings-jobs.spec.ts`, wireframe `design/wireframes/S26-settings.html` (approved). Ticket S26-1 (issue 788); Company and Translations moved to the kit for issue 794. Decisions: ADR 0044 d4, ADR 0046 d2–4, ADR 0047 item 1.

| Item                                                                  | Source                               | v2   | Where in v2                                                                                                             |
| --------------------------------------------------------------------- | ------------------------------------ | ---- | ----------------------------------------------------------------------------------------------------------------------- |
| Admin and head only; everyone else "no access"                        | `PlantSettings`                      | same | `settingsAccess` gate inside the kit shell                                                                              |
| Desktop left menu: Desk (Open, Live board), then the plant pages      | `SideNav`                            | same | kit `Shell` rail (Desk current) + `<nav>` of links in its own left column beside the open page (Bhaven's review row 82) |
| Phone list with sub-line and chevron, "Back to desk"                  | `Home`, `TopBar`                     | same | phone home list                                                                                                         |
| A page's "Settings" back link on the phone                            | `TopBar back`                        | same | page header                                                                                                             |
| Wide `/settings` opens Machines                                       | `Navigate`                           | same | `SettingsView`                                                                                                          |
| Background jobs entry only for who may see failed jobs                | `canSeeJobs`                         | same | menu filter                                                                                                             |
| Failed-jobs count on the menu ("n failed")                            | `FailedCount`, `jobs.menu.withCount` | same | menu link label                                                                                                         |
| Failed job rows: reason, attempts, failed at, Retry and its states    | `JobsScreen`                         | same | kit rows (list items)                                                                                                   |
| Jobs takeaway "1 job has failed: kind, n attempts, failed ago (when)" | wireframe                            | new  | `jobsTakeaway` above the rows                                                                                           |
| People / Logins admin gate inside the page                            | `People.tsx`                         | same | v1 body until S26-4                                                                                                     |
| Page list (menu, routes, jobs-only entry)                             | `Plant.tsx` `PLANT_PAGES`            | same | `pages.ts` (icons dropped: the v2 menu never drew them)                                                                 |
| Company: name, language, time zone with help lines                    | `Company.tsx`                        | same | `CompanyView` Details card                                                                                              |
| Company: feature switches (work requests, pause, live board)          | `Company.tsx`                        | same | `CompanyView` Features card (checkboxes)                                                                                |
| Company: logo (current or none, choose file, upload, saved/failed)    | `Company.tsx` `LogoSection`          | same | `CompanyView` Logo card                                                                                                 |
| Company: Save changes, one PUT per changed key, saved/failed line     | `Company.tsx`, `company-spec.ts`     | same | `CompanyView`; load failure is the kit error/offline state                                                              |
| Translations: search, missing keys with English, Gujarati box per key | `Translations.tsx`                   | same | `TranslationsView` table (first 50, then "n more keys")                                                                 |
| Translations: Save translations, applied at once, saved/failed line   | `Translations.tsx`                   | same | `TranslationsView`                                                                                                      |
| Translations takeaway "n of total keys have no Gujarati" and a bar    | wireframe                            | new  | `TranslationsView` lead                                                                                                 |

Notes (wireframe questions, block nothing; ADR 0044: built as drawn):

- Q1: attention badges for other pages (overdue, gap, missing) and the menu takeaway are not built: v1 only badges Background jobs (ADR 0046 d4).

## Bhaven's review row 82 (20 Dec 2026)

"Clicking Company setup does nothing; same for Segments, PM plans and the others." The wide layout drew the whole menu and then the open page below it, so a click changed the page off screen. The wide menu now sits in its own left column (held in view while the page scrolls) and the page opens beside it, as v1's left menu did. The phone home list and the order of every control are unchanged.

## Records and system gains two links (Nimish, 23 Dec 2026; ADR 0320)

| Item           | Source             | v2  | Where in v2                                                               |
| -------------- | ------------------ | --- | ------------------------------------------------------------------------- |
| Emergencies    | Park for later tab | yes | Records and system, for `emergency.close`; opens `/analytics/emergencies` |
| Data checklist | Park for later tab | yes | Records and system; opens `/analytics/today/checklist`                    |

## People and access shows one page (S81, Bhaven's call 29 Dec 2026)

| Item          | Source     | v2   | Where in v2                                                                  |
| ------------- | ---------- | ---- | ---------------------------------------------------------------------------- |
| Logins        | menu entry | kept | off the menu (`inMenu: false`), same route; linked from the People page foot |
| Who sees what | menu entry | kept | off the menu, same route; linked from the People page foot                   |

- 29 Dec (S84, ADR 0348): every Settings page opens with a box saying what the page is, what it changes elsewhere, and an example; "Hide this" folds it to one line on that device. Nothing removed.

## Approvals (29 Dec 2026; S87, ADR 0348 point 4, ADR 0349)

| Item      | Source | v2  | Where in v2                                                                 |
| --------- | ------ | --- | --------------------------------------------------------------------------- |
| Approvals | S87    | new | Records and system, first entry; for a login that holds `people.access_map` |

## The menu by task (29 Dec 2026, ADR 0351)

| Item                                          | Source             | v2      | Where                                                                                               |
| --------------------------------------------- | ------------------ | ------- | --------------------------------------------------------------------------------------------------- |
| Every Settings page in the menu               | `pages.ts`         | same    | seven bold headings: Company, Machines, PM, Breakdowns and alerts, People, Words and lists, Records |
| Related pages                                 | separate menu rows | changed | one row per entry, its pages as tabs above the page (`EntryTabs`)                                   |
| Logins                                        | People tab         | changed | opens from the People list; menu marks People                                                       |
| Severity and SLA, Emergencies, Data checklist | out-links          | same    | Severity, Emergencies under Breakdowns and alerts; Data checklist under Company                     |
| Failed-jobs count                             | menu label         | same    | Background jobs row                                                                                 |
| Find a page                                   | none               | new     | "Find a setting" box                                                                                |
| App menu beside the Settings menu             | kit `Shell` rail   | changed | Settings menu in the rail's place, Back at the top, Desk at the foot                                |
| Old `/settings/<page>` addresses              | routes             | same    | unchanged                                                                                           |

Nothing removed.

## Machines step by step (29 Dec 2026, ADR 0352)

| Item                                 | Source         | v2      | Where                                                                    |
| ------------------------------------ | -------------- | ------- | ------------------------------------------------------------------------ |
| Machine tree column (areas, types)   | S85 tree       | changed | steps on one page: area cards, type cards, then one type's machines      |
| Search by code or type               | tree search    | same    | one box on every step; dashes, spaces and case do not count              |
| Tick a whole area or type            | tree ticks     | same    | tick on each card, "Change these machines" opens them ticked in the list |
| What is set on a type                | S85 type box   | same    | closed "Settings for this type" section above the type's machines        |
| Area chips over the list             | list chips     | changed | the area step itself                                                     |
| Add machine, Upload from Excel       | above the list | same    | beside the search on every step                                          |
| Whole list                           | the list       | same    | "Show all machines" (`?all=1`)                                           |
| Lists page links                     | link list      | changed | cards with count and what each list does                                 |
| "Failure codes is 21%" line on Lists | takeaway       | removed | coordinator ask; the counts are on the cards                             |

Nothing else removed.

## Design sweep, 29 Dec 2026

Polish only (Nimish, 29 Dec 23:27 IST: "fix this cosmetic stuff", nothing moves): headings, card widths, alignment, spacing and date wording. Nothing on this screen was moved, renamed, added or removed.

Round 2 of the design sweep (29 Dec): phone layout, padding, label alignment and state labels only. Nothing moved, renamed, added or removed.

Round 3 of the design sweep (29 Dec 2026, polish only, nothing moved or removed from the page): see docs/loop/handoff/settings-polish.md.

Round 8 (30 Dec): on a phone, the menu rows that open another page (Data checklist, Severity and SLA, Emergencies) get the same arrow and dark name as the other rows. Nothing moves.
