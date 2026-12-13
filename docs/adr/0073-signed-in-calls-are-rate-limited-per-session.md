# 0073 — Signed-in calls are rate-limited per session, with a per-address ceiling

Date: 13 Dec 2026 · Decided by: Nimish (rate limit per session, not per factory address), before plant testing starts. Code: PR #901. Audit item H4 (`docs/audit/2026-12-13-production-readiness.md`).

## Context

- `apps/server/src/app.ts` registered `@fastify/rate-limit` at 1000 calls a minute keyed by `request.ip` (the address Fastify reads from Caddy's `X-Forwarded-For`).
- Every phone and TV on a factory's Wi-Fi reaches us from one public address, so they all shared one budget. Screens refetch every 30 seconds (ADR 0067): a few dozen devices with several queries each use it up, and the whole plant then sees 429s.

## Decision

1. **Per session:** a call carrying a `Bearer` token is counted under `session:<first 16 hex of sha256(token)>`, 1000 a minute (`PER_SESSION_PER_MINUTE`, `apps/server/src/kernel/rate-limit.ts`). The raw token is never a key and never logged. A call without a token is counted under its address, 1000 a minute, as before. This is the plugin's documented `keyGenerator`; the count happens in its `onRequest` hook, before the auth guard, so a token is counted whether or not it is valid.
2. **Per-address ceiling:** every call (404s included; not health, which opts out of rate limiting) also counts against its address, 10000 a minute (`PER_ADDRESS_CEILING_PER_MINUTE`): a plant of a few hundred devices fits; one address still cannot flood the API, even by sending a fresh made-up token on every call to get a fresh session budget. Built with the plugin's documented `createRateLimit` in an app-wide `onRequest` hook, which runs before the route's session limiter; its 429 goes through the app's error handler, so the reply is the usual `apiError('rate_limited', 'Too many requests')` with `retry-after`.
3. **Unchanged:** sign-in (60 a minute) and the company-name and logo caps (300) stay per address. `publicRouteCap` now sets `keyGenerator: request.ip` explicitly, because route caps inherit the global key generator and would otherwise key by any Bearer header sent. An explicit `rateLimitMax` (E2E, `rate-limit-env.ts`) still overrides every cap, the ceiling included.

## Consequences

- Proof: `apps/server/test/rate-limit-per-session.test.ts` (two sessions behind one address get 1000 each; the one over budget gets 429 in the usual shape; calls without a session still stop at 1000 per address; 10000 calls with random fake tokens from one address hit the ceiling; sign-in still stops at 60 even with random Bearer headers). Existing rate-limit and guard tests pass unedited.
- The limiter's memory holds one entry per session and per address (the plugin's in-memory LRU, 5000 entries by default, per process). With one server process this is exact; with several, each counts on its own, as before.
- A stolen-token holder is limited by that session's budget, not the plant's: no change in exposure.

## Cost if wrong

In `registerRateLimits` (`kernel/rate-limit.ts`), drop `keyGenerator: rateLimitKey` and the ceiling hook: the global limiter goes back to 1000 a minute per address; the explicit route caps (sign-in 60, public 300) and health's opt-out stay.
