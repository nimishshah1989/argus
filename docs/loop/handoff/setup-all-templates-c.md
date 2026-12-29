# Handoff: a template for every setup list, part C (Logins)

Thread "Add templates and uploads to every setup list". ADR 0356 addendum. Stacked on PR 1241.

## Done

- Logins file (person, username, level). No password column: each new login gets a one-time password, made on the server, returned once in the Load reply and shown once on the page with a download. The person must change it at the first sign-in.
- Logins go through people's `createLogin`, so never above the uploader's level. A file never changes or resets a login that exists.
- "Give access" approval holds a logins file whose new logins see Analytics or Settings. The kernel now returns every gate on a route (`approvalGatesOf`).
- People page shows two named upload buttons (People, Logins). Setup page: Logins after People.

## Checks

- `apps/server/test/setup-logins-file.test.ts` (3), round trip 14/14, typecheck, eslint, boundaries.

## Not verified

- The templates opened in real Microsoft Excel.

## Next

- Escalation ladder, Severity and SLA, Figures and targets (pre-filled downloads), Translations; then the empty-company walk-through.
