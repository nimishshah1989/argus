# 0353 — One forgiving search for every search box

Date: 29 Dec 2026 · Thread "Make every search find VC-10 from VC10". Nimish (29 Dec 10:24Z): "right now the search is not even fuzzy… if someone just searches VC10, it does not identify. Ideally, our search experience across the board should be much better the way it is there on the top."

## What was wrong

The header search already read a code without its dash ("vc32" found VC-32). Every other box had its own rule: the kit tables ignored dashes and leading zeros (PR 1215), but the pickers (machine, person, code fields), the chat list, the planner's people, the breakdown log, the widget catalogue, translations and the spares list matched the text exactly as typed. "VC10" found nothing in a picker. No box allowed words in another order or a typing mistake.

## Decision

1. **One matcher** in `@uptimo/domain/search` (`searchScore`, `searchMatches`, `searchRank`, `looseText`), used by the server and the screens. No box keeps its own rule.
2. **A code is found however it is typed.** Spaces, dashes, dots, slashes and leading zeros in a number don't count: VC10, vc 10, VC-010 and VC-10 are the same.
3. **Words in any order.** "press hydraulic" finds "Hydraulic press". A number typed on its own must be a whole number in the row ("cell 4" is not "Nexus 4000").
4. **A small typing mistake is forgiven** in a word of four letters or more: one letter added, dropped, swapped or wrong; two in a word of eight or more. Nothing with a digit is guessed at, so "VC12" never finds VC-11.
5. **Best match first:** the code or name that is the text, then the ones that start with it, then the ones that hold it, then a match in another field, then every word found, then a match with a typing mistake. "VC1" shows VC-01 before VC-10 to VC-19. Equal matches keep the list's own order (a table's sort, codes shortest first).
6. **Server searches:** machines and people (hundreds per plant) are read whole and ranked by the same matcher. Tickets (thousands) and spares (the stock file) stay in SQL: the number or code matched without punctuation or leading zeros, and every typed word anywhere in the text, in any order; no typing-mistake allowance there.

## Not done

- The header's list of app pages (`palette-match.ts`) is a protected kit file; it still matches page names as typed. The machines, tickets and people in the header already use the matcher.
- The Settings > Machines tree search is being rebuilt by the settings thread; it moves to the shared matcher there.
- The Fix Finder (similar breakdowns) is a different search by meaning and is unchanged.

## Consequences

- `matchOptions` in the kit picker now ranks, so a pinned test that expected "vc-1" to skip VC-01 changed: VC-01 now comes first.
- A plant with tens of thousands of machines or people would want the ranking in SQL; at Cosmos size (about 150 machines, 110 people) reading the list is a few milliseconds.
