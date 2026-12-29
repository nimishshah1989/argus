# 0352 — Settings > Machines step by step

Date: 29 Dec 2026 · Thread "Make every settings page clear and working". Nimish (10:22Z) saw three columns on Settings > Machines (app menu, Settings menu, machine tree) and asked (10:23Z) for "the selection [to become] sequential ... not all set of machines visible at one point in time". This replaces the tree column of S85 (ADR 0348); the tree's levels stay.

## Decision

1. **Three steps on one full-width page:** areas (the live board's segments) as cards with counts, then an area's machine types as cards, then one type's machines in the kit table. A machine's row opens its page as before.
2. **Each step has its own address** (`?area=`, `?area=&type=`), so Back and a shared link keep it. A path at the top ("All areas › CNC › CNC turning centre") links back to each step.
3. **One search on every step** (`?q=`) finds any machine by code or type; dashes, spaces and case do not count ("VC10" finds VC-10).
4. **A step with one choice is skipped.**
5. **Ticking works at each step:** a whole area or type card can be ticked; "Change these machines" opens those machines ticked in the table, with the existing bulk switches and approvals.
6. **A card warns only when something needs attention** (machines with no criticality).
7. **"Show all machines"** (`?all=1`) opens the whole list; "Change areas and groups" stays on every card step.
8. The list's per-area chips are gone (the steps are the areas).
9. **Machines first** (coordinator review, 29 Dec): a type's own settings (full PM, criticality, production, PM types,
   services) sit in a closed "Settings for this type" section above its machines. Search results come straight under
   the box. Add machine and Upload from Excel sit beside the search on every step. Cards wear the machine kind's icon
   and colour (ADR 0150) and an arrow. The list has no search of its own (the step's search is the one), and a
   table with no search and no chips draws no empty bar.

## Consequences

- Journeys that need the whole list open `/settings/machines?all=1`.
- Gallery pins for `/settings/machines` list the step controls.
