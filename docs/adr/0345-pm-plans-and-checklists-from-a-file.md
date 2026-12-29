# 0345 — PM plans and PM checklists load from a file, and every list shows its upload

Date: 29 Dec 2026 · Thread "Add easy uploads to every list". Nimish (29 Dec 05:24Z, after the setup call): bulk upload on PM plans; every place that takes a file should also let a person add one; templates visible on screen. He approved wireframe S83 ("Approve, build it", column matching included). Extends ADR 0135 (company setup from templates); no second upload path.

## Decision

1. **PM plans file covers every PM type.** The `pm-plans` template gains `PM type` and `Hours`; `Plan name` and `Every (days)` stop being required columns. An empty `PM type` (or `Full PM`) is the full PM, loaded as before through `settings/pm-plans` (a machine's own plan, or a machine type's shared plan). A named type is one machine's row of that type (the row PM setup made for it, ADR 0278): the file sets its own frequency, time and last-done day, through `saveMachineTypeChange`, with an audit line `machine.pm_type`. A type the machine's category does not take, or an unknown type, is a row that cannot load and says where to fix it. A new full PM needs `Every (days)`; a type row left empty keeps the type's.
2. **A new step `pm-checklists`: one row a point** (machine type, PM type, section, point, must do, unit, min, max). Empty `PM type` is the machine type's shared full PM plan, which must exist first (a PM plans row with a machine type and no machine code), so a file never starts a schedule as a side effect. A unit makes the point a reading, min and max need a unit. Points match by their words, case and spaces ignored: a match is updated in place and keeps its number; a new point goes at the end. **A file never removes a point** and never renumbers one; removing stays on PM setup.
3. **Nothing changes without the preview.** Both files go through the existing preview (the apply, rolled back): new, changed (with the columns that change), already there, cannot load. An empty cell never erases a saved value.
4. **The upload lives where the list is.** One panel (Download template, Upload, the preview) is shared by company setup, PM plans, PM setup (checklists) and Machines, and later every other list with a template. It shows only to a login that may load files (the admin, `people.manage`, as company setup's routes require).
5. `pm-checklists` is not a card on the company setup checklist (the setup lead line keeps counting the same lists); its upload is on PM setup.

## Consequences

- Loading points one by one through the settings writer writes one audit line per point. Fine at checklist size (tens of points a type).
- A PM type row cannot plan a first date yet: dates stay on PM setup. A later PR may add `First date`.
- Number block for this thread: migrations 0155–0156, ADRs 0345–0346 (`docs/loop/RESERVED.md`).
