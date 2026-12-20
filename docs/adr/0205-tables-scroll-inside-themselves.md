# 0205 — Tables scroll inside themselves, no page buttons

Date: 20 Dec 2026 · Thread "Fix everything in Bhaven's review notes". Bhaven's review notes (19 Dec), row 33: "No Next
and Previous page buttons on any table. Every table has its own internal scroll: the mouse wheel scrolls inside the
table and the rows keep going down, with a small scroll bar at the side. This applies to every table now and to all
tables built in future." Nimish asked for the whole review to be built (20 Dec) and said yes to plan/ seed branches and
merging each batch once green (13:57Z). Supersedes the "10 rows by default, then pagination" half of UX rule 14
(ADR 0036 R13 keeps its other half: a table under 10 rows has no search and no count).

## Decision

1. **One scroll per table.** `.v2-table-scroll` (kit `table.css`) is at most `min(70vh, 640px)` tall and scrolls on
   both axes with a thin scroll bar; the header row sticks to the table's own top edge. A short table is only as tall
   as its rows. Because the rule lives in the kit wrapper, every table on `DataTable`, `PagedTable`, `CrudPage` and
   the domain tables gets it, and so does any table built later on the kit.
2. **Client tables** (`DataTable`) draw every row the screen gave them (`tablePage` with an unbounded size). The
   worst-first fold (ticket 620) still folds an untouched table's tail. Under the rows: a count line ("Rows: 126",
   Indian digit grouping) and the table's `more` (e.g. "Older changes"), which no longer waits for a last page.
3. **Server tables** (`PagedTable`) still ask the server one page at a time (UX rule 14: 1,000+ rows are never
   painted from one reply), but keep every page already read and draw them in order. When the reader nears the end of
   the rows held, a marker under them (IntersectionObserver) asks for the next page; a "Show more rows" button does the
   same from the keyboard. A new search, chip, select or sort asks for page 1, which starts the list again.
4. **Wording.** `v2m.showing`, `v2p.showing`, `v2tf.showing` say "Rows: {total}"; `v2p.page` ("Page {page}") is
   replaced by `v2p.more` ("Show more rows"). Previous and Next are gone from every table.

## Consequences

- A client table draws its first 50 rows and "Show more rows" draws the next 50, so a long table never paints all its
  rows at once. Every client table today holds at most the plant's machines or a figure's rows behind it.
- Tests that counted ten rows or "1–10 of N" now count every row and "Rows: N"; a scroll replaces a Next click.
