# Handoff — T8, dashboards people build (14 Dec 2026)

**Thread:** "Let people build their dashboards" · **Branch:** claude/project-thread-r9x3hu · ADRs 0120–0124, migrations 0055–0059

## Done

- **PR 1, the catalogue.** `packages/domain/src/widgets/` (`@uptimo/domain/widgets`): every figure, every insight and the six live-board numbers registered once (`WIDGETS`), the six role dashboards as data (`DEFAULT_DASHBOARDS`), and the card rules the server will apply (`itemProblem`, `visibleItems`). Names and questions: `packages/shared/src/i18n/dashboards.en.ts`. ADR 0120. Guards: `tools/widget-catalogue.test.ts`.

## Next

- PR 2: the `dashboards` server module (personal dashboards, role defaults an admin can replace, share read-only with a role, per-card role check on every read) and its integration tests.
- PR 3: the dashboard screen (one renderer per kind, add from the catalogue, move, resize, per-card filter, save, reset, share).

## For whoever touches this next

- A widget computes nothing. Its shapes point at positions in what the engine prints for a figure (measure 2, table 0, column 3). If an engine reorders its measures or tables, fix `FIGURE_SHAPES` in `catalogue.ts`.
- Who may see a card is derived from `canAnalytics`, `canMoney` and `canLiveBoard` in `catalogue.ts`. When the access map (ADR 0130, PR 945) lands, that is the one place to switch to capabilities.
- The technician and the TV get live-board numbers only, because they read no figures (DOMAIN section 3). Not changed here.

## Unverified

- Gujarati names and questions are blank (English shows) until the next translation sweep.
- The default dashboards were chosen by reading the plan and Bhavin's pages, not by watching anyone use them.
