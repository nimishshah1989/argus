# Coverage: Settings → People, Logins (v2, `screens/v2/settings-people/`)

Built from v1 `screens/settings/People.tsx` and `people-specs.tsx` (deleted by S26-4, issue 791), e2e `settings-people.spec.ts`, wireframe `design/wireframes/S26-settings.html` (approved). Decisions: ADR 0047 item 4.

| Item                                                                                      | Source       | v2       | Where in v2                                                                                    |
| ----------------------------------------------------------------------------------------- | ------------ | -------- | ---------------------------------------------------------------------------------------------- |
| Admin only (anyone else is refused)                                                       | `People.tsx` | same     | `PeopleView`, `LoginsView` gate                                                                |
| People: name, short name, team, title, phone, cell, default shift, last sign-in, sign out | `peopleSpec` | same     | kit `CrudPage`; Name / Team / Title / Phone first, "No phone" tag                              |
| People \| Logins switch at the top of both pages                                          | `People.tsx` | replaced | two settings-menu entries (People, Logins), each one tap from settings home; no behaviour lost |
| People takeaway "5 of 47 have no phone"                                                   | wireframe    | new      | `peopleTakeaway`                                                                               |
| Logins: username, role, shared, person, cell, temporary password shown once               | `loginsSpec` | same     | kit `CrudPage`; Username / Role / Shared / Person first                                        |
| Logins takeaway "3 of 52 shared"                                                          | wireframe    | new      | `loginsTakeaway`                                                                               |

Notes (wireframe questions, block nothing; ADR 0044: built as drawn):

- Q4: the two counts come from the lists the pages already load; no new data.

- 23 Dec (design rhythm, upgrade 13): on a desk the grey line under a row's name, which only repeats the row's own columns, is cut to one line, so a row is two lines high (People rows 190 px to 57 px). The phone keeps the whole line. Nothing removed.

## One People page for people, levels, logins and access (S81, Bhaven's call 29 Dec 2026)

| Item                                                                                  | Source          | v2       | Where in v2                                                                                       |
| ------------------------------------------------------------------------------------- | --------------- | -------- | ------------------------------------------------------------------------------------------------- |
| Level per person (Operator to Admin, plus Engineer)                                   | S81             | new      | Access column + person page; Engineer = plant-made role (base supervisor + all Analytics)         |
| Four access switches Floor, Desk, Analytics, Settings with sub-rights                 | S81             | new      | `areas.ts` maps every capability once; master on/off, sub-right ticks, "Part" when mixed          |
| A person opens as a full page                                                         | S81, ADR 0170   | new      | `?person=<id>` on People, kit `Drawer` full page, Back                                            |
| Change a level for everyone, or only this person, with the names listed before saving | S81             | new      | person page "Who does this change?"; "only" reuses or makes a plant-made role                     |
| Give login, new temporary password, switch login off / on                             | `loginsSpec`    | same     | person page login box (same `/api/v1/logins` calls)                                               |
| Logins page (usernames, shared phones, roles)                                         | `loginsSpec`    | same     | page kept at `/settings/logins`, off the menu; linked from "Shared floor phones" at People's foot |
| Who sees what (full map, view as, change log)                                         | settings-access | same     | page kept at `/settings/access`, off the menu; linked from People's foot                          |
| Job title column                                                                      | `peopleSpec`    | moved    | in the grey line under each name and in the form                                                  |
| Search name                                                                           | `peopleSpec`    | extended | searches phone too                                                                                |

Notes: built-in roles are not changed by shipping this; every switch shows what the role holds at the plant today. The
wireframe's "Lands on: Today (Analytics is on)" is shown as the real landing, which follows the base role (supervisor
and Engineer land on the Desk); landing was not changed (Desk is the default, per the same call). Rights of their own made with "Only
this person" stay listed on the Access page, where an unused one can be deleted.

## Level chips and Set level for many (S81, 29 Dec 2026)

| Item                                       | Source | v2  | Where in v2                                                                                       |
| ------------------------------------------ | ------ | --- | ------------------------------------------------------------------------------------------------- |
| Level filter (Operator to Admin, Engineer) | S81    | new | chips after the team chips, with counts, plus "Own rights" and "No login"                         |
| Set level for the ticked people            | S81    | new | bulk bar "Set level"; the confirmation names each person and their level now; no login is refused |

- 29 Dec (ADR 0345/0346, S83): on People, Add person moves into the upload panel beside Download template and Upload, with the template columns and two sample rows; only the admin sees the panel. Nothing removed.

## People table fits a laptop (29 Dec 2026)

Nimish, 29 Dec: the table ran off the right edge, the grey line was cut off and repeated the columns, buttons sat mid-row, headings sat at two heights, 13 chips wrapped, and "No phone" warned on every row.

| Item                     | Source       | v2      | Where in v2                                                                                                                         |
| ------------------------ | ------------ | ------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Name and job title       | `peopleSpec` | same    | first column; the grey line is the job title only                                                                                   |
| Team, Cell               | `peopleSpec` | merged  | one "Team and cell" column, the cell in grey under the team; a missing cell is left out                                             |
| Shift                    | `peopleSpec` | same    | own column; a missing shift is a quiet dash                                                                                         |
| Role                     | `peopleSpec` | renamed | "Level" column (a plant-made role by its name, "No login", "Switched off")                                                          |
| Access (four parts)      | S81          | same    | four fixed places per row; black = all, grey dotted = some (replaces the purple "···"), blank = none; the page's intro line says so |
| Phone                    | `peopleSpec` | same    | own column ("Phone"); missing = quiet dash, said once in the takeaway above                                                         |
| Login kind, Last sign-in | `peopleSpec` | moved   | Logins page (same columns there) and the person page                                                                                |
| Status On/Off            | kit          | moved   | Level says "Switched off"                                                                                                           |
| Open / Give login, Edit  | S81          | moved   | the action column pinned at the right edge, same place on every row                                                                 |
| Switch off one person    | kit          | moved   | tick the person, bulk bar "Switch off" (reason asked); a switched-off row shows Switch on                                           |
| Team chips, level chips  | S81          | changed | two dropdowns beside the search, "All teams" and "All levels"                                                                       |

## One button per row, "(part)" in words (29 Dec 2026)

| Item                    | Source | v2      | Where in v2                                                                        |
| ----------------------- | ------ | ------- | ---------------------------------------------------------------------------------- |
| Edit a person's details | kit    | moved   | person page, "Edit details" (same form and fields)                                 |
| Switch off one person   | kit    | moved   | person page, "Switch off" with the reason and its hint; bulk bar keeps it for many |
| Some of a part          | S81    | changed | "(part)" written under the part's name; the intro's legend sentence is gone        |

## Colour per level, Access on one line, sorted by team (29 Dec 2026, second pass)

Nimish 17:57Z: Bhaven already uses this page, so nothing moves; only the look is fixed. Same columns, buttons and filters in the same places.

| Item                   | Source | v2      | Where in v2                                                                                      |
| ---------------------- | ------ | ------- | ------------------------------------------------------------------------------------------------ |
| Level                  | S81    | changed | same column; coloured pill per level, word always inside; No login amber; Switched off grey      |
| Access (four parts)    | S81    | changed | same column; the parts the person can open on one line: "Floor ✓", "Desk some"; none left out    |
| Order                  | S81    | changed | opens by team, heads first, no login after logins, switched-off people last; headings still sort |
| Status chips           | S81    | added   | Everyone, Can sign in, No login, Switched off, each with its count                               |
| Upload People / Logins | S83    | same    | both buttons, same names, now on one line with Add person; each opens under the line             |
| Erased-name flag       | S81    | changed | amber tag "Check: same name as a removed person" under the job title                             |
| Phone (390 px)         | kit    | changed | tick, name, shift and the row's button; no sideways scroll                                       |

## Send a login on WhatsApp (30 Dec 2026, Nimish)

| Item                                                     | Source         | v2    | Where in v2                                                                                           |
| -------------------------------------------------------- | -------------- | ----- | ----------------------------------------------------------------------------------------------------- |
| "WhatsApp" button on each person's row                   | Nimish, 30 Dec | added | pinned row cell, before Open; sets a new simple password (word + 4 digits) and opens WhatsApp with it |
| Ask before replacing a password the person already chose | coordinator    | added | "Replace their password? Yes, send / No" when they signed in, chose their own, or the login is off    |
| No phone, bad phone, no login                            | coordinator    | added | a short note in the row with "Add it" / "Give login", both opening the person's page                  |

Notes: nothing moves or is removed. The message (site, user ID, password) is built in the browser and goes only to
WhatsApp (Web on a desk, the app on a phone); the server sees the usual "new temporary password" call, so the password
stays out of our logs, audit lines and addresses. The person still chooses their own password at first sign-in.

## Send a login on WhatsApp to a person with no login (30 Dec 2026)

| Item                                      | Source         | v2    | Where in v2                                                                                                      |
| ----------------------------------------- | -------------- | ----- | ---------------------------------------------------------------------------------------------------------------- |
| Make the login in the same tap            | Nimish, 30 Dec | added | row shows the proposed user ID and a level (Operator to Plant head), both changeable, then "Make login and send" |
| User ID follows the company's own pattern | coordinator    | added | prefix + employee code when most logins follow it (Cosmos: cepl + code), else first name + initial               |

Notes: Engineer and Admin are still given on the person's page, where their rights are shown. The People reply now
carries the HR employee code (read only, never edited on this page).

## WhatsApp button with no mobile number (30 Dec 2026, Nimish)

| Item                        | Source         | v2      | Where in v2                                                                                         |
| --------------------------- | -------------- | ------- | --------------------------------------------------------------------------------------------------- |
| No number: copy the message | Nimish, 30 Dec | changed | same new password (and Replace question / new login), then the message in a panel with Copy message |

Notes: before, a missing number only said "No mobile number. Add it". "Add it" is still in the panel.
