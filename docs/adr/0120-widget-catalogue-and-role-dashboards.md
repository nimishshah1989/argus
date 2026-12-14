# 0120 — Dashboards are built from a catalogue of what Argus already computes

Date: 14 Dec 2026 · Thread "Let people build their dashboards" (T8), from Nimish's asks of 14 Dec ("how to create customized dashboards where one can even create their own views from a selection of capabilities available", "global clients can appreciate this") and Bhavin at 40:26 of the 14 Dec call ("dashboard cards as widgets, so the dashboard is set per person").

## Context

- Argus computes about 55 figures (`FIGURES`), 13 insights and the live board's numbers of the day. Each has one definition, one drill and one page that explains it.
- Bhavin's tool lets a person arrange cards, and saves the arrangement in one browser.
- The deep plan (https://claude.ai/artifact/Cr4es5WXMa4yXys9JHtsHF, "Dashboards people build themselves") rejects an embedded BI tool: it would sit outside the company wall, the kit and the Gujarati interface, and would let two people define "downtime" two ways.
- Migration 0017 (ADR 0082) already gives the table: `dashboard`, with its cards in `dashboard.items`.

## Decision

1. **One catalogue, in code.** `packages/domain/src/widgets/` registers every figure, every insight and the six live-board numbers exactly once as a widget: a key, where its number comes from, the shapes it can be drawn in, the filters a card may set, who may see it, the page its door opens, and a note on what the plant must have recorded for it to say anything. Its name and the question it answers are in the i18n catalogue (`wdg.t.<key>`, `wdg.q.<key>`).
2. **A widget computes nothing.** A card draws what the engine already answered for the figure. A filter only picks a part of that answer (which measure, which table, which row, how many rows) or asks the engine for a span of years the way the pages do (ADR 0063). No figure's maths changes, and none is added.
3. **Six kinds, one renderer each:** number, trend, ranked list, table, chart, and finding (an insight's one-sentence verdict, which is none of the other five). Each kind has a smallest size on a grid of 12 columns.
4. **Who may see a card is derived, not listed by hand.** A figure or insight is open to the roles `canAnalytics` admits; a money figure to those `canMoney` also admits; a live-board number to every role that sees the live board without a plant switch. The server filters every dashboard it sends by the reader's role, whoever owns it, and tells the reader how many cards were left out. It refuses to save a card its writer may not see.
5. **Six role dashboards, as data** (`DEFAULT_DASHBOARDS`): technician, supervisor, maintenance head, plant head, admin and the TV. The technician and the TV get the live-board numbers only, because they read no figures (DOMAIN section 3); that rule is not changed here. The operator gets none, also in a plant that shows the live board to the floor: the floor phone is the report form and the live board, and that is all it is. An admin's saved dashboard for a role replaces the code default for that plant; without one, the code default is served and no row is seeded.
6. **Every card has a door.** A widget's home is an analytics screen or the live board, and a test fails a widget whose home does not exist. The issues-first page shape (ADR 0072: verdict, Fix first, one chart, all the numbers) is unchanged: a dashboard is where a person starts, and the door leads into the same pages as before.
7. **A dashboard warns past 12 cards** and the database stops it at 24. The project exists to stop the overload, not to let each person rebuild it.
8. **Colour comes from the figure's own meaning** (`ui/meaning`), never from the card, so two people's dashboards cannot disagree about what is red.

## Guards

`tools/widget-catalogue.test.ts`: every figure is registered once; every insight is registered once (a fourteenth insight does not compile until it is registered); every widget has a drill target that exists, a role list, a name and a question; no figure is open to a role the engine refuses and no money figure outside heads and admin; every default dashboard holds only cards its role may see; a forbidden card is omitted for a lower role and counted.

## Rejected

- **An embedded BI tool** (Metabase, Superset, a query builder): see Context.
- **"Make a card" from a measure, a grouping and a filter** (stage 3 of the plan). Not until people ask for cards the catalogue lacks; it is the step where definitions start to drift.
- **Letting technicians read figures** so their dashboard is richer. That is a change to DOMAIN section 3 and to the access map (ADR 0130), and it is Nimish's to make.
- **Seeding the role dashboards as rows.** A default in code improves for every plant on deploy; a seeded row would freeze each plant at the day it was created.

## Consequences

- When the access map (ADR 0130) gives each role its capabilities, the three role lists in `catalogue.ts` are the one place to switch from role names to capabilities.
- A widget key is never renamed. A card whose key is gone is skipped by the server and the screen.
- A figure's printed order of measures and tables is now something cards point at by position. Nothing checks those positions yet: the screen PR must draw every shape from the frozen engine reply in a test, so that a change of order fails there and not on a person's dashboard. Until that test is on `main`, treat the positions in `FIGURE_SHAPES` as unverified.
- Gujarati names and questions are blank until the next translation sweep, so English shows, as for the insights.
