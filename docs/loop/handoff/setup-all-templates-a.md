# Handoff: a template for every setup list, part A

- Goal (Nimish 29 Dec 14:44Z): templates and uploads for every setup list before a new client is onboarded.
- Done: Duty roster file too (roster page panel). round-trip server test (download, fill the 2 samples, upload, Load) for every template in the setup page's order; samples fixed (PM plans shows a shared full-PM row, PM checklists uses a PM type, Services names the built-in "AMC (Comprehensive)"); new files Lists, PM types, Service types (`packages/shared/src/setup-more.ts`, `apps/server/src/modules/imports/setup/steps-lists.ts`); panels on Settings > Lists, PM setup and Services; setup page order per ADR 0356.
- Checked locally: 12/12 round trips, setup server tests, shared + web unit tests, gallery board-settings 6/6, boundaries, size, typecheck, lint.
- Next: part B (duty roster, part and fault words), part C (logins with one-time code, escalation ladder, severity and SLA, figures and targets pre-filled, translations), then an empty-company walk-through.
- Unverified: real Microsoft Excel.
- Blocked: nothing.
