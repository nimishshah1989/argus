# Handoff: Compare one row (PR 1179)

## Done

- Domain `comparePair` page result has `kinds` (every type with a compare machine, codes worst health first).
- Route sends `kinds` only with header `x-uptimo-compare-kinds: 1` (KINDS_OK_HEADER); old strict apps unaffected.
- Web: `screens/v2/compare/picker.tsx` (type field + chips + searchable add), `compareKindsQuery` in live.ts, `?a=` alone starts the picker.
- Scope doc compare.md rows updated.

## Unverified

- Real phones. Cosmos data (checked on a local copy with 132 CNC added).

## Next

- "Two or more" machines needs engine work (compare is two machines only).
- A "Compare" link on the machine page (S31) could open `?screen=compare&a=<code>`.
