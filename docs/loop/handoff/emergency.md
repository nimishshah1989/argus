# Handoff: the emergency button (thread "Build the emergency red button", 16 Dec 2026)

Spec: ADR 0185 and wireframe `design/wireframes/S73-emergency.html`. Nimish, 16 Dec 05:23Z: every phone on site beeps.

## Done (PR 1010, server)

- Migration 0095 (`emergency`, dated table; erasure scrub of the close note), capabilities `emergency.raise/respond/close/settings`.
- `apps/server/src/modules/safety/`: ten routes under `/api/v1/emergencies` and `/api/v1/settings/emergency`;
  round 1 at once (`notify`, kind `emergency.raised`), job `emergency.round` every `repeatSeconds` until an answer or
  `maxRounds`; chain in setting `emergency.chain` (`everyone` on by default).
- Service worker: an emergency push stays on screen (`requireInteraction`), vibrates long, opens `/emergency`.
- Tests: `apps/server/test/emergency.test.ts` (16).

## Done (PR 1011, screens; draft until S73 is re-approved)

- `apps/web/src/screens/v2/emergency/`: `Watch.tsx` (mounted in `App.tsx`; polls `/active` every 5 s; full-screen
  alert + siren/vibration for an alerted person until "I'm going" or "Seen"; red board; red strip for everyone else;
  SOS button, top left on the floor, bottom right on a machine page), `RaiseView.tsx` (`/emergency` hold 3 s;
  `/emergency/alert` is where a push tap lands, never with a hold button), `LogView.tsx` + `DetailView.tsx`
  (`/analytics/emergencies/:id?`, Today tab for `emergency.close`), `ChainView.tsx` (on the Emergencies page for
  `emergency.settings`: Settings stays admin/head only per holdout settings-edges).
- Seed commit extends the Today tab lists in `menu-questions.test.ts` and `question-tabs.test.ts`.

## Next

- After Nimish re-approves S73: seed commit adding the `design/approved.json` line (sha256 first 16 of the wireframe),
  move `Plan-base:`, mark ready, merge when green, tell the coordinator (brochure "coming soon").
- Gujarati sweep for `emergency.*` (only the tab word and the trilingual floor words are Gujarati now).
- Follow-up, not built: SMS plus phone call through a provider (needs an account and DLT registration in India).

## Unverified

- Real phones: push wording and vibration on Android and iPhone, alarm audio autoplay rules on the floor phones.
