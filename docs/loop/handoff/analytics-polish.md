# Handoff: polish the analytics and report screens (29 Dec 2026)

Thread "Polish the analytics and report screens" (design sweep, Nimish 29 Dec: polish only, nothing moves).
Checklist and walker: /mnt/project-files/design-sweep/CHECKLIST.md and WALKER.md. Before pictures:
/mnt/project-files/design-sweep/analytics/before/.

## Round 1 (PR 1254, merged 29 Dec 19:10Z)

- Chart sub-line left out when it only repeats the chart's title ("MTTR by category" under "MTTR by category").
- Dashboard number cards: the grey line under the value no longer repeats the card's title.
- Annual report: the closed list under the five costliest machines reads "The other 10 of the top 15: 1,169.0 h
  together; all 15 make 40.8% of the year" (was "... of the year by the last", hours ungrouped).
- Monthly report calendar: a one-day week row is "1", not "1–1"; whole hours print 13.0 beside 10.3.
  The closed rest of a table reads "Show all rows (1 more)" (was "and 1 more rows").
- Fix-first cards: "2,492.1 breakdown hours" (was 2492.05). Problem Analysis: "Breakdowns studied: 2,459".
- "What the records also show": counts grouped (1,967; 6,323); with no failure mode or cause on record the line says
  only how many breakdowns carry codes (was "Most often —, caused by —").

## Round 2 (PR 1258, merged 29 Dec 20:21Z)

- Annual report: the Worst month pill picks the worst month of the report's own year (it named Sep 25 while the
  summary said October); bar hours print grouped with one decimal; the machines-added legend reads "Fewer added /
  More added" and is hidden when nothing was added.
- Printed tables (screen and PDF): bare counts of 4+ digits are grouped (1,585) except under year, code, no. or id
  headings; a column that is empty in every row is not treated as numbers, so its heading sits left.
- PDF: tables of 14 rows or fewer are kept whole on one page instead of leaving a heading or two rows behind.
- Chart sub-line is also left out when its words are only the title's plus a unit ("BD % and PM % by cell"), or
  when it only lists the series the legend already names (Forecast Lab).
- Today: on the averages row the shorter heading sits on its tiles; "From 2,463 breakdowns".
- Inbox bounce-back titles: "the same day as its fix" for 0 days, "1 day" singular.
- Annual report PM bars: "1 entry", not "1 entries"; the Worst month pill also works for a plant's first year (labels with no year).

## Round 3 (PR 1267, merged 29 Dec 20:48Z)

- Why-Why: the status tag reads "Not started", like the filter beside it (the engine's word and the Excel unchanged).
- Compare: the source line no longer names the old product ("source: the breakdown log").
- Left on purpose (tests pin them and the gain is small): the nudge colon after a machine chip, Team Focus hours with
  two decimals, figure tiles printed as the engine prints them ("2459"), engine dates as dd-mm-yyyy.

## Round 4 (PR 1270, merged 29 Dec 21:12Z)

- My dashboard: the default card titled "The year, month by month" drew the annual report's by-cell bars (the
  catalogue's chart shape reads table 3). A card drawn from any table but the month table now says which: "The year,
  by cell". Only the title changes; the bars, data and layout are the same.

## Round 5 (PR 1274, merged 29 Dec 21:43Z)

- Today drill pages: counts in sentences grouped ("2,942 ÷ 362", "of 2,464", "141 of 174"); the Breakdowns and
  Downtime drills print total hours with one decimal (6,651.8, as Today does).
- Breakdown log: the total tiles read "2,942" and "6,652 h".
- Manpower, PM insight: "break down 1.2 times in 30 days" (was 1.166), and with no machine on mostly late PM the line
  says so instead of "break down — times".
- Money Matters: the value-of-one-hour tile no longer says "full value counted" over "full throughput counted".
- Guide: no code names (prodHrsPerDay, asOfYear, "M5 importer"); the "— bucket" reads the "No cell" row.
- Park: dropped the internal "(row 88)" and "the code is kept".

## Round 6 (PR 1277, merged 29 Dec 22:14Z)

- Fix Finder: the Last seen tile prints 06-Nov-2026 like the tables and the verdict line (was 06-11-2026, which the
  tile's tabular figures spread out). The seed moves fix-finder.test to the new date.
- Forecast Lab: the outlier line names its measure ("Actual hours: Jun 26 has 660.4, 2.5× the average of the others"),
  so the figure in brackets can't be read as the average.

## Round 7 (PR 1281, merged 29 Dec 22:52Z, seed plan/analytics-polish-r7-seed), from the third walk

- The outlier line on every v2 screen reads "Shift C: 40 h, 4.0× the average of the others." It used to read "...the
  average of the others (40 h)", which made the value look like the average (Checklist "(210)", BD % and PM split,
  Money Matters, Bottleneck). The seed moves insight.test and shift-kpis/insight.test to the new words.
- Today drills: total hours rounded in hundredths first, so the Breakdowns drill prints 6,651.8 like Today (a float sum
  printed 6,651.7); the Repair and Response "how it is calculated" note groups its count ("2,464 in all").
- Manpower: the Team Members Tracked yardstick reads "59% of the 56 are on the team" (was "59% of 56" under 56).
- Left: "Spare cost is blank on 3514 breakdowns" and "atc" on Team Focus and Action Center are engine text pinned by
  fixtures/answer-key/team-focus.json; "8.13 /day" comes from the kit's meaning units (ui/meaning).

## Round 8 (PR 1285, merged 29 Dec 23:17Z)

- Today, Response and repair cards: the second line starts a sentence of its own ("Minutes from a breakdown being
  reported to work starting", "Hands-on minutes per breakdown"), so it no longer reads as a loose half of the line above.
- Monthly and Annual report: when the longest breakdown is a near tie with the next, the line says "about as long as the
  next longest" instead of "1.0× the next longest".

## Round 9 (PR 1288, merged 29 Dec 23:44Z, seed plan/analytics-polish-r9-seed)

- Guide: the ~50 "Open this figure — <name>" links lost their space after the dash, because `.v2-link` is inline-flex
  and drops a space standing alone between two children. The dash now sits between no-break spaces, which inline-flex keeps; the figure name stays in its own span. The seed adds
  the Guide's scope record (docs/design/v2/scope/guide.md), which it never had.

## Round 10 (this PR): the per-machine drill's sum line

- Today > BD hours per machine printed "total downtime 5,521.8 hrs ÷ 141 CNC machines = 47.18", which doesn't add up.
  47.18 is every machine's downtime (6,651.8 h, compressors, DG sets, lathes and the rest included) ÷ the CNC machines,
  as Bhavin's old dashboard counts it (answer key: "Total downtime ÷ CNC machines", 3,060.1 ÷ 126 = 24.29). The
  5,521.8 was the CNC rows' own total. The note now prints 6,651.8 (average × machines) and names the CNC rows' 5,521.8
  apart. No figure changes. Whether the average should be CNC-only (39.16) is Bhaven's call, raised via the coordinator.

## Fourth walk (main bd5d2c1, 30 Dec ~05:00 IST): 14 of 37 pass

Per-page lines are in /mnt/project-files/design-sweep/LIST.md (Analytics and reports). What still fails is mostly kit
(EngineTable "1585", tables wider than their card under the pinned button, header name cut on drill pages, empty
commentary rows, chart-label decimals), engine text pinned by answer keys ("3514", "atc", "EE/MM/LBLB"), or test pins
(Manpower tile "2459", Team Focus 2-decimal hours). Figures fault to report: Today per-machine drill formula
"5,521.8 ÷ 141 = 47.18" does not add up.

## Handed to the shared-parts thread (kit)

Worst-first horizontal bars drawn bottom-up (explorer ranking, Money Matters, Bottleneck), bar labels ungrouped,
KPI tile value pushed down by a two-line title, sticky action column hiding the last column, ShowDetail summary as loose
grey text.

## Next

- Engine-printed text (needs a plan seed for pinned tests): tile values "2459" ungrouped (Manpower), action centre dates
  "25-12-2026", "1 days after", Fix Finder "28-12-2026".
- Action Center: the colon after a nudge's leading machine chip ("TC-51 : 36.5 hrs") needs a seed: e2e
  analytics-action-center.spec.ts finds rows by "VC-3: repairs take ...".

## Round 11 (30 Dec): flaky breakdown-pages gallery tests

The axe and phone tests in apps/web/e2e/gallery/analytics-breakdown-pages.spec.ts failed about 1 run in 8 on gallery
shard 1/4 ("element(s) not found" on the first ready chart). Not a slower page: code from 29 Dec afternoon (e58a635)
fails the same way locally (5 of 39). Timing probe on the dev server: goto 2.2 s, first chart drawn 2.0 s later, ready
1-2 s after that, so one 5 s wait was too tight. Seed plan/analytics-polish-r11-seed: helper `firstChartReady` waits
for the chart to be drawn, then for it to turn ready, then the old check that the first ready chart is visible.
65 of 65 local runs pass (4 workers, repeat 5).

## Round 12 (30 Dec): annual report costliest-machine shares

Re-walk after the shared fixes (d42b4a3): the "Where the downtime comes from" bars on the Annual report are the
screen's own CSS bars (annual-report/charts.tsx), not the kit chart, so shared polish 10 did not reach them; they
printed "6.9%" beside "14%". Each share and the tail's running share now print with one decimal. Seed
plan/analytics-polish-r12-seed adds the scope row. view.test pins "10.1%", "25.1%", "54.8%", which are unchanged.

## Round 13 (30 Dec): drill dates and the Top 50% column

Per the shared thread: the drills printed their own dates as "28-12-2026" while every report prints "18-Nov-2026".
today-drill/shape.ts `dateCell` and the drill notes and KPI sub-lines now go through ui/v2/format.ts `plantDay`; the
Excel sheets keep `dmy` (the file's own format). The "Top 50%" column sorted by 1/0, so the kit read it as numeric and
never hugged it (about 500 px for "Yes"); it now sorts by its text. No test pins either (2,300 v2 unit tests pass).
