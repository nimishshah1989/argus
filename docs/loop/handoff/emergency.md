# Handoff: the emergency button (thread "Build the emergency red button", 16 Dec 2026)

Spec: ADR 0185 and wireframe `design/wireframes/S73-emergency.html`. Nimish, 16 Dec 05:23Z: every phone on site beeps.

## Done (PR 1010, server)

- Migration 0095 (`emergency`, dated table; erasure scrub of the close note), capabilities `emergency.raise/respond/close/settings`.
- `apps/server/src/modules/safety/`: ten routes under `/api/v1/emergencies` and `/api/v1/settings/emergency`;
  round 1 at once (`notify`, kind `emergency.raised`), job `emergency.round` every `repeatSeconds` until an answer or
  `maxRounds`; chain in setting `emergency.chain` (`everyone` on by default).
- Service worker: an emergency push stays on screen (`requireInteraction`), vibrates long, opens `/emergency`.
- Tests: `apps/server/test/emergency.test.ts` (16).

## Next

- Screens (PR 2): SOS button on floor screens and the machine page, hold 3 s, kind picker, full-screen alert with a
  repeating alarm tone on every open page, red wall board, log and full page per emergency, chain settings. Waits on
  Nimish's approval of the redrawn S73 (the first approval was voided by his own change and fake sample names).
- Follow-up, not built: SMS plus phone call through a provider (needs an account and DLT registration in India).

## Unverified

- Real phones: push wording and vibration on Android and iPhone, alarm audio autoplay rules on the floor phones.
