# ADR 0251: A cell's shared phone lists that cell's people first

- **Status:** accepted (Nimish, 21 Dec 2026: cell-level logins with people attached to cells, thread "Replace cell and LG code names with real people")

## Context

The plant wants one shared login per production cell. A worker signs in with the cell's login and then picks their
name ("who is using this phone"). Admins can already give a shared login a cell, and a person a cell, in Settings >
People & Access. But the name list ignored both and showed every active person of the role's teams, so a cell phone
opened on a long list of the whole plant.

## Decision

`GET /auth/acting` marks each person with `inCell` (their cell is the phone's cell) and lists those people first,
then everyone else the phone may choose, each part by name. Cells match loosely: "Cell 3", "cell 03" and "3" are one
cell. Who may be chosen does not change (DOMAIN §3: the plant's active people of the teams the role serves), so a
worker covering another cell still signs in on that cell's phone. A phone with no cell marks nobody.

## Consequences

- The reply gains one field, `inCell`; the web picker sorts by it.
- Nothing is hidden, so a person with no cell set is still reachable; setting people's cells is optional.
- If the plant later wants a cell phone to show ONLY its cell, that is a narrower rule and a new ADR.
