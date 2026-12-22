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
a failure only waits for the next read). The next read finds the new load kept. A plant with no kept load still waits for one;
since 22 Dec the API loads its plants when it starts (`loadPlantsOnStart`, behind the listener), so that is rare.

Only an app that says it can take such an answer gets one: it sends `x-uptimo-stale-ok: 1` (`STALE_OK_HEADER`). Any
other caller, such as a browser still on an older app whose reply schema is strict, waits for the fresh load as before.

The reply says so: `stale: true` (only when it is; `compareReplySchema`). The web app does not keep a stale answer as
fresh, and the Compare page reads again after 2 s, up to five times, so the new numbers replace the old ones within
seconds without a reload.

Fix Finder keeps `engineDataNow`: a technician searches right after closing a ticket and expects it found.

## Consequences

- Compare may first draw without the last few seconds' writes, then redraw with them. It compares two machines over months and years; one write
  does not change that picture, and the next read has it.
- Locally a Compare read after a write: about 300 ms before, about 50 ms after.
- Test: `analytics-engine-data-cache.test.ts` (Compare after a write loads nothing in the request and is marked stale;
  the load follows; the next answer is fresh). Checked in a browser with the API role alone: stale answer, re-read 2 s
  later, fresh.
- A browser still on an older app never gets a stale reply: it sends no header, so it waits for the fresh load.
