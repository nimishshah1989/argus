# Handoff: Settings > Machines step by step, Lists as cards (29 Dec 2026)

Thread "Make every settings page clear and working". Nimish (10:23Z): machine selection should be sequential, not every
machine at once. Coordinator review 10:43Z: machines first, cards with kind icons, Add and Upload on every step. ADR 0352.

Seed: `plan/settings-layout-seed` (Machines and Lists gallery pins, journeys open `/settings/machines?all=1`, ADR 0352).

## Done

- Machines: area cards, type cards, one type's machines; own address per step; path with links; one loose search;
  skip a step with one choice; tick whole areas or types; "Settings for this type" closed above the table.
- Lists hub as cards; one spacing above every Settings page; Escalation ladder lost its duplicate column.
- Kit: a table with no search label and no chips draws no search box and no empty bar; `CrudBulk.ticked` pre-ticks rows.

## Not done / next

- Swap `looseText` for the shared `searchRank` (PR 1236) once it is on main.
- The table's own column rules come from the People table PR (1235).
