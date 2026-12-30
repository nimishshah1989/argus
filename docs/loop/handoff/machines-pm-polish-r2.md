# Machines and PM polish, round 2 (29 Dec 2026)

- Polish only (Nimish 29 Dec 17:57Z: nothing moves). Round 1 = PR 1256, merged 29 Dec 19:31Z (6b6cf96).
- Done: Manpower planner: short tables fill their card, a Smart plan row's second line ("0 people without a position")
  sits under its name instead of running into it, Gaps by cell says why it is empty, Checks lists short names in columns
  and no longer draws empty bullets for a count-only check (No home cell), form fields on a computer are as wide as
  what they hold (shift code 6rem, times 9rem, plan fields 32rem) so every shift row lines up. Cell change log: no line of
  zero tiles when nothing moved (verdict + empty card already say it). Machine page: "People who worked on it" fills its
  card. Work flow: its short tables fill their cards; "When a breakdown was raised" reads "Everyone was busy: 6 ...".
- Checked: vitest planner/shared/machine/work-flow/cell-change-log passed; typecheck clean; eslint clean; ui:check 0.
  Pictures before/after: /mnt/project-files/design-sweep/machines-pm/{before-r2,after-r2}/.
- Not done (test-pinned, needs a plan seed): machine page PM plan table ISO dates (upkeep-records.test.ts pins
  "2026-02-10"); register "Power" header has no unit (engine header in register-tables.ts, Excel parity); KVA vs kVA.
- Not done (kit, shared thread): card in card with repeated titles (machine page), "Shaded rows... half" said twice,
  stray right column (scrollbar), Work flow heat grid scrolls, numbers left in some tables.
- Needs Nimish: section questions without "?" (shell wording); Settings menu squeeze is PR 1259 (shared thread).
- Unverified: e2e and gallery suites (CI only); phone sizes of the planner tabs.
