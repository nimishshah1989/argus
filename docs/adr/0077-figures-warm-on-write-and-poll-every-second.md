# 0077 — Figures warm on every write, and the warm worker looks every second

Date: 13 Dec 2026 · Decided by: Nimish (project thread "Speed up figures after ticket close", 13 Dec: "reduce it so heads see near-immediate updates"). This changes how ADR 0024's warm job is started; the rule that a read never computes stands.

## Context

- The trial journey spec (#891) saw the figures catch up about 23 s after a breakdown was closed. On an invented plant of 4,200 breakdowns over 5 years (`tools/load-figures.ts`'s seed, 40 machines) it was the same: 21.7 to 24.8 s over four closes, read every 0.5 s.
- Of that, about 20 s was the `figures.warm` worker's 30 s polling interval. The engine run is about 3 s (2.5 to 2.8 s of it the engine, 50 to 90 ms the load).
- Only a stale read queued the warm job. The first head to open the figures after a close was served the old ones and had to read again; with the screens' 30 s refetch, a head looking at the Dashboard waited up to a minute or more.

## Decision

1. The warm worker polls every 1 s (`WARM_POLL_SECONDS`), not 30 s.
2. After any signed-in `POST`, `PUT`, `PATCH` or `DELETE` that answers below 400, an `onResponse` hook queues one `figures.warm` job for the writer's plant today (singleton key `<tenant>:write`, `short` policy: one queued however many writes land). The job skips in a few milliseconds when the stamp has not moved, so no route has to say whether it changed the figures.
3. The stale-read warm stays, for `?years=` spans and past dates.

## Consequences

- Measured on the same 4,200-breakdown plant: figures move 3.7 to 4.1 s after the write; a single read 5 s after the write already has the new figures (4 of 4).
- One more fetch query a second per worker replica, and one job insert per write.
- On a `ROLE=all` replica (staging today: `infra/` sets no `ROLE`) the engine runs on the API's event loop, so reads answer slowly during each warm (about 1 s each). Writes are tens an hour, so this is rare; running the engine off the event loop, or making it faster, is the follow-up.
- pg-boss 12's LISTEN/NOTIFY (`useListenNotify`, queue `notify`) would remove the 1 s wait too, at the price of one held connection. Not taken now.
