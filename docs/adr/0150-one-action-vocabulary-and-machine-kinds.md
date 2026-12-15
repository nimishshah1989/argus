# 0150 — One action vocabulary and a kind for every machine

Date: 15 Dec 2026 · Decided by: Nimish (project thread, 15 Dec 12:02Z: "all this should be proper standardized colour buttons - key actionables and consistent elements like these; also we should have a machine icon type/colour coding for different kinds of machines")

## Context

Staging showed the same actions four ways. On the Monthly report, "Download PDF" and "Export the whole data set (Excel)" were underlined links, "Show the rows behind" was a white outline button beside them, and "Why?" was a pill. On other pages Download Excel sat under the tables, above a table, mid-page or inside a closed "All the numbers". Every machine chip wore the same grey gear, so a turning centre and an air compressor looked alike. The day-by-day calendar printed "23 · 137.3", where the day and the hours have the same weight.

## Decision

1. **Three button tiers, one meaning each** (`button.tsx`, `v2.css`):
   - `primary`: the one thing a card or step is for. Filled accent. One per card.
   - `secondary`: a key action that opens or takes something away (the rows behind a figure, See the machines, Download PDF, Download Excel). Action ink on the action tint (`--color-v2-action`, `-tint`, `-line`) with its icon (`list`, `reports`, `sheet`).
   - `tertiary`: a quiet helper (Show the numbers, More). Action ink, no box until hovered.
   - `ghost` stays the neutral Cancel and Back. Underlined text is only for a link inside a sentence. "Why?" takes the action tint as well.
     Action colours are the brand accent family. No new meaning hue is spent, because red, green, amber, blue and purple already mean loss, gain, risk, planned and decision.
2. **One page action slot** (`PageActions` in `button.tsx`): the first row of a report-like page. Context such as the period is on the left. On the right, always in this order: the rows behind the page, then its downloads. Every v2 page whose actions apply to the whole page puts them there. Actions for one card (a chart's rows behind) stay at that card's title, small. This thread owns the slot. The shared table pass (PR 990) does not move downloads.
3. **Machine kinds** (`segment.ts` `machineKind`, `icons.tsx`, `entity-chip.css`, `tokens.css` `--color-v2-kind-*`): turning, VMC, HMC, grinding, conventional, process, utility, DG, robot and other. The kind is read from the register category first (all 39 categories in the plant's register map, as the tests show), then from the segment, then from common code letters (TC, VC, HMC, VTL, GRD, DG...). A CNC machine that none of these name is `other`, the plain gear, and never a guess.
   - **The icon carries the kind.** Each kind has its own outline, so the kind reads without colour (colour-blind safe).
   - **Colour backs it up.** Nine muted hues are kept apart from the five meaning colours. Each reads at 4.5:1 on the panel and 3:1 on its own tint, in light and dark (`machine-kind.test.ts`). The chip is the kind's tint with the code in ink. Segment colours move to their family's kind colour. The old process green and DG amber were the gain and risk colours.
   - Nine hues next to five meaning colours cannot all be far apart. The nearest pairs (turning and gain, VMC and planned) sit about 10 OKLab units apart. That is why the icon, not the colour, is the identity.
4. **Calendar cells** (`HeatCell.corner`): the hours are the bold figure and the day is small in the corner.

## Consequences

- `UTILITY_WORDS` names utility categories only to choose an icon. Hiding and counting stay with the group's flag (`tools/no-utility-guess.test.ts`), so the list is one word per entry and never an alternation.
- Chips built from a code alone (rows-behind tables, compare) get their kind from the code's letters. Where a screen knows the category, it passes `category`.
- Existing tests that pinned the old chip markup and the Data checklist's drill position were changed on the plan seed.
