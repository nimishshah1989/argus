# 0079 — The weekly dump reads through a read-only app_backup role

Date: 13 Dec 2026 · Proposed in the thread "Make Argus survive server failures"; takes effect when Nimish merges the PR that adds it.

## Context

- `backup.yml` runs `infra/instance/dump.sh` every Monday. Every run from 16 Nov to 7 Dec stopped with `STOP: this login is subject to row security`, so the only copies of the plant's records were RDS's own (point-in-time and snapshots).
- Every tenant table has `FORCE ROW LEVEL SECURITY`. The RDS master login owns the tables but is not a superuser and cannot be given `BYPASSRLS` (migration 0009 already designed around that), so `pg_dump` refuses to run.
- `pg_dump --enable-row-security` dumps what row security lets the login see. With only `tenant_isolation`, that is nothing.

## Decision

1. Migration 0016 adds `app_backup`: `NOLOGIN`, `SELECT` on every table and sequence in `public`, and one policy per row-secured table, `backup_read FOR SELECT TO app_backup USING (true)`. The migration runner's `installJobSchema` step grants it `SELECT` on the `pgboss` tables, which have no row security.
2. Only the migrating login (the RDS master, which already owns every table) is a member. `app_api`, `app_user` and `app_router` are not, so no request can read across plants through it.
3. `dump.sh` uses `pg_dump --role=app_backup --enable-row-security` when the login is subject to row security. Before dumping, it refuses when any table in `public` or `pgboss` lacks `SELECT` for app_backup, or a row-secured table lacks a permissive `USING (true)` policy for it or has a restrictive one that would narrow it. Without that check, `pg_dump` would write such a table empty and report no error (seen in the 13 Dec drill).
4. A migration that adds a row-secured table also grants `SELECT` and creates `backup_read` on it. `packages/db/test/isolation.test.ts` expects the policy on every tenant table.

## Rejected

- Turning `FORCE` off per table during the dump: it changes the security of live tables for the length of the dump, and a failed dump would leave it off.
- Relying on RDS backups alone: they restore only into RDS in the same account. The Hyderabad copy (`infra/terraform/resilience.tf`) covers a region loss, but it is still RDS.
- An RDS snapshot export to S3: it writes Parquet, which a plain Postgres cannot restore.

## Consequences

- The weekly dump restores into any Postgres 16 once the four roles its policies name exist there (`app_user`, `app_router`, `app_api`, `app_backup`, all NOLOGIN; `infra/instance/dump-restore-drill.sh` creates them first). On a local RDS-shaped copy at migration 16, all tables restored with equal counts (`packages/db/test/backup-reader.test.ts`, drill log 13 Dec).
- Anyone holding the master password can read every plant through `app_backup`. That is no new power: the master can already turn row security off on its own tables.
