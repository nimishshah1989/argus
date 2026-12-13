# Handoff: thirteen insights on today's data (engine and server)

## State

- Done: `@uptimo/domain/insights` (13 computations + inbox items), loader `apps/server/src/modules/analytics/insights-load.ts`, routes `insights-route.ts` (GET insights, POST interventions), reply schemas in `packages/shared/src/insights-reply.ts`. Decision record `docs/plan/insights.md`.
- No screen code: waits for the approved issues-first wireframes (ADR 0069).

## Tests

- New: `packages/domain/test/insights-*.test.ts` (26), `apps/server/test/analytics-insights.test.ts` (6, run against local Postgres 16, no Docker).
- Fast suite 3,856 passed. `pnpm typecheck`, eslint on changed files, `pnpm boundaries` clean. `pnpm size` fails only on four pre-existing files not touched here.

## Next step

1. A `plan/` branch copies `docs/plan/insights.md` into an ADR.
2. When PR 887 merges, replace the local `InboxItem` in `packages/domain/src/insights/types.ts` with `@uptimo/shared/issues-first`.
3. Screen work per insight on the approved slots.

## Blocked

None.

## Don't repeat

- A route without a `REPLY_SCHEMAS` entry returns 500.
- Inbox entities are machine, ticket or person only.
