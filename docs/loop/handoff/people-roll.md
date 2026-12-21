# Handoff: people from the on-roll list (ADR 0250, 21 Dec 2026)

- Built: `pnpm people:hr` (tools/people-hr.ts, apps/server/src/seed/people-hr*.ts) and case-insensitive sign-in
  (`findLogin` lowercases; the session keeps the stored username).
- Tests: `apps/server/src/seed/people-hr.test.ts`, `apps/server/test/people-hr.test.ts`, `tools/people-hr.test.ts`.
- Not yet run on Cosmos. Waits on Nimish's answers for the uncertain matches; run order is in `infra/STAGING.md` part 6.
- The roll file holds real names: never commit it, its answers file, or the dry-run output.
- ADR 0250 came in through the seed branch plan/people-roll-seed (Plan-base 727aeb5).
