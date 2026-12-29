# HANDOFF

## Where this session stopped (29 Dec 2026, thread "Make every search find VC-10 from VC10")

- One forgiving matcher for every search box (ADR 0353): `@uptimo/domain/search` (`searchScore`, `searchMatches`, `searchRank`, `looseText`). VC10 = vc 10 = VC-010 = VC-10; words in any order; one typing mistake in a word of 4+ letters (two from 8); numbers never guessed; exact code first, then codes that start with it.
- Wired into: kit tables (`tablePage`), kit picker (`matchOptions`, every machine/person/code field), close-out code picker, chat list, planner people, breakdown log, widget catalogue, translations, Floor machine search (leading zeros), header search machines + people (read whole, ranked in JS), tickets (number without punctuation/zeros, problem words any order, SQL), spares list (code without punctuation, words any order, SQL).
- New server test `apps/server/test/search-forgiving.test.ts`; domain tests `packages/domain/src/search/match.test.ts`.

## Next

- PR 1236 merged and live on demo + Cosmos (commit 97413ac). Follow-up PR switches the header page list (`ui/v2/palette-match.ts`, protected, seed commit) to the same matcher.
- Settings > Machines tree search (`settings-plant/tree-model.ts`) left to the settings thread, which is rebuilding that page; it should call `searchRank`.
- Typo allowance for ticket problem text would need pg_trgm (new extension, own ADR).
