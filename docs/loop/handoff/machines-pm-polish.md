# Handoff: Machines and PM screens, design sweep round 1 (29 Dec)

- Polish only (Nimish 29 Dec 17:57Z: nothing moves, Bhaven already uses these pages). No menu, tab, column, button or step moved.
- Done: tables fill their cards (PM dates, PM analytics, Spares, Spread the load, Specs by model) through `--v2-short-table: 100%`
  on each page's own class; the document head keeps its capitals (Bhaven row 24) and puts Edit beside the title when the company has no
  form number; PM dates and the machine page's next PM dates read day first (`'en'` mapped to `en-GB`); "1 day after", "±1 day";
  Footprint and OEM empty states say why; Energy's empty location map says so in a line; a long backup list on Capacity folds
  after 12 behind "+N more"; Work flow month reads "Dec 2026" and Hours logged has "h"; factory map tiles lose the side stripe
  (point 35); "Move to another day" and dates stay on one line; Compare's scorecard and checkup split the engine's run-together
  strings ("Breakdown frequency · weight 30%", "0.0/10 · 341 breakdowns …", "BD hours · NO DT entries …") in the web only, since
  fixtures/answer-key/compare.json pins the engine text.
- Sent to the shared-parts thread (kit): "3 h 0 min", card inside a card, "Show detail", heat-matrix heading alignment.
- Left: "100.0 %" (space) is pinned by pm-calendar.test.ts and compliance.test.ts, so it needs a plan seed. Energy's location map
  is empty on the Cosmos-size copy although machines have locations: the engine reads `settings.locations`; worth checking on
  Cosmos (behaviour, not polish).
- Checked on the local Cosmos-size copy (195 machines, 111 people) at 1440 and 390 with the page walker; a second reviewer looked
  at every after picture. Unverified: e2e and gallery suites (CI only), 1280 and 1728 pictures not inspected by eye.
- Trap met: loop-guard reads `Screens:` as approved ids from design/approved.json (S03, S04, S14, S15, S18, S21, S31,
  S72, S74 here), not folder names. PM dates, PM analytics and Work flow have no id; leave them off the line.
