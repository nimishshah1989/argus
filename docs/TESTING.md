# Testing

Tests are the executable memory of the rules. A test that cannot fail is not a test; a test weakened to go green is a failed review.

## 1. Layers

| Layer          | Tool                                  | What it proves                                                                                                                                   |
| -------------- | ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Unit           | Vitest                                | `packages/domain` pure functions: state machine, figures, severity, SLA maths, permissions                                                       |
| Property       | Vitest + fast-check (later)           | Cached figures equal recomputed; a command applied twice with the same idempotency key has one effect; state transitions never lose an invariant |
| Integration    | Vitest + Testcontainers Postgres      | Migrations, RLS, constraints, indexes, the generic isolation suite                                                                               |
| Contract       | Vitest + Zod                          | A handler agrees with its request/response schema; every command’s error envelope                                                                |
| End-to-end     | Playwright                            | A real ticket through the floor and desk; offline replay; PDF download; a 409 draft                                                              |
| Visual         | Playwright screenshots                | A component or screen changes only with a reviewed baseline                                                                                      |
| Accessibility  | axe in Playwright                     | WCAG AA; no serious/critical violation; keyboard path                                                                                            |
| PDF            | `pdf-parse` + pixel snapshot          | Gujarati fields are present; glyphs render; page 1 matches                                                                                       |
| Offline        | Playwright `context.setOffline(true)` | The four queued writes replay; a replay onto a closed ticket becomes a draft, never a silent drop                                                |
| Performance    | Playwright + a timing budget          | `/state` under 300 ms for 500 machines; Open/Live under 2 s on a low-end profile                                                                 |
| Security       | Vitest + a human checklist            | RLS isolation; cross-tenant = not_found; rate limits; webhook signature; no secrets in logs                                                      |
| Migration      | `tools/check-migrations.ts`           | A destructive migration fails unless it carries an approved expand/contract plan and a backup step                                               |
| Whole database | `pnpm validate:full`                  | D34: every figure on every ticket 2022 to today: computes, drill sums to it, stable, years add up, 0 tickets unread; 0 unexplained differences   |

## 2. The domain is the priority

`packages/domain` is pure and 100% branch-covered. The test names use the domain language:

- `ticket.state-machine.test.ts` — one test per command per allowed/forbidden role.
- `ticket.figures.test.ts` — one table per figure definition in `DOMAIN.md` §5, plus the edge cases: two people overlapping, lead pauses while support works, transfer gap, running/stopped twice, restore, correction overrides, self-started (response null), support upgraded to stopped, NO DT.
- `ticket.permissions.test.ts` — the permissions matrix as a table; every cell.
- `sla.test.ts` — fake clock; ack/restore/pause/handback; business hours off by default.
- `task.test.ts` — pending/overdue/done; `task_down_min` 0–1440; not added to parent downtime.

A bug starts with a failing test that reproduces it. The regression test stays.

## 3. Database and isolation

- Testcontainers Postgres 16 for every database test.
- Migrations run from zero and from the previous release (expand/contract).
- The generic isolation test introspects `public` tables, inserts one row per tenant per table through a factory, and asserts tenant A sees one row and tenant B sees none. A new table without a factory fails the suite.
- A dev assertion throws when a query runs without `app.tenant_id`.
- A cross-tenant id returns `not_found`, not `forbidden`.

## 4. End-to-end and devices

Playwright profiles: Pixel 5 (low-end Android class), iPhone 13, desktop. The floor flow is tested at 360 px first. The board is tested in kiosk mode at 1920×1080. Offline is a first-class test, not a manual note.

## 5. Fixtures and real data

- No real personal data in tests, fixtures, screenshots or logs. Use fake names and fake phone numbers.
- Cosmos seed fixtures are allowed only where a ticket says so and are labelled `cosmos`; the raw discovery files stay in `docs/discovery/` and are not copied into app fixtures.
- The answer key is `fixtures/answer-key/<screen>.json`, generated by the Playwright script from the platform HTML at a frozen as-of date; it is committed and reproducible.
- A reconciliation report may contain counts and hashes, not personal data.

## 6. CI

Every PR runs: format check, lint (including no string literals in JSX), strict typecheck, unit/property, integration + isolation, contract, Playwright (where a screen changed), axe, visual snapshots, PDF checks, offline, migration check, licence allowlist, secret scan, parity validation, build.

A red check blocks merge. A flaky test is fixed or quarantined with an owner and a date; it is not retried into green.

## 7. Manual and gate tests

A milestone gate report gives Nimish ten steps to try on staging. A `gate-manual` item is not “done” until he has tried it and the gate report says so. A push on a real Android and an installed iOS PWA is a manual check; the payload contract is automated.

## 8. Commands (after scaffold)

```bash
pnpm install
pnpm dev            # local web + server (from M0.1)
pnpm test           # unit + integration
pnpm test:e2e       # Playwright
pnpm lint
pnpm typecheck
pnpm parity         # validate docs/spec/parity.yaml
pnpm licences       # licence allowlist
pnpm migrations:check
pnpm verify         # everything CI runs
```

## 9. Coverage and flake policy

- Domain: 100% branches.
- API/handlers: every command and every error code has a test.
- UI: the four states (empty, loading, error, offline) and the role’s primary task; not every presentational branch.
- Flake: >1% over a week is a ticket. Retries are for diagnosis, not for green.
- A test that is slow because it is end-to-end stays end-to-end; speed is not a reason to test the implementation instead.

## 10. The whole-database run (D34, ticket 79)

`pnpm validate:full --tenant <slug>` (with `DATABASE_URL` set to the app role, a local host unless `--allow-remote`)
loads the plant through the real loader and runs the engine over the whole span and each year. Per registry figure it
checks that the figure computes (only `compare.spares-cost`, `team-focus.cost` and `action-center.spares-spend` may
say "not computed yet"), that its drill rows are real and sum to it where it has a count or an hour total, that a second
load and run gives the same hash, that the run a reader is served equals a fresh compute (the kept copy is rolled back),
and that the years add up to the whole span. It then counts tickets read by some figure against the tickets in the
database. It prints counts, figure keys and ticket refs only, and exits 1 while any difference is not listed with a
cause in `docs/plan/validate-explained.md` (`- <id> - <cause>`, an id ending in `*` covers every id that starts with it).

Nightly, on staging: run `pnpm validate:full --tenant <slug> --allow-remote` with the staging app-role URL; the workflow
to add (not in the PR that built the command) is `.github/workflows/validate-full.yml`, a `schedule` job beside
`backup.yml` that runs that one command and fails on a non-zero exit. Until it exists, run it by hand before a ticket
under D34 rule 2 is marked `done` and link the output.

## 11. API description and fuzzing

The API's OpenAPI 3.0 description is generated, never written: `pnpm openapi [out.json]` builds the app without
connecting anything and describes every route Fastify registers. A route's request comes from its `contract(...)`
options (`apps/server/src/kernel/route-contract.ts`): the same zod schemas its handler parses, for the JSON body, the
query string, a raw upload's content types and the `Idempotency-Key` header. Replies come from `REPLY_SCHEMAS`.
`apps/server/test/request-contract.test.ts` fails when a POST, PUT or PATCH route names no contract; a write that reads
no body says so with `NO_BODY`; a path part that takes a fixed set of words (a role, a setup step) lists them in
`params`. Two things JSON Schema cannot hold are written the OpenAPI way: a real calendar day is
`format: date`, and a nullable enum lists `null`.

Fuzzing runs on a local stack or the demo, never on a customer's server. On a local stack with the demo company:

1. With the server up (step 2), `pnpm fuzz:seed http://localhost:3001 demo.local admin <password>` makes one
   dashboard, roster entry, emergency and chat file through the API (a fresh demo has none), and
   `MIGRATION_DATABASE_URL=… pnpm fuzz:config /tmp/fuzz.toml` (refuses a remote database) writes a Schemathesis config
   whose path ids and body ids (`machineId`, `personId`, …) are real demo rows 80% of the time, so calls reach the
   route's work instead of a 404.
2. Run the server with `NODE_ENV=test E2E_RATE_LIMIT_MAX=1000000` (one fuzzer from one address would otherwise be
   rate limited), push keys (`VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`) and `PUBLIC_BASE_DOMAIN`, as a deployed server
   has them; without them the push and sign-off QR routes rightly answer 503.
3. Sign in as `admin` and run `SCHEMATHESIS_HOOKS=tools/fuzz-hooks.py st --config-file /tmp/fuzz.toml run openapi.json --url http://localhost:3001
-H "Authorization: Bearer <token>" -H "Host: demo.local" --continue-on-failure`, leaving out the calls that end
   the fuzzer's own session (`POST /api/v1/auth/logout`, `POST /api/v1/auth/password`,
   `DELETE /api/v1/auth/sessions/:id`, `POST /api/v1/people/:id/sign-out`) and the event stream
   (`GET /api/v1/conversation/stream`). The hooks file makes Schemathesis send PDF, audio and workbook uploads as raw
   bytes; without it those routes are skipped.

Pass mark: no 5xx from any operation, and at least 80% of operations answer 2xx at least once. Three Schemathesis
checks are left out of the mark, with the reason: `positive_data_acceptance` and `negative_data_rejection`, because
cross-field rules (a shift cannot end when it starts, a role or a person but not both) and the forms' lenient
reading (a blank string is "none") cannot be said in JSON Schema; and `unsupported_method`, because Fastify answers
404, not 405, for a method a path does not have.

Two kinds of 500 the first fuzz found are closed for every route at once: text holding a NUL character is refused
with a 422 before any handler reads it (`apps/server/src/kernel/text-guard.ts`), and number and date schemas carry
the column's own limits (an `integer`, three decimals above zero, a real day from 1900, and a figures date no later
than the end of next year).

Result on a fresh, seeded demo (21 Dec 2026): 0 server errors, 0 failed checks, 241 of 284 operations (84.9%) answer
2xx. Most of the rest need a state the fuzzer rarely builds (a ticket in the right step for its command, a batch
that passed its check) or a body whose fields must agree with each other.
