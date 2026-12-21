# ADR 0255: Each route names what it reads, and the API description is generated from that

- **Status:** accepted (production-readiness scorecard step 12, 21 Dec 2026; Nimish asked for every tool wired and
  passing, Schemathesis among them)

## Context

The fuzzer (Schemathesis) needs an OpenAPI description. None existed: the first scored run used one guessed from
Fastify's route tree, with no request bodies, so it never sent a body a write route would take and almost every
write answered 422 or 404. The request validators already exist: each handler parses its body or query with a zod
schema, most of them in `@uptimo/shared`. Replies already have `REPLY_SCHEMAS`.

## Decision

1. A route names the zod schemas its handler parses in its options:
   `app.post(url, contract({ body, query, upload, params, idempotent }), handler)` (`kernel/route-contract.ts`);
   `params` lists the words a path part takes when it is a fixed set (a role, a setup step). It is metadata on Fastify's `config`; nothing at run time
   reads it, so no answer, status or error order changes. A write that reads no body uses `NO_BODY`.
2. `pnpm openapi` builds the app without connecting anything and writes OpenAPI 3.0 from the route table, the
   contracts and `REPLY_SCHEMAS` (zod-to-json-schema, inlined, `2XX` plus a `default` error body). The file is not
   committed: it is rebuilt from the code whenever it is needed, so it cannot drift.
3. `apps/server/test/request-contract.test.ts` fails when a POST, PUT or PATCH route names no contract.
4. `pnpm fuzz:config` writes a Schemathesis config that binds path ids and body ids to real rows of a local company
   (80% real, 20% generated) and refuses a remote database. Fuzzing runs locally or on the demo, never on Cosmos.
   `pnpm fuzz:seed` first makes, through the API, one of each thing a fresh demo has none of (a dashboard, a roster
   entry, an emergency, a chat file), so the calls that name one reach the route's work instead of a 404.

5. Text with a NUL character is refused at the edge with a 422 `validation` naming the field
   (`kernel/text-guard.ts`, a `preValidation` hook on params, query and JSON body). Postgres stores no NUL in text or
   jsonb, so before this any free-text field answered 500. Uploads (bytes) are not checked.
6. Request numbers and dates carry the database's own limits in their zod schemas, so a value the column cannot hold
   is a 422 and not a 500: a chat read mark fits an `integer`, SLA minutes at most 30 days, a list sort 0–9999, a
   spare quantity at least 0.001 (the column keeps three decimals and refuses 0). A plant date or instant in a
   request is a real day from 1900 (a year-369 ticket made the plant's all-years figures answer 500), and a date the
   figures are asked for is no later than the end of next year (an `asOf` in 2040 kept the engine busy for over a
   minute and stalled every other request).

## Rejected

- **Fastify `schema` with a zod validator compiler.** Real validation before the handler would answer 400 before
  the session check answers 401 or 403, and change every error message the screens show.
- **One central map of request schemas beside `REPLY_SCHEMAS`.** Generic routes (settings resources, ticket commands,
  chat handlers) pick their schema in code; a second copy keyed by URL would drift from what the handler parses.
- **A hand-written or committed `openapi.json`.** It goes stale on the first new route; a 3 MB generated file in
  every PR that adds one is noise.

## Consequences

- A new write route must say what it reads, or the server tests fail.
- Cross-field rules (a role or a person, not both) and the forms' lenient reading stay in zod refinements that
  JSON Schema cannot express, so Schemathesis's `positive_data_acceptance` and `negative_data_rejection` checks are
  informational, not part of the pass mark (docs/TESTING.md §11).
