# Handoff — T8, dashboards people build (14 Dec 2026)

**Thread:** "Let people build their dashboards" · **Branch:** claude/project-thread-r9x3hu · ADRs 0120–0124, migrations 0055–0059

## Done

- **PR 1, the catalogue.** `packages/domain/src/widgets/` (`@uptimo/domain/widgets`): every figure, every insight and the six live-board numbers registered once (`WIDGETS`), the six role dashboards as data (`DEFAULT_DASHBOARDS`), and the card rules the server will apply (`itemProblem`, `visibleItems`). Names and questions: `packages/shared/src/i18n/dashboards.en.ts`. ADR 0120. Guards: `tools/widget-catalogue.test.ts`.

- **PR 2, the server.** `apps/server/src/modules/dashboards/` and `packages/shared/src/dashboards.ts`: `GET /dashboards` (mine, my role's default, shared with my role), `POST`, `PUT /:id`, `DELETE /:id`, `POST /:id/reset`, and for the admin `GET /dashboards/roles`, `PUT` and `DELETE /dashboards/roles/:role`. Migration 0055 adds `dashboard.shared_with` (ADR 0121). Tests: `apps/server/test/dashboards.test.ts`.

## Next

- PR 3: the dashboard screen (one renderer per kind, add from the catalogue, move, resize, per-card filter, save, reset, share).

## For whoever touches this next

- A widget computes nothing. Its shapes point at positions in what the engine prints for a figure (measure 2, table 0, column 3). If an engine reorders its measures or tables, fix `FIGURE_SHAPES` in `catalogue.ts`.
- Who may see a card is derived from `canAnalytics`, `canMoney` and `canLiveBoard` in `catalogue.ts`. When the access map (ADR 0130, PR 945) lands, that is the one place to switch to capabilities.
- The technician and the TV get live-board numbers only, because they read no figures (DOMAIN section 3). Not changed here.

- A plant login always reaches the dashboards routes with a person (a support grant has none: it can read the role's standard and cannot save): the guard makes a shared phone choose who is using it first. A wall screen signed in on a shared `board` login with nobody chosen cannot read `GET /dashboards` (it gets `choose_acting_person`, like every other route).
- A role default saved by the admin must hold only cards that role may see; a personal dashboard shared with a role may hold more, and each reader gets it cut to their own role.
- Revert order: 0055 before 0017.

## Unverified

- Gujarati names and questions are blank (English shows) until the next translation sweep.
- The default dashboards were chosen by reading the plan and Bhavin's pages, not by watching anyone use them.
