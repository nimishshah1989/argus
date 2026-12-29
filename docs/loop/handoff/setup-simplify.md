# Setup simplification (Bhaven's call, 29 Dec 2026): People page (S81)

## Done in this PR

- People (`/settings/people`) is the one place for people, levels, logins and access (wireframe S81, approved by
  Nimish 29 Dec 05:55Z).
- Access column per person: level (plant-made role by name), four switches Floor, Desk, Analytics, Settings (on,
  part, off, by mark and colour), and Open (or Give login).
- Person page opens full page from `?person=<id>`: level, login box (give login, new temporary password, switch
  off/on), the four areas with sub-rights, where they land, what changes, and "Who does this change?" (only this
  person, or everyone at the level with every name listed). Save only then.
- `areas.ts` maps all 60 capabilities: each once on a sub-right, or on no switch (kept as the role holds it: search,
  own actions, dashboards, SOS raise, the "own only" rights). A test pins this.
- Engineer = plant-made role "Engineer" (base supervisor + all Analytics), made the first time it is given.
- "Only this person" reuses a plant-made role with the same rights, changes the person's own one in place, or makes one.
- Logins and Who sees what left the Settings menu; both routes kept and linked from People's foot.
- Web only: no migration, no server change, no ADR (uses ADR 0130's access API as is).

## Checked

- Local demo as admin, 1440 px: list shows the switches; Ivaan (technician) Chat off -> "Everyone at this level (7)"
  lists all 7 names; "Only Ivaan" saved -> own role; picking Technician again saved -> back on the built-in role
  (DB checked). Navya -> Engineer: role made, row reads Engineer, Analytics on.
- Unit tests (settings-people, settings, data, shared, ui: 938 pass), typecheck, lint, ui:check.

## Who changes at Cosmos when this ships

- Nobody. No role's rights change on deploy; the page only reads them. Changes happen only when an admin saves one.

## Next

- Level filter chips (wireframe) not built. Bulk "Set level" not built (row by row for now).
- Nimish's call: Bhaven said supervisors should not get Analytics. Built-in supervisors hold it today; turning it off
  is one save on the Supervisor level ("everyone"), which lists every name first.

## Blocked

- Nothing.
