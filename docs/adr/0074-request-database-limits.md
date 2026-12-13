# 0074 — HTTP requests get a statement limit; background work does not

Date: 13 Dec 2026 · Decided by: Claude, on Nimish's request to stop one runaway query holding a pool connection forever. Code: PR #902. Audit item M3.

## Context

- Nothing set `statement_timeout` or `idle_in_transaction_session_timeout`. The server ran on one `pg` pool of 10 connections (`createPool`, `apps/server/src/kernel/db.ts`). One stuck statement, or a transaction left open, held a connection and its locks until a restart.
- Production runs `ROLE` unset, so `all` (`apps/server/src/index.ts`, `infra/docker-compose.yml` sets no `ROLE`): the API and every pg-boss worker share one process and, until now, one pool.
- Background work can legitimately run long: the analytics engine run and freeze (`modules/analytics/jobs.ts`), the figures warm job, retention, PM generation, the AI and push jobs. Imports (`seed/import-cli.ts`, `tools/import-*`), the history and legacy loads, seeds and `scripts/migrate.ts` are separate processes with their own pools.
- `withTenant` (`packages/db`) is shared by requests and jobs, and many request paths call `pool.query` outside any transaction, so a `SET LOCAL` inside `withTenant` could not tell a request from a job and would miss plain queries.

## Decision

1. **Two pools in one process.** `index.ts` keeps `pool` (no limit) for every job and the engine, and gives `buildApp` its own pool, `limitRequestPool(createPool(url))` (`apps/server/src/kernel/db-limits.ts`). Every route, the auth guard and health use the request pool; nothing in the background reaches it. `ROLE=worker` never builds it. `createPool` is unchanged.
2. **Limits, per connection.** The request pool sets pg's own `statement_timeout` = **30 s** and `idle_in_transaction_session_timeout` = **60 s** connection settings, so they hold for `withTenant` transactions and plain queries alike. Why 30 s: request statements read or write one plant's rows against targets of 2 s per screen, 300 ms for `/state` and 300 ms p95 for figures (SPEC, ADR 0024); 30 s is about 100 times the slowest target and frees a connection well before anyone waits that long. Why 60 s: request code awaits nothing slow inside a transaction (Claude and push calls run in jobs), so a transaction idle that long is stuck and its locks should go.
3. **Errors.** A cancelled statement (57014) or an ended idle transaction (25P03) answers **503** in the usual `apiError` shape (`internal`, "The database took too long. Try again") and writes one JSON log line `{event: "db_limit", code, method, route}`: no statement, values or personal data. Each request-pool client gets an `error` listener: when the server ends an idle transaction while the client is checked out, pg emits `error` on it and pg-pool does not listen then, so without it the process would crash. That listener writes one JSON line with the SQLSTATE only.
4. **Proof.** `apps/server/test/db-request-limits.test.ts` (300 ms / 400 ms limits): a real route blocked behind a lock answers 503 and logs code 57014 without the statement; `pg_sleep` past the limit is cancelled in `withTenant` and in a plain query; an idle transaction is ended without crashing and the pool keeps serving; the unlimited pool runs a 1 s `pg_sleep` in `withTenant` and reports both settings as 0.

## Consequences

- Up to 10 more connections from the server (request pool 10, job pool 10, pg-boss's own). Connections open lazily; db.t4g.micro allows about 80.
- A request statement over 30 s now fails with 503 instead of hanging. The cold-miss engine run inside a figures read (ADR 0024) and the POST `/analytics/run` that stores a run both run inside a request transaction. The reads are single-plant selects; the POST also writes the run's `kpi_snapshot` rows, a single-plant insert. JS compute between statements counts toward the 60 s idle limit. Not measured on five years of data here; if one ever passes, it shows as a `db_limit` log line.
- A `statement_timeout` in `DATABASE_URL` would override the request limit (pg reads the URL last); it carries none.

## Cost if wrong

Pass `buildApp` the shared `pool` again in `index.ts` (one line): requests go back to no limit.
