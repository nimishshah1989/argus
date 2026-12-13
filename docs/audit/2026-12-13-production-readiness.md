# Production-readiness audit, 13 Dec 2026

Scope: code quality, architecture, security, API health, documentation, "monolith" check. UX, the end-to-end test
verdict and new manufacturing insights are covered elsewhere. Commit audited: `68dcbf8` (main).

## Verdict

The codebase is in good shape for a factory pilot. One real crash bug was found and is fixed in this PR. The
remaining risks are operational (one server, one small database, a rate limit shared by every phone on the factory
Wi-Fi), not code quality.

## What was run (evidence)

| Check                                                                                             | Result                                                                                                             |
| ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `pnpm typecheck`                                                                                  | pass                                                                                                               |
| `pnpm lint`                                                                                       | 0 errors, 6 warnings (file length)                                                                                 |
| Unit tests (`packages/domain packages/shared apps/web/src tools`)                                 | 3,830 pass, 2 skipped                                                                                              |
| Server + database tests (Testcontainers Postgres 16)                                              | 2,111 of 2,115 pass. The 4 failures look environmental (see below)                                                 |
| `pnpm boundaries` (module isolation)                                                              | 0 problems across 257 files                                                                                        |
| `pnpm pii:scan`, `licences`, `migrations:check`, `migrations:immutable`, `docs:check`, `ui:check` | all pass                                                                                                           |
| `pnpm audit:deps`                                                                                 | 1 high, knowingly ignored (zod GHSA-mrhx-c7xc-m3w5, reasoning in `docs/decisions/D28-dependency-advisory-gate.md`) |
| `pnpm size`                                                                                       | **fails**: 10 files over the 400-line hard limit                                                                   |
| SQL injection sweep (46 interpolated SQL strings)                                                 | every interpolation is a code constant or a whitelisted table name; no user input reaches SQL text                 |
| XSS sinks (`dangerouslySetInnerHTML`, `innerHTML`)                                                | none in the web app                                                                                                |

The 4 failing server tests: three PDF tests (`report-pdf`, `why-why-pdf`) where text extraction drops hyphens
(`VC-02` read as `VC02`). This is likely a font difference in this container, but I have not proven that. One load
test (`load-figures`) fails because this container cannot resolve `*.localhost` names. CI's last runs on these files
were green, so these are probably not regressions. Worth confirming on CI.

## Findings

### Critical (fixed in this PR)

**C1. The server crashes whenever the database drops an idle connection.** The app's `pg` pool had no `'error'`
listener. When Postgres drops a connection that is sitting idle in the pool (an RDS reboot, failover, maintenance
window, or network blip), Node treats the event as an uncaught exception and the whole API process exits. Reproduced
against Postgres 16 by terminating an idle backend: the process died with `57P01`. Docker restarts it, but every
request in flight fails, and the outbox on phones has to replay. Fix: the pool now logs the error and replaces the
connection. Test: `apps/server/test/pool-resilience.test.ts`, which fails without the fix and passes with it.

### High

**H1. No clean shutdown on deploy (fixed).** In API mode nothing handled SIGTERM. Node running as a container's first
process ignores SIGTERM unless it has a handler, so every `docker stop` during a deploy waited 10 s and then killed the
server mid-request. Fix: `closeOnSignal` stops taking requests, lets the ones in flight finish, stops the job queue
and closes the pool, with an 8 s cap.

**H2. Crashes never raised an alarm (fixed).** The CloudWatch error alarm matches JSON lines with `level >= 50`.
Node's own crash output is plain text, so a crash loop on the floor would have been silent. Fix: uncaught exceptions
and rejections are now logged as one JSON line at level 60, then the process exits.

**H3. Requests to the database could hang forever (fixed).** The pool had no connection timeout. With the database
unreachable, requests waited with no limit. Now a connection attempt gives up after 10 s, and TCP keepalive is on.

**H4. One rate limit for the whole factory (open, needs a decision).** The API allows 1,000 calls a minute per
sending address. Every phone and TV on the factory Wi-Fi reaches AWS through the same public address, so they share
that one budget. Every screen re-reads its data every 30 s, and a screen makes several reads. I am not certain where
the limit bites, but my rough estimate is somewhere around 40 to 60 open screens. Past that, the floor starts getting
"Too many requests". Two options: (a) count calls per signed-in session and keep a higher per-address ceiling, or
(b) raise the per-address limit to about 5,000. I recommend (a). To size it I need the number of phones, tablets and
TVs that will be open at the same time.

**H5. No browser security headers, and no compression or cache rules (fixed).** Caddy served no HSTS, no
`X-Content-Type-Options`, no anti-framing header, no compression, and no cache policy. With no cache policy, a deploy
could take hours to reach a phone that keeps an old `index.html`. Fix: headers added, zstd/gzip on, `/assets/*`
(content-named) cached for a year, everything else revalidated on each load. Checked against `caddy:2-alpine`.

### Medium (open)

- **M1. A single point of failure everywhere.** One EC2 instance and one single-AZ `db.t4g.micro` database. That is
  fine for a pilot, but if the instance stops, the floor stops until someone acts. The Route 53 health check emails
  when this happens. Decide before scaling to more lines.
- **M2. Database deletion protection was off.** Fixed in Terraform in this PR (`deletion_protection = true`). It
  only takes effect after Nimish runs `terraform apply`.
- **M3. No statement timeout.** One runaway analytics query can hold 1 of the 10 pool connections indefinitely. I did
  not add a timeout because the engine and imports run long queries on purpose. They need a per-role timeout (API
  short, worker long).
- **M4. The size guard is red on main.** 10 files are over the 400-line hard limit. The worst are `ticket/adapter.ts`
  (534 lines), `floor/View.tsx` (517), `live.tsx` (455) and `desk/parts.tsx` (450). Also over: `annual-report/View.tsx`,
  `api.ts`, `shell.tsx`, `tickets/routes.ts`, `analytics/registers.ts` and one gallery data file. Branch
  `v2/split-big-files` is parked for this.
- **M5. The server image ships dev dependencies.** `server.Dockerfile` runs a full `pnpm install` and runs as
  non-root, which is good. It never prunes, so the test toolchain ships to production. Use a multi-stage build that
  copies only `dist` plus production `node_modules`. The 8 Dec deploy also failed once on QEMU cross-arch emulation;
  building on an arm64 runner would remove that.
- **M6. AI redaction gap (carried over from the handoff, unverified).** Why-why answers reach the analytics engine
  with names unredacted. Check whether any of that reaches the AI call.
- **M7. The session token is kept in `localStorage`.** That is acceptable because there are no XSS sinks, but a
  Content-Security-Policy would close the remaining gap. It needs a browser test pass before it ships, because
  ECharts and the service worker may need exceptions.

### Low

- Known flaky or red e2e specs on main (`analytics.spec.ts:335`, `v2-problem-analysis.spec.ts:66`, intermittent
  `sla-timers` concurrent raise). These are listed in HANDOFF.md.
- If `ROLLBACK` throws in `withTenant`, its error hides the original one. This is rare, and only affects diagnosis.
- Server tests emit about 16,000 `TimeoutOverflowWarning` lines, most likely from pg-boss's manual test clock. They
  are noisy, not a bug in product code (unverified).

## Architecture ("is it a monolith?")

It is a **modular monolith**: one deployable server with 12 modules (`tickets`, `imports`, `plant`,
`accountability`, `reports`, `identity`, `analytics`, `ai`, `notifications`, `people`, `ops`, `files`). They talk
only through published `index.ts` interfaces, and `pnpm boundaries` enforces that in CI. Every table has row-level
security per tenant. Pure rules live in `packages/domain`, contracts in `packages/shared`.

Do not split this into microservices. For one plant on one server, network hops between services would add exactly
the failure modes a factory floor can't tolerate, with no gain. The right "no monolith" work is the file-level split
in M4 and keeping the boundary guard green.

## Documentation

Present and checked by `docs:check`: README, PROJECT.md, SPEC, DATA-MAP, GLOSSARY, 72 ADRs, the infra runbooks
(BOOTSTRAP, STAGING, RESTORE with a dump-restore drill), and LESSONS. No gaps found that block go-live.

## Not verified

- Live staging health: the audit container's network cannot reach `cosmos.3-108-95-203.sslip.io`.
- The e2e suite (`pnpm test:e2e`) was not run here. Another thread owns the end-to-end verdict.

## Status after follow-ups (13 Dec)

- Fixed and merged: C1, H1, H2, H3, H5 (#884); H4 per-session rate limit 1,000/min with a 10,000/min per-address ceiling (#901); M2 in Terraform (#884, needs `terraform apply`); M3 request statement timeout 30 s, idle transaction 60 s, jobs unlimited (#902); M4 nine of ten files split (#903, #904; `ui/v2/shell.tsx` needs a `plan/` branch); M5 multi-stage image, 980 MB to 334 MB without Chromium (#905); M7 CSP (#907).
- M6: #906 pins the redaction on every path to Claude. #918 (ADR 0076) also redacts a bare first name and "-bhai"/"-ben" forms, and the engine's text readers skip placeholders; every figure's numbers, flags, statuses and drill ids are unchanged, while the Problem Analysis suggestion confidences and words table no longer read names.
- M1 (single EC2, single-AZ database): open, Nimish's call.
- ADRs for the H4 rate limit (#901) and M3 request DB limits (#902): open, need a `plan/` branch. Drafts are in project files `audit/adr-drafts/`; renumber to 0073 and 0074 (0072 is now the issues-first ADR).
