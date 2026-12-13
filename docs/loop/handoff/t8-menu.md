# Handoff: #886 ticket 8, the menu of five questions (ADR 0071 decision 5)

Branch `claude/project-thread-om4cza-t8-menu`, draft PR #896 against `claude/project-thread-om4cza`.
Plan seed: `plan/t8-menu-seed` (c4c8b043e0aee355de87260ca95e3a5da7540378), merged into the build branch.

## Done

- `shell-data.ts`: five sections named as questions, in the ADR's order, their tabs the ADR's page list on existing
  routes. Folded pages get no tab of their own and stay at their routes and in the search. "Is the team coping" lists
  Team load (on Today), Manpower, Money in the ADR's order; its rail entry opens Manpower (`entryOf`: a section's first
  tab that is a page of its own). The Guide section is `header: true`, so it is off the rail. The Data checklist is
  off Today's tabs and in the search.
- Header (seed added the kit slot `Shell links`, `ui/v2/shell-header.tsx`): `headerLinks` in `nav.ts` gives a reader
  the checklist pill ("N records to fix", from `itemsOf` of the engine's `data-checklist` figure; "Data checklist",
  neutral, when 0 or not computed) and everyone the Guide "?". `LiveFrame` reads the cached figures only for a role
  that reads analytics and passes the count through `WhoContext` to `EntityShell`.
- Manpower and Money Matters draw "Is the team coping" as their tab row (`live-frame.tsx`).
- Seed: old menu unit assertions and the e2e specs now assert the new menu; kit test `shell-header.test.ts`;
  coverage table `docs/design/v2/scope/menu.md`.

## Blocked

Nothing.

## Next

- Merge with or after tickets 4 and 5. Until ticket 4 lands, "Team load" opens the Dashboard, which doesn't show team
  load yet; the explorer entry opens MTTR and MTBF until ticket 5.
- The forecast screens' group row is still titled "Screens in Reliability & forecast" (`live-frame.test.ts` asserts it).

## Unverified

- e2e specs (changed on the seed) were typechecked and linted, not run. The gallery was not looked at in a browser,
  including the header on a 390 px phone.
