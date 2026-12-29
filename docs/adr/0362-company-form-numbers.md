# 0362 — A company prints only its own form numbers

Date: 29 Dec 2026 · Thread "Set up Resource as a new company". Coordinator (29 Dec 15:45Z), from the brochures thread: the app printed Cosmos's controlled-form numbers (CE-MTN-F-01, -02, -04 and, on the PM report PDF, -10) as "Document no." for every company. Resource, the second paying company, would have printed Cosmos's numbers on its registers.

## Decision

1. **No default number.** The machine register, PM plan, breakdown log, their Excel downloads, the machine page's PM and records panels, the cell-move log and the PM report PDF print a number only when the company has typed one (setting `audit.forms`). Without one there is no "Document no." line and no `DOC. NO.` row; titles keep their plain defaults.
2. **Cosmos keeps exactly what it printed.** Migration 0162 copies CE-MTN-F-01 (machines), -02 (pm), -04 (breakdowns) and -10 (`pmReport`, new key) into Cosmos's own `audit.forms`, only where Cosmos has typed none. No other company gets a number.
3. **The PM report form number** is `audit.forms.pmReport.formNo`. It is set through the settings API; a screen for it comes with the Audit forms settings page.
4. **PM plan title.** A machine's full-PM plan made by the machine page or `pnpm pm:dates` is titled
   `pmPlanTitle(audit.forms.pm.formNo)`: "Preventive maintenance (<number>)" when the company has a PM form number,
   plain "Preventive maintenance" otherwise. Cosmos's number is CE-MTN-F-02 after migration 0162, so its title, and the
   key `pm:dates` finds its stored plans by, stay exactly as they were.
5. `packages/shared/src/doc-ref.ts` is gone, so no screen can fall back to one company's numbers again.

## Not done

- If a company later changes its PM form number, plans made before keep the old title; `pm:dates` then makes a new
  plan with the new title (it copies the old plan's checklist).

## Consequences

- Tests that pinned CE-MTN-F-* as the default now pass the number in, and check a company without one prints none.
