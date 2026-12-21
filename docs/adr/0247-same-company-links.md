# ADR 0247: Every link between company tables names the company

- **Status:** accepted (Nimish asked on 21 Dec 2026 for every readiness-scorecard step to be worked; scorecard step 22)

## Context

The readiness check counted 37 one-column foreign keys between company tables (`ticket.machine_id -> machine.id`).
A one-column key does not stop a row pointing at another company's row; only the app's queries and row security do.

Read against the schema, 35 of the 37 already have a twin key that names the company (`ticket_machine_tenant_fk`,
`(tenant_id, machine_id) -> machine (tenant_id, id)`), added in 0001-0017. The one-column key stays beside its twin
because it carries the ON DELETE rule (CASCADE for a login's sessions, SET NULL for a machine's segment, RESTRICT for
history). Two keys from 0015 had no twin: `asset_register.owner_person_id` and `intervention.decided_by_person_id`.

## Decision

1. Migration 0115 adds the two missing twins, the same way as the other 35. It is additive and stops without
   changing anything if a row already points at another company, naming the link and the count.
2. The rule is a test: `packages/db/test/same-company-links.test.ts` fails when any one-column link between company
   tables has no `(tenant_id, column)` twin, so a new table cannot reopen the gap.
3. The one-column keys are not replaced. Folding the ON DELETE rule into the twin would rename or rebuild 35 keys
   (and `history.test.ts` pins the RESTRICT ones by name) for no gain in safety.
4. The readiness check counts only links without a twin (it counted every one-column link, so it reported 37).

## Consequences

- A new link between company tables needs a `(tenant_id, column)` key, or CI fails.
- Revert: `packages/db/migrations/down/0115_same_company_links.down.sql`.
