# Handoff: Services (S82, ADR 0343, migration 0153)

## Done

- `service_type` table + `asset_register` gains type, months, contract, not renewing. Old rows unchanged (no type, no months).
- Settings > Services at `/settings/registers`: one card per heading (AMC and warranty, Legal test, Calibration) with types, remind days, the services upload; the full list below.
- Machine page card adds and changes lines in place; a line on several machines shares `contract_id` and a change asks "all or only this one". The card reads `?machineId=` only.
- Action Center AMC/legal nudges use each line's own remind days and type name; "Renew" or "Record the test" opens the machine card on the line; "Not renewing" switches the nudge off.
- Setup step `services` (template + runner): a row for a machine and type it already has renews that line in place.

## Not built

- Warranty and AMC expiry in Analytics: waits on Nimish's approval of a design (asked in the thread).
- Calibration lines nudge as legal ones do (key `legal|<line>|<due>`), as before.

## Blocked

- Nothing.
