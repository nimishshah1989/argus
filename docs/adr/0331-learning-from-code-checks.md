# 0331 — The part and fault reader learns from people's checks

Date: 24 Dec 2026 · Thread "Build part and fault codes". Nimish, 24 Dec: "there should be some colour coding, and a way for the system to keep learning from human validations"; then "ensure that the colour coding and learning loop as you described is built and tested".

## Context

ADR 0330's reader is a fixed word list. A technician confirms or corrects its suggestions at close-out, and from 0330 point 8 each check keeps both halves (`code_suggested` beside the person's codes). Nothing yet turns those checks into a better reader, and nothing shows the plant how often the reader is right.

## Decision

1. **Drafts, not silent learning.** The app works out draft word rules from the checks each time someone looks: for one kind of code (where on the machine, part, what went wrong, what was done), a word or two-word phrase from the report's words, and the code people chose.
   - Evidence: a **correction** (the person's code differs from the suggestion) counts 1; a **miss** (the reader left it blank, the person filled it) counts 1; an **agreement** with a different code counts ½ against, because "Looks right" can be tapped without reading.
   - A draft needs at least 3 corrections or misses, from at least 2 different people, and at least 80% of the weighted evidence for that word must point to the same code. One wrong tap, or one person's habit, never makes a draft.
   - Words already in the starting lists for that code, short words (under 3 letters) and common filler words are never drafted.
2. **Tested before anyone decides.** Each draft is replayed on every checked breakdown whose words contain it: how many it would have fixed (the person chose its code, the reader had not), how many it would have broken (the reader had it right, the rule would change it), and how many it was tried on. A draft that breaks more than it fixes is not shown.
3. **A named person approves.** Only a personal login (not a shared phone) that may change the plant's lists (`settings.lists`) approves or rejects a draft. The decision is stored (`fault_code_rule`, migration 0141) with who, when, and the figures they saw. A rejected draft is never offered again.
4. **Approved words come first.** The reader checks the plant's approved words before its own lists, and a code from an approved word counts as sure. Every close-out from then on uses them: the close form fetches them (`GET /api/v1/fault-codes/rules`) and the server reads with them. Old records the app already read keep their codes until the next reader version (`FAULT_READER_VERSION`), when `pnpm codes:read` re-reads them with the plant's words; that command stays a dry run until someone applies it, and on Cosmos it runs only with Nimish's own yes.
5. **Accuracy from the plant's own checks.** For each field and month: checks, agreed, corrected, missed. "Right first time" is agreed ÷ (agreed + corrected + missed). Blank on both sides counts as neither. This replaces Claude's hand-labelled figures in ADR 0330 as checks build up.
6. **Colour on the close-out card** (ADR 0330 point 7) uses one kit status group, `codes`: green a person checked it, blue the app is sure but nobody checked, amber only a suggestion, grey blank, each with its icon and word.
7. **No AI, nothing leaves the plant.** The drafts are counting over the plant's own words; an AI pass still needs the plant's consent and must stay in India (ADR 0330 point 3).

## Consequences

- A plant with few checks sees no drafts for a while; that is the point. Bhaven's marked 40-row sheet can be loaded as the first checks once it is back (a later change).
- A rule can be withdrawn only by rejecting it later (a new decision on the same word and code); removing a row by hand needs a database change.
- The learning page is a new screen; Nimish sees it before it goes live.
