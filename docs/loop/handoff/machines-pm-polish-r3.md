# Machines and PM polish, round 3 (29 Dec 2026): kVA

- Polish only. Rounds 1 and 2 = PRs 1256 and 1262, both merged 29 Dec.
- Done: the unit reads "kVA" (SI) instead of "KVA" on the Energy page (tiles, scale, titles, per-machine unit, rows
  columns), the machine page's load figures, Settings lists and Review machine forms (English catalogues only;
  Gujarati keeps the acronym as the glossary allows). figures/table.ts still reads both as numbers.
- Seed: plan/machines-pm-polish-r3-seed 123f616 (energy, machine tests, two e2e specs, scope notes).
- Kept on purpose: register pages and their figures print "KVA" because packages/domain answer-key test pins the
  workbook's own text; Excel column headers "Power(KVA)" stay (file round trip); demo seed list values are data.
- Checked: vitest apps/web/src, packages/shared, packages/domain pass (tools/* fail on main too: private data absent).
- Unverified: e2e (CI only).
