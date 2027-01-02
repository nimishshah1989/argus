# Handoff: check any CNC program on the machine page (S98, ADR 0491)

- Thread "Plan machining simulation inside Uptimo", step 3 ("any program first"). Page `/analytics/machines/:id/program`, button on a milling machine's nameplate card. Runs the machining engine (ADR 0490) in the browser; nothing sent or saved, no server route, no table.
- Seed: plan/program-check-seed (ADR 0491, scope rows, S98 wireframe from app pictures, model tests). Code: `apps/web/src/screens/v2/program-check/`, `machine/ProgramCheckLink.tsx`, i18n `program-check.*.ts`.
- A blank tool diameter or D radius is a warning (a gap to fill), not an error. Machine facts = the model's confirmed specs (travel, top rpm); rapid and tool change are starting values on the page.
- Open: M80 reading of tap F under G94 still unverified (the page lets the setter choose); no clamps, holders or finished-shape check; lathes not read; job card (setup steps, QC record) is the next step.
