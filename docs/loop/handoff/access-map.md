# Handoff: the access map, server side (ADR 0130)

Branch `claude/project-thread-ttv7eh`. Plan seed: `plan/access-map-seed` (2eda0bca0863cb4fce5b8b90798af41a826782af): ADR 0130, migration 0065 and its
revert, and the existing tests that list every table, migration, reply route and domain export.

## Done

- `packages/domain/src/permissions/capabilities.ts`: 32 capabilities in 9 modules, `DEFAULT_GRANTS` (DOMAIN §3 cell
  for cell), `has(ctx, capability)`. Every `canX` in `permissions/` asks `has`; none names a role.
- Server: `readAuthRows` and `findLogin` join `access_role`; `AuthContext.grants` is always filled in; every actor
  builder passes it on. The direct role checks in day reports, breakdown PDF, sign-off and cancel read capabilities.
- `modules/identity/access.ts`: `GET /access`, `POST /access/roles`, `PUT|DELETE /access/roles/:key`,
  `POST /access/roles/:key/reset`, `GET /access/changes`; one audit line per change. `X-View-As-Role` answers an
  admin as another role would be, reads only.
- Logins take `accessRoleId` (people routes); "at least one admin" counts the built-in admin role only.
- `POST /tickets` now asks `canRaise`: the board login could raise through the API before (found by the new test).
- Tests: `apps/server/test/access-map.test.ts` (23 cases, the done-check among them),
  `packages/domain/test/capabilities.test.ts`.

## Checked

- Sandbox, 14 Dec: vitest on apps/server, packages/db, packages/shared, tools: 2,886 pass before the table-list test
  edits; the 4 that needed the new table pass after them. Left failing in the sandbox only: 3 PDF text tests (no
  Noto fonts) and `load-figures` (no `load-plant.localhost` host). Fast suite (domain, shared, web, tools): pass.

## Not done / unverified

- No screen yet: the Access screen and the logins form's role picker come in their own PR with a wireframe.
- The app's menu and landing still read role names, so a plant-made role sees the menu of its base.
- Not every route declares its capability in one place yet; that check is the next PR.
- e2e not run for this PR in the sandbox.
- `graphify` is not installed in the cloud sandbox, so the graph was not updated.
