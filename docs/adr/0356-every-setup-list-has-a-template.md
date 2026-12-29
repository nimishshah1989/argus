# 0356 — Every setup list has a template, and the setup page runs in a new company's order

Date: 29 Dec 2026 · Thread "Add templates and uploads to every setup list". Nimish (29 Dec 14:44Z): templates for every setup list, because a new client is about to be onboarded and setup must be smooth. Extends ADR 0135, ADR 0345 and ADR 0346.

## Decision

1. **Every template makes a round trip.** A server test downloads each template, fills its two sample rows under its own headings, uploads it and loads it, in the setup page's order (`apps/server/test/setup-template-roundtrip.test.ts`). Before this, three of nine failed on a fresh plant: PM plans named a PM type nobody could load, PM checklists needed a shared full PM no sample showed, and Services named "AMC Comprehensive" where the built-in type is "AMC (Comprehensive)".
2. **Four new files** (`packages/shared/src/setup-more.ts`): **Lists** (all of Settings > Lists in one file; the List column names the list, an entry is found again by list and code), **PM types** (name, machine types split by commas, every, minutes, done by, ask production, covered by a bigger PM; the checklist stays in the PM checklists file) and **Service types** (kind, name, form, months; the four built-in types are made first, as the Services page does) and **Duty roster** (date, shift code, person, level; a row found again changes only its level; the roster page copies a week forward). Company setup may now call the accountability module, which owns the roster.
3. **The setup page lists every file in the order a new company fills it**: Company, Segments, Groups, Machines, Shifts, People, Who sees what, Lists, PM types, PM plans, PM checklists, Floor words, Service types, Services, Duty roster. Each file finds what the files before it loaded.
4. **A page with two panels names the list on each button** ("Upload PM types from Excel").

## Addendum: Logins (same day)

5. **A Logins file** (person, username, level; no password column). Each new login gets a 12-character one-time password made on the server (crypto random, no look-alike letters). The Load reply carries them once; the page shows them in a table with a download and never again. The login must set its own password at the first sign-in (the existing `must_change_password`). Logins are made through the People page's own `createLogin`, so a file can never make a login above the uploader's level or a weak password. A file never changes a login that exists: the same row is "nothing to change", a different person or level for an existing username is an error, and no path resets a password. A dry run's passwords are thrown away with the dry run.
6. **"Give access" approval covers the file.** When that approval is on and a new login would hold Analytics or Settings, Load waits for a second admin, like a single login made on the People page. A route can now carry more than one approval gate (`approvalGatesOf`); the first one switched on that holds the request wins.

## Addendum: the plant's rules (same day)

7. **Escalation ladder, Severity and SLA, and Figures and targets files.** A new company already runs on sensible values, so each of these downloads filled with what the plant runs now (`StepRunner.filled`); a row left as it is loads as "nothing to change". Ladder: one row per rung, found again by trigger, severity, level and whom it tells (a role or a person); a file changes its times. SLA: one row per severity, saved as the page saves it (shift check, audit, open tickets re-timed); a severity left out keeps what it had. Figures: one row per analytics number by the page's label; only values change. Company setup may now call the analytics module, which owns the profile.
8. **Translations get no file.** They are the app's own Gujarati wording, the same for every company, not company data.

## Next

The empty-company walk-through: set up a new company from the templates alone.
