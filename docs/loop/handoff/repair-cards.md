# Handoff: repair cards (thread "Turn manuals into guided repair help", 2 Jan 2027)

Done: migration 0087 (card columns on `document_chunk`), ADR 0167, pure rules in `packages/domain/src/repair-cards`
(conditions vs steps, signals with sign and value, block reasons, what each role sees per machine), 20 tests.

Next: after PR 1367 merges, the reading job writes a card per alarm row (`cardFromAlarm` + `blockReasons` with the
page's `unsure` codes and the row's `restricted`); a route to set power state, role and hazard and check a card on a
machine; ticket history join. Screens wait for approved real-app pictures. Then the 10-ticket fitter test.

Blocked: nothing. Open with Nimish: who checks cards at Cosmos; can fitters open the Fanuc diagnosis screen.
