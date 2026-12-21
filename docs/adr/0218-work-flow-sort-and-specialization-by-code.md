# 0218 — Work flow sorts by hours logged; Specialization by fault code

Date: 21 Dec 2026 · Thread "Rebuild the Desk per Bhaven's review" (batch 10, Team). Bhaven's review notes (19 Dec),
rows 69 and 72. Nimish, 21 Dec 01:58Z: "take care of the rest 2 points - 69 and 72 and finish them", answering the two
items ADRs 0211 and 0204 left for him.

## Decision

1. **Row 69, Work flow Sort.** The old page's "Sort: Name / Hours logged" is built. Name (the default) keeps the
   server's name order; Hours logged puts the most hours first, a tie in name order. It orders the people grid (Who
   was engaged) and the Workload table, as the old page did. It sits on the Who was engaged panel; one person's own
   work flow has one row, so no Sort there. This lifts ADR 0110 §4 ("nothing ranks people") for this one choice, at
   Nimish's word; the default stays name order, so nobody is ranked unless a supervisor asks.
2. **Row 72, Specialization "By Fault Code".** The A4 engine adds one table, `Specialization — By Fault Code`, last on
   the page (so every earlier table keeps its place for the dashboard cards). It is the old page's `codeMatrix`: one
   column per fault code any non-PM breakdown carries (trimmed, sorted), the team in Settings order, a cell counting
   that person's CNC breakdowns (Done By) of that code, a dash for none. The Manpower page draws it behind the
   Specialization toggle's "By Fault Code"; a reply without it still says "Not computed yet".
3. **The answer key.** Bhavin's page opened on "By Category", so the frozen key holds no code table. The key tests now
   compare the page with the code table set aside, and hold the code table against the workbook itself (derived in
   the test) and against the key's done counts. Nothing in the key file changed.

## Not built here

- The old switch to count stretches over 4 h in full (ADR 0211) is still not built.
