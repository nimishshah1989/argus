# Handoff: SOS pushes reach phones in seconds, not minutes

## Cause (23 Dec: a test SOS beeped the other phone 5-6 minutes late)

- Every push, SOS included, went through one `notify.send` queue whose worker took ONE job per 2 s poll (batchSize 1, no burst). Round 1 of an SOS = everyone on site, so person N heard it after about 2N seconds, and later still if chat or ticket pushes were already waiting.
- Pushes went at web-push's default urgency `normal` with a 4-week life: Android may hold a normal push while the phone dozes, and a phone offline for hours could ring for an emergency long over.

## Done

- `notify.urgent` queue for `emergency.*` kinds (`sendQueueOf`): its own worker, batch 100, polls every 0.5 s, sends 5 at a time (worker pool is 10). Failed SOS push retried after 10 s, not 1 min.
- SOS pushes go out with `urgency: high`, `TTL: 600` (`URGENT_PUSH`, push.ts).
- `apps/server/test/emergency-push-speed.test.ts`: 40 people on site, 20 chat pushes waiting, 250 ms per push call. Before: first SOS push 40 s, last 118 s. After: first 0.3 s, last 2.3 s.

## Unverified

- Real phones (siren, vibration, lock screen) and the demo's own timings: the 23 Dec demo emergency's rows were not read (AWS sign-in on Nimish's Mac had expired).
- Push service time from Mumbai (the test assumes 250 ms per call).

## Next

- The 5-minute sweep re-queues a lost SOS push on the ordinary lane (rare; it is 10 min overdue by then).
- SMS / phone-call fallback for phones that are off, offline, or have push blocked (not built; needs a provider and DLT registration).

## Follow-up: who hears an SOS (coordinator, 23 Dec, against ADR 0185 / Nimish 16 Dec "beeps on everyone's phone")

- An open app now rings for any person while the chain's `everyone` is on (`ringsFor`, safety/view.ts), even if no round counted them as on site. Never the presser, never the board; only the strip when `everyone` is off.
- "On site" for the rounds = seen in the last 10 h OR on `roster_entry` (any level L1-L4) for the shift running now (`roundRecipients`, safety/chain.ts). Before, a phone locked since the last shift got no push at all.
- Backup rounds unchanged (every supervisor/head/admin from round 2, at home too): too many alerts is the safer mistake until the plant says otherwise.
- Still missing: operators are not on the roster and have no shift field, so a locked operator phone is reached only once its app is opened. Needs each operator's shift from the plant (coordinator raising with Nimish).
- ADR 0185 addendum not written: docs/adr is plan-only from a build branch.
