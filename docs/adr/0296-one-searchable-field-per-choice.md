# 0296 — One field per choice; long lists are searchable

Date: 22 Dec 2026 · Thread "Rebuild the Desk per Bhaven's review". Bhaven's demo-app test notes (22 Dec), note D7.

## Context

On the close report, Breakdown Category and Maintenance Code each drew a "Type to search" box and, under it, a separate
"Select…" menu (`CodePicker`, S29). People had to use both. Bhaven asked for one field: tap, type to filter, pick, and
for every other dropdown in the Desk, the floor app and the web app to be checked for the same pair. He also asked that
the phone keyboard never hide the list.

The audit found the pair in two places: `CodePicker` (Breakdown Category and Maintenance Code, close report) and the
floor's Other work "Where?" (a menu of places plus an "Or type the place" box). Every other dropdown was a single menu,
but the long ones (machines, people, failure codes, audit areas, nudge types: up to ~190 entries) are a long scroll on a
phone's native picker.

## Decision

1. The kit gets `SearchSelect` (`ui/v2/search-select.tsx`): one box; tapping it opens the list under it; typing narrows
   the list by label or code; arrow keys and Enter work; the first row clears the choice. Groups ("Used last") show as
   headings. A field may let a typed word stand ("Use “Canteen”") where the list is only a help (floor place).
2. `ChoiceControl` (`ui/v2/choice-control.tsx`) decides per list: **up to 12 options stay the phone's own menu** (best
   on phones for short lists); **13 or more get `SearchSelect`**. Up to four options in a form are still a button bar
   (ADR 0053). The search box beside a menu is gone everywhere.
3. Wired through the kit, so every screen follows: `CodePicker` and `ChoiceField` (close report, add/edit breakdown,
   ticket admin), `SelectField` (filters and settings forms: Breakdown log, Action Center, audit trail, planner,
   registers, sign-in "Your name"…), the paged table's filters, the Action Center owner (`AckForm`), ticket action forms
   (transfer, assign), Fix Finder's machine, the SOS chain, and the floor's Other work place.
4. The keyboard: on focus the box moves to the top of the screen, below the header and any sticky tab row, and the
   list's height is what is left above the keyboard (`visualViewport`), so the list never sits under it. Checked on a
   phone-size screen with 400 px left visible: the list fits. Not checked on a physical phone.

## Consequences

- Browser tests pick through one helper, `e2e/choose.ts`, that works for both a menu and the searchable box.
- Layout pins change from `select:` to `input:` where a list is long (audit Area, floor Where?).
- The unused `closes.form.searchCodes` copy stays in the frozen catalogue.
