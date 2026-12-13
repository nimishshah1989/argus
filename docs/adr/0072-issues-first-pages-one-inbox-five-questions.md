# 0072 — Issues-first pages, one action inbox, a Breakdown explorer and a five-question menu

Date: 13 Dec 2026 · Decided by: Nimish, on the proposal canvas "Argus: issues-first page redesign"
(https://claude.ai/artifact/W48pTr1cJjbYey9vJwsW9x), choosing "Approve all four changes", 13 Dec 2026.
Nimish said yes: 13-Dec-2026 (scope rule, UX-RULES §11 rules 57 and 59).

Numbering: written as ADR 0069; renumbered 0072 on 13 Dec 2026 because 0069 and 0071 (CI on main) and 0070 (insights) merged first. The approved wireframes S01, S03, S09, S10 and S12 still say "ADR 0069"; they mean this ADR (they are left unedited so their approvals stay valid).

## Context

Measured on the gallery's test plant at 1440×900 (`/gallery?view=v2-<screen>`), in screens of 900 px:
MTTR and MTBF 8.4 (7 charts, 8 tables), Problem Analysis 7.2, Manpower 6.5, Category and cell 5.4, BD % and PM 5.3,
Footprint 4.3. (The gallery's Dashboard, 3.6, is the approved demo; the live Dashboard at `/analytics/today` is a needs-now table, 17 figure cards in three groups and several charts, and is the page the Today wireframe replaces.) UX-RULES §2 already asks for the answer first, but most pages are v1 reports laid end to end.

Three causes:

1. Rule 60 ("every table opens with a takeaway") tags every table Risk or Loss, even facts such as the controller mix
   ("Fanuc is 6.3× the average of the others"). When every table warns, the real outliers do not stand out.
2. The same actions are listed three times: Dashboard "Decide today", Action Center "Nudges", Team Focus "Needs an owner".
3. Problem Analysis carries data-cleaning sections (unplaced entries, words not recognised, the keyword list).

## Decision

1. **Page shape, four layers in this order:** the verdict line; "Fix first", at most 3 cards ranked by hours or rupees,
   each with what, how big, why and one action; one chart with switches, the Fix-first items lit and the rest grey;
   "All the numbers", closed by default, holding every v1 table (searchable, sortable, exportable). Layers 1 to 3 fit in
   1.5 screens at 1440×900 and one phone screen.
2. **Warnings only on a breach (amends rule 60):** a tone tag appears only when a figure misses its target or breaks its
   own three-month trend. A peer outlier (at least twice as bad as the plant, by the measure's own direction, decision 6) stays neutral in its table's takeaway and earns a
   Fix-first card, whose tag names the breach. A concentration fact ("3 of 14 make up 51%") prints in grey in the table footer. When nothing
   breaches, "Fix first" is one green line.
3. **One action inbox on Today:** Decide today, Action Center nudges and Team Focus "Needs an owner" become one list,
   ranked by rupees a year. Acknowledged, snoozed and resolved stay as filters. Team load stays on Today as a side card.
4. **Breakdown explorer:** Category and cell, MTTR and MTBF, BD % and PM split and Shift KPIs become one screen with a
   measure switch (BD hours, breakdowns, MTTR, MTBF, BD %, PM %) and a group switch (category, cell, age band, machine,
   shift), ranking or by month. Each month-on-month table pair becomes one heat grid with switches. Every figure stays.
5. **Menu of five questions:** What needs me now (Today) · Why machines stop (explorer, log, Problem Analysis, Why-Why,
   Fix Finder) · Which machines hurt (register worst-first; Age, Footprint, OEM, Energy as lenses; Compare, Cell log) ·
   Is the team coping (load, Manpower, Money) · How the month went (Monthly, Annual, PM calendar, forecast scorecard
   and lab). The Guide and the Data checklist leave the menu for the header (a "?" and a records-to-fix badge).
6. **What counts as a breach for a Fix-first card (Nimish, 13 Dec 2026, "Trend and peers now, targets later"):** a figure
   worse than its own last three months, or at least 2× the plant (or fleet) figure for its peers. Plant targets for
   MTTR, MTBF, BD % and availability join later as plant settings, from Bhavin; until then no card claims a target. The
   table takeaway stays neutral for a peer outlier (rule 60 as amended): the card carries the alarm, not every table.
7. Problem Analysis's unplaced entries, unrecognised words and keyword list move to the Data checklist.

Out of scope: the floor, the desk and the TV board (their flows follow the incumbent app on purpose).

## Contract for other figures (proposed; the plan ticket fixes the exact types in `packages/shared`)

So new engine figures plug into the layers instead of adding sections:

- **Inbox item** (`InboxItem`): `id`, `kind` (decision, nudge, unowned-action, and new kinds such as bounce-back,
  spares-wait, vendor-wait, single-technician, warranty-claim), `tone` (loss, risk, decide, plan), `entities`
  (machines, cells, people, as entity refs), `title`, `why` (one line), `size` (`hoursMonth`, `rupeesYear`, either may be
  null), `action` (`label` and a destination from `destinations.ts`), `owner` (person or null), `status`
  (open, acknowledged, snoozed, resolved), `source` (the figure key). Today ranks by `rupeesYear`, then `hoursMonth`.
- **Page slots** (`PageSlots`): `verdict` (one sentence plus its tone), `fixFirst` (at most 3 `FixCard`: `tag`, `tone`,
  `title`, `size`, `sizeSub`, `why`, `action`, `breach` naming the target or trend it broke), `explore` (the one chart:
  its measures, groups and default), `allNumbers` (titled tables, closed). A figure that has no breach adds nothing to
  `fixFirst`.

## Consequences

- Scope does not shrink (rule 57): every table moves behind "All the numbers" or into the explorer; each screen PR still
  carries its coverage table. Routes of merged screens redirect to the explorer with the matching switches.
- The approved wireframes (`design/approved.json`) for the changed screens are void once redrawn; each new wireframe
  needs `loop approve <id>` by Nimish before frontend code.
- New wireframes (13 Dec): S01 (Today inbox), S09 (Breakdown explorer), S10 (Team, Manpower), S12 (Problem analysis), S03 (Machines). S02 Action Center and S17 Team Focus fold into S01; S07, S08 and S20 fold into S09; their old wireframes stay as the record of what "All the numbers" must hold.
- The analytics screen-order tests (`apps/web/e2e/gallery/analytics-order*.ts`) and `shell-data.ts` sections change in
  plan tickets, not in build branches.
- Fix-first cards need thresholds per measure (target MTTR, MTBF, BD % per cell). The engine computes the cards (rule 29);
  thresholds that do not exist yet become plant settings.
- Not yet checked with a maintenance head or Bhavin in use; the 1.5-screen limit is judgement, not measurement.

## Cost if wrong

Each layer is a layout over figures the engine already sends. Undo per screen by opening "All the numbers" by default and
restoring the old section list in `shell-data.ts`; no data or migration changes.
