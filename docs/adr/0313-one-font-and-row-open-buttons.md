# 0313 — One font for every word, number and code; a row's open button is a real button at the right edge

Date: 23 Dec 2026 · Thread "Set one design rhythm for every page", after Nimish's 23 Dec note on PM dates ("the open
button is not a proper open button", "the table looks incomplete, white space on the right", "the font looks
different" in Open and the Breakdowns Problem column). Refines ADR 0150 (button tiers) and ADR 0310 (rhythm).

## Context

A measure of every page (80 routes, desk and phone) found:

- Three families in one table row: words in Inter, numbers in Geist (`--font-v2-num`), machine codes in Geist Mono
  (`--font-v2-mono`). The Breakdowns row is Inter 14/400 for Problem beside Geist 14/600 numbers and Geist Mono 12/400
  codes; that mix is what reads as "a different font". The emergency page had no family at all (system font).
- Row actions: kit tables drew a bare chevron at 35% until hover; PM dates drew the word "Open" as plain text; the PM
  date page drew "Open the job ..." as a text link.
- Width: the 1162 rule (a table with no free-text column hugs its content) left PM dates at 766 of 1216 px. Thirteen
  wide tables (Breakdown log, Machines register, reports) scroll sideways, which pushed the open button out of view.

## Decision

1. One family. `--font-v2-num` and `--font-v2-mono` both point at `--font-v2-text` (Inter). Numbers keep tabular
   figures; codes and ticket refs keep Inter's own spacing (tabular figures pad "TC-12" apart) at weight 500. Every
   control inherits the page's family. The Geist files stay in `ui/v2/fonts` unused (a browser fetches a face only
   when text uses it); removing them is a cleanup for later.
2. A row's open button (`RowOpenButton`, ui/v2/table-parts.tsx) is a small secondary button: the table's word
   ("Open") and an arrow, always at full strength, in the last column. Its column is pinned to the card's right edge,
   so a wide table that scrolls keeps it in view. On a phone the word folds away and the bordered arrow stays. Its
   accessible name stays "Open <row>". PM dates uses it; "Open the job" on a PM date is a small secondary button.
3. A table fills its card. Only a table of three columns or fewer hugs its content (card hugging it), so a short
   name-and-number table never spreads its two columns apart.

## Consequences

- `language.test.ts` pins one family. LANGUAGE.md's Type line changes with it.
- Same seed (one yes for protected kit lines): the rows-behind cell chip read "Cell Cell A" when a stored cell name
  already said "Cell"; it now uses `bareCell` as PM dates and Settings do. The chip id stays the stored name.
