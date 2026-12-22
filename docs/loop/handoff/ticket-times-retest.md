# Handoff: fixes from the 22 Dec night re-test of D9-D11

- Report date: `productionDate` in `apps/web/src/components/reportFields.ts` mirrors the server's `productionDateAt` (DOMAIN §5): after midnight inside a shift that crosses midnight, the date is the shift's start day. The close form's first value uses it. The past-breakdown form (breakdown-add) still starts on today; the person picks the shift there.
- Cosmos: at the 17:46Z read-only check no breakdown had been closed in the app, so none carried a wrong night date then. Not re-checked since (no AWS access in this session); any night close since then keeps its stored date until Nimish says otherwise.
- History: `withTaskAnswers` (shared ticket-history) folds production's answer on each done task into the breakdown's events; `ticketStory` (server PDF) and `shareStoryOf` (web WhatsApp) both use it. `shareDay` writes "24 Dec" (year only when it differs).
- Tests: shared ticket-history-tasks, web report-date, server task-answer-history; seed plan/report-dates-seed changed reportFields.test, ticket-history.test and ticket-story-pdf.test to the new rule and words.
