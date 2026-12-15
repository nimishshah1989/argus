# 0130 — The access map is the plant's own: capabilities are the product's, who holds them is the admin's

Date: 14 Dec 2026 · Decided by: Nimish (project chat, 14 Dec: "an interface which helps someone create a complete access map of what each level of the organization will see. It cannot be set in the back end of the system. It needs to be a capability for the admin of the company. They should be able to add rules and then assign read, view, edit access for different sets of modules, easily.")

## Context

- DOMAIN §3 is a fixed matrix: seven roles, about twenty actions, written as role names inside `packages/domain/src/permissions/` and in a handful of server files. A plant that wants a store keeper who only reads, or a supervisor without analytics, needs a code change.
- The roles also do structural work that is not a permission: which people a shared phone offers, which escalation level a person answers, where a sign-in lands. Those cannot be free text.
- Writing this ADR found one hole in the fixed matrix: `POST /tickets` never asked "may this login raise?", so the board login could raise through the API although DOMAIN §3 says no.

## Decision

1. **Capabilities are the product's list; who holds them is the plant's.** `packages/domain/src/permissions/capabilities.ts` names every capability (33 today, in 9 modules: tickets, reports, board, analytics, money, settings, people, ai, audit), each marked `view` or `edit`. Every permission check on the server asks one question, `has(ctx, capability)`, and none of them names a role any more. The app's own menu and page checks move to the same question, asked of what `/auth/me` says the login holds, in the PR that ships the Access screen.
2. **DOMAIN §3 becomes the built-in defaults, kept in code** (`DEFAULT_GRANTS`), cell for cell. A plant that has changed nothing has no rows and behaves exactly as before; a new plant needs no setup; "Reset to default" exists for free. Rejected: seeding seven roles and their grants as rows per plant. It would put the defaults in two places (SQL and code), need a trigger on plant creation, and need a data migration for every new capability.
3. **One table, `access_role`** (migration 0065, `tenant_id` + row-level security): a plant-made role (name, base, capabilities), or the plant's own version of a built-in role (`system`, keyed by that role). `login.access_role_id` points a login at a plant-made role of its own plant.
   Why a table and not a `setting` (the table budget, ADR 0082): a login must point at its role, and only a table gives that a tenant-safe foreign key, a rule that a role in use cannot be removed, and a unique name per plant. One table holds both kinds of row; grants are a column on it, not a second table.
4. **A plant-made role has a base**: the built-in role it works like. `login.role` stays that base, so the structural rules (shared-phone people list, escalation level, landing page) keep working unchanged, while every permission comes from the role's capabilities. A trigger keeps `login.role` equal to the role's base.
5. **The grid is module by level**: None, View, Edit per module per role, with the single capabilities behind a module one click away ("Custom" when hand-picked). View ticks the module's `view` capabilities, Edit ticks all.
6. **The server is the only judge.** Each request reads its login's capabilities in the same statement that reads the login (no cache, so a change applies to the next request, with no new sign-in). The app receives the same list on `/auth/me` only to decide what to show.
7. **Guard rails.** The built-in admin role always keeps `people.manage` and `people.access_map`; the "at least one admin" rule counts only logins on the built-in admin role; the access map is edited on a personal login only; our own support staff can neither read nor edit it and always read with the built-in admin capabilities.
8. **View as a role**: an admin who may edit the map sends `X-View-As-Role: <role key>` and is answered as that role would be. Reads only; every write is refused with `view_only` while looking.
9. **Every change is one audit line** (`access_role.create|update|reset|delete`) with the capabilities before and after; `GET /access/changes` shows them as granted and removed.
10. `POST /tickets` now asks `canRaise` (the hole above).

## Not in this decision

- Reads that every signed-in login has today (the open tickets, the plant's lists and machines) stay open to all; there is no capability to take them away yet. A module with nothing to read restricts only its edits.
- Rules that depend on the ticket, not the role, stay in code: "own, not yet started", "lead or primary on the ticket", "on the roster", "same cell". The capability says which of those rules a role is under (for example `tickets.close_own` against `tickets.close_any`).
- Per-person exceptions, per-machine or per-cell scopes, and time-boxed grants.
- The escalation level a role answers stays with its base (technician L1 up to plant head L4).

## Consequences

- A new permission check is a new capability in one file plus its default holders; the Access screen shows it without further work. A plant that edited a role does not get the new capability on that role until its admin grants it (deny by default).
- The app's own role checks (menu, landing) should read `grants`, not role names; until each is moved, a plant-made role sees the menu of its base.
- `packages/domain` exports grew (registry test D2) and `permissions/` has a fourth file (D3).
