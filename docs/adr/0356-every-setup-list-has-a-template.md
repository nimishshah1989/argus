# 0356 — Every setup list has a template, and the setup page runs in a new company's order

Date: 29 Dec 2026 · Thread "Add templates and uploads to every setup list". Nimish (29 Dec 14:44Z): templates for every setup list, because a new client is about to be onboarded and setup must be smooth. Extends ADR 0135, ADR 0345 and ADR 0346.

## Decision

1. **Every template makes a round trip.** A server test downloads each template, fills its two sample rows under its own headings, uploads it and loads it, in the setup page's order (`apps/server/test/setup-template-roundtrip.test.ts`). Before this, three of nine failed on a fresh plant: PM plans named a PM type nobody could load, PM checklists needed a shared full PM no sample showed, and Services named "AMC Comprehensive" where the built-in type is "AMC (Comprehensive)".
2. **Four new files** (`packages/shared/src/setup-more.ts`): **Lists** (all of Settings > Lists in one file; the List column names the list, an entry is found again by list and code), **PM types** (name, machine types split by commas, every, minutes, done by, ask production, covered by a bigger PM; the checklist stays in the PM checklists file) and **Service types** (kind, name, form, months; the four built-in types are made first, as the Services page does) and **Duty roster** (date, shift code, person, level; a row found again changes only its level; the roster page copies a week forward). Company setup may now call the accountability module, which owns the roster.
3. **The setup page lists every file in the order a new company fills it**: Company, Segments, Groups, Machines, Shifts, People, Who sees what, Lists, PM types, PM plans, PM checklists, Floor words, Service types, Services, Duty roster. Each file finds what the files before it loaded.
4. **A page with two panels names the list on each button** ("Upload PM types from Excel").

## Next

Logins (no password column: a one-time code the admin hands out, never above the uploader's own level, never resetting a login that exists), escalation ladder, severity and SLA, figures and targets (downloaded already filled with the plant's values) and translations, each in its own PR.
