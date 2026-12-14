# 0121 — A person's dashboard is shared with roles through one column, not a copy and not a table

Date: 14 Dec 2026 · Thread "Let people build their dashboards" (T8). Follows ADR 0120 (the catalogue) and ADR 0082 (the `dashboard` table).

## Context

- The plan asks that a person can "share one with a role": a maintenance head builds a view and the supervisors open it, read-only.
- Migration 0017 gives a dashboard exactly one owner: a person or a role. It has nowhere to say "this person's dashboard, also open to these roles".
- `docs/loop/RESERVED.md` rule 3: a thread adds a migration only for something the foundation did not foresee, and the ADR says why the data could not live in what exists. D17's rule: no new table when the data fits an existing one.

## Decision

1. Migration `0055_dashboard_shared_with.sql` adds one column, `dashboard.shared_with text[]`, default empty: the sign-in roles that may open the dashboard besides its owner. A CHECK keeps it to the seven roles; a second CHECK keeps it empty on a role's dashboard, which is already everyone's of that role.
2. **A share is live and read-only.** Readers see the owner's dashboard as it is now. Only the owner changes it, and the owner unshares by emptying the list.
3. **A share never widens what a reader may see.** The server filters the cards of every dashboard it sends by the reader's own role (ADR 0120 decision 4) and says how many were left out. Sharing a dashboard that holds a money card with supervisors gives them the dashboard without that card.
4. No new table. The table budget of ADR 0082 is unchanged at 51.

## Rejected

- **Sharing as a copy owned by the role** (no migration). The copy has no author, so only an admin could change or remove it, and it goes stale the moment the owner improves the original. People would end up with five dead copies.
- **A `dashboard_share` table** (one row per dashboard and role). A list of at most seven fixed words on the row it describes does not need a table, and the budget is full.
- **Encoding the roles inside `items`.** The cards list is the layout; hiding access data in it would put a permission where no reviewer looks for one.
- **Sharing with named people.** Not asked for, and it needs the access map's ideas of scope (ADR 0130) to be done properly.

## Consequences

- The revert of 0055 must run before the revert of 0017 (newest first). Reverting 0055 loses every share; the dashboards stay.
- `shared_with` may name a role that can see none of the cards (the TV, a technician): they get an empty dashboard and a count of what was left out. The screen says so before sharing.
- When the access map lands, "who may share" and "who may set a role's default" become capabilities; today the first is anyone who owns a dashboard and the second is the admin.
