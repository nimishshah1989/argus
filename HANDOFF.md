# HANDOFF

## Where this session stopped (29 Dec 2026, thread "Review and fix every screen's design")

- Shared polish, round 3 (polish only: nothing moved, renamed or removed):
  - One date style: the machine page (next PM step, Next PM dates, PM plan table), its documents and the PM dates
    results print "05-Jan-2027", with the weekday ("Tue 05-Jan-2027") where the plant plans by the day
    (`plantDay` in ui/v2/format.ts; other languages keep their own format). Short headings ("Tue 5 Jan") unchanged.
  - 24-hour clock in the report, PM dates detail, capacity, Today and the Floor ("19:04", not "07:04 pm").
  - Bar labels and tooltips group thousands and keep two decimals ("2,463%", "1.36%") (option-bars.ts, seed).
  - Annual-report rows with no chips no longer offer an Open that leads nowhere (printed-table.tsx).
  - "Not computed yet" keeps its words and adds when figures appear, for a new company such as Resource before its
    data is in (screen-states.tsx, seed; English + Gujarati).
  - Phone header search shows only its icon when a long title leaves no room (rhythm.css 30).
  - Phone Settings lists wrap long words whole ("No acknowledgement"), never mid-word (rhythm.css 23).

## Next

- Still open from the sweep: worst-first bar order (protected chart files), Waiting pill colour, phone tables as
  cards (layout change: on the Needs Nimish list).
- Layout check on every pull request (ADR 0390, branch claude/layout-check-wip in the sweep thread).
- Whole-app list: /mnt/project-files/design-sweep/LIST.md.
