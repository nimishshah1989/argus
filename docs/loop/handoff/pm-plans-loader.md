# Handoff: PM plans loader for staging

- Why: staging's PM calendar is empty. The seed's 125 half-yearly plans would put about 23 PMs in December 2026 (computed from `fixtures/answer-key/input.json` with `mapPmPlans` + `pmNextDue`); staging shows none, so its Cosmos most likely was seeded before migration 0015, when `insertPmPlans` is a no-op. Unverified: the sandbox cannot query staging.
- `apps/server/src/modules/plant/repo/seed.ts` `insertMissingPmPlans`: adds a plan only for a machine with none; unknown codes are listed, never fatal.
- `apps/server/src/seed/pm-plans-load.ts` + `pnpm seed:pm-plans [--dry-run] [--tenant cosmos]`.
- `infra/STAGING.md`: the two commands Nimish runs through the tunnel.
- Tests: `apps/server/test/pm-plans-load.test.ts` (Testcontainers): dry run writes nothing, 125 added, rerun adds 0, unknown tenant refused. 4 passed locally.
- Nimish chose "Yes, build a loader; I run it" (13 Dec, 15:15Z).
