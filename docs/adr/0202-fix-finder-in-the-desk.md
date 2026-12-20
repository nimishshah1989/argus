# 0202 — Fix Finder in the Desk, built for a phone

Date: 20 Dec 2026 · Thread "Rebuild the Desk per Bhaven's review". Bhaven's review notes (19 Dec), row 86: the Fix
Finder leaves the Breakdowns menu and goes into the Desk, mobile first. Nimish asked for the whole review to be built
(20 Dec 13:45Z) and said yes to plan/ seed branches and merging each batch once green (13:57Z).

## Decision

1. **Where.** A Desk page `/desk/fix`, opened from a "Find a fix" button on a breakdown or support call that is open,
   being worked or waiting (beside "Send on WhatsApp"), with the machine and the problem filled in
   (`?machine=<id>&q=<words>`). Anyone who works tickets (`tickets.work`) may use it. The Breakdowns menu entry goes
   in the Desk batch that rebuilds the menu (rows 73–79), because that file is shared with another thread.
2. **What it shows.** One big search box (16 px or more so a phone does not zoom), a machine list, Search, then cards:
   machine, date, match, the problem, what was done, spares, who and the repair time. This machine's past fixes first,
   then machines of the same type (the machine's category), then the rest of the plant. A card opens its breakdown.
   A machine with no words lists that machine's own breakdowns, newest first.
3. **One score.** `searchFixes` in `packages/domain/src/analytics/fix-finder.ts` reuses the Fix Finder figure's index
   and score (stems, synonyms, typos, rarity, the problem group) for any words, so the Desk and the analytics page
   never disagree. At most 40 cases.
4. **Route.** `GET /api/v1/analytics/fix-search?q=&machineId=`, one whole-plant load per request like Compare; reply
   `fixSearchReplySchema` (`packages/shared/src/fix-search.ts`).

## Not built yet (proposed to Bhaven first)

Voice search, "Use this fix" into the close report, "This fixed it" feedback and keeping results for offline use are
in the Desk proposal doc and wait for Bhaven's answer.
