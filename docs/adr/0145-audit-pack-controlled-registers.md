# 0145 — The Audit pack: one PDF of controlled maintenance registers

Date: 15 Dec 2026 · Decided by: Nimish (project chat, 15 Dec 02:06Z: "make sure the system itself can just generate whatever is required easily with a click of a button"; wireframe v2 approved 15 Dec 04:24Z)

## Context

Auditors for ISO 9001 and IATF 16949 do not prescribe form layouts. They look for records that exist, are complete and are controlled (form number, revision, prepared and approved by, date, page x of y, no silent edits). Cosmos's own numbers (CE-MTN-F-01, -02, -04) are its controlled forms, not a standard.

## Decision

- `GET /api/v1/reports/audit-pack.pdf?from=&to=` makes one PDF when asked and stores nothing. Admin and head only (same cell as the audit screen); support staff refused.
- Seven registers: machine list, PM plan against done, breakdown history, MTTR/MTBF/availability by machine, same by month, statutory tests and calibration, record of changes (from `audit_log`).
- Form headers are a company setting `audit.forms` (per register: form no., revision, revision date, prepared by, approved by). No table, no default numbers: an unset field prints NOT SET in red and is listed on the cover. Nothing is hard-coded to Cosmos. Changing the setting is itself in the record of changes.
- Missing data is stated per register under "Missing or incomplete", never filled in. Not included yet: spares for critical machines, targets for MTTR/MTBF/PM compliance (Argus holds none; the pack lists this under "Not in this pack", and it does not lower any register's readiness).
- PM scoring reads the plant's PM work orders with the same rule and code as the PM compliance figure on the analytics pages (`computePmCompliance`, ticket 50 R6: on time, early, late, not done), so the pack and the dashboard agree. A visit closed without a checklist report still counts as done; the register's Checklist column says it is not on file. MTTR = down hours / breakdowns; MTBF = (available hours - down hours) / breakdowns, the same formula as the analytics page.
- Code lives in `apps/server/src/modules/reports/audit-pack/`. Three subpath exports were added to `packages/domain` (`availability`, `machine-facts`, `pm-compliance`) so the pack reuses the engine's rules without widening the domain's public index list. `reports` may now call `ops` (manifest) to read `audit_log` through `audit.page`.

## Consequences

- The record-of-changes register prints login names (real names of staff) because an auditor asks who changed what; the other registers use the app's coded names. Admin and head only. Revisit if Nimish wants codes.
- The clause references on the pack are a guide taken from secondary sources, not quoted from the standards.
