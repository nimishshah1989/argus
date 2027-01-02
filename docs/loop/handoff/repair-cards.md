# Handoff: repair cards (thread "Turn manuals into guided repair help", 2 Jan 2027)

Done: PR 1369 merged (migration 0087, ADR 0167, rules in `packages/domain/src/repair-cards`). This PR writes a card
on every alarm row that `alarmParts` can split, whenever a manual's rows are cut (`storeReading` on first reading,
`replaceChunks` on a recut), blocked by `blockReasons` (row withheld, a code on its page unsure, a guard switched off). A card a person checked keeps its checks when its words and signals are
unchanged; a blocked card is never checked. Card groups now also read alarmParts' "(80-tool magazine)" prefix, so those
steps stay steps.

Also: a garbled title-only alarm row (no cause, no steps, word share under 0.45) gets no card.

Check route (this PR): `GET /api/v1/manual-cards/:id` and `PUT /api/v1/manual-cards/:id/check` (manuals.manage), in
`apps/server/src/modules/ai/manuals/card-routes.ts`; contracts in `packages/shared/src/repair-cards.ts`.

Next: Cosmos has 141 cards since the 09:05Z re-cut; the reader fixes for unsure alarm numbers and steps across a page
break come from the Ask the manual thread, then another re-cut. Ticket history join. Screens
wait for approved real-app pictures. Then the 10-ticket fitter test.

Unverified here: the DB test in `manual-library.test.ts` (no Docker in this sandbox; CI runs it).

Blocked: nothing. Open with Nimish: who checks cards at Cosmos; can fitters open the Fanuc diagnosis screen.
