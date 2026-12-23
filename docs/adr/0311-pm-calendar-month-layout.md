# 0311 — PM calendar month layout: rows by content, past greyed, today ringed

Date: 23 Dec 2026 · Thread "Set one design rhythm for every page". A routine layout call under Nimish's 23 Dec ask
("oversized stuff ... every aesthetic shift also should be functional"); the chip colours are ADR 0148's addendum and
the PM thread's, not this one.

## Context

- The calendar library sizes a month row from the calendar's width (`aspectRatio` 1.35): 146 px a week on a
  1440 px desk with one 18 px chip in it, so a month needed a scroll and the jobs were small specks in white space.
- Past days and days still ahead looked the same, and today was only a faint tint, so the eye had no starting point.
- The month arrows and Today were navy filled slabs, the look the kit keeps for the one primary action.
- On a phone a day is ~46 px wide: the chip's icon and code did not fit side by side, so every code read "TC…".

## Decision

1. `aspectRatio={2.4}`: a week row is ~82 px on a 1440 px desk and still grows with its jobs; on a phone the rows
   take their content's height.
2. `now` is the plant's today from the server (`initialDate`), and `dayCellClass` marks `v2-cal-past` (greyed
   background, grey date) and `v2-cal-today` (2 px accent ring, bold date). Chips keep their own colours on a past
   day, so a missed PM still shows red.
3. The arrows and Today take the kit's secondary tier colours (ADR 0150) through the theme's button variables, and
   follow ADR 0310's sizes: 32 px with a mouse on a desk, 44 px on touch.
4. The month's name uses the page's title size (`--text-v2-title`).
5. At 560 px or narrower a chip puts its icon above its code, so the whole code shows; the icon still says the stage.

## Consequences

- A wider desk screen gets somewhat taller rows (the library's rule stays width-based); at 1920 px a week is ~115 px.
- `month-calendar.tsx` and `month-skin.css` stay the only files that know the library (ADR 0009 R1/R3); no hashed
  library class is selected.
