# ADR 0271: Compare answers from the kept plant load after a write

- **Status:** accepted (22 Dec 2026, thread "Make every page load under a second"; Nimish 21 Dec: design calls are ours)

## Context

Compare (`GET /analytics/compare`) and Fix Finder read the whole plant through `engineDataNow`: kept in the API
process per data stamp, so any write anywhere in the plant makes the next read load the whole plant again inside the
request. On Cosmos the floor writes all day, so almost every Compare read paid that load: 1.3 s on 22 Dec, the one call
over a second. Locally (`pnpm load:plant`) the load is about 250 ms of the request's 300 ms; Compare itself is 40 ms.

## Decision

Compare reads through `engineDataRecent(pool, tx, tenantId)`: when the plant has a kept load whose stamp is older than
now, that load answers at once and a new one starts behind the reply in its own transaction (one at a time per plant;
a failure only waits for the next read). The next read finds the new load kept. A plant with no kept load (after a
restart) still waits for one.

Fix Finder keeps `engineDataNow`: a technician searches right after closing a ticket and expects it found.

## Consequences

- Compare may answer without the last few seconds' writes. It compares two machines over months and years; one write
  does not change that picture, and the next read has it.
- Locally a Compare read after a write: about 300 ms before, about 50 ms after.
- Test: `analytics-engine-data-cache.test.ts` (Compare after a write loads nothing in the request; the load follows).
