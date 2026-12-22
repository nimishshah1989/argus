# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-22 · **By:** project thread "Give prospects their own trial logins" · **Branch:** claude/project-thread-h2qym6

## This PR: a second prospect trial failed to build

- Live failure 16:33Z: `reset.sh trial new` for a second trial stopped on `pm_plan_machine_tenant_fk`.
- Cause: `insertPmPlans` and `insertAssetRegisters` looked machines up by code with no tenant filter. The owner
  login that seeds is the demo database's superuser (bypasses row security), and the demo and its trials share every
  code, so the map took whichever company's machine was scanned last.
- Fix: both lookups now say `WHERE tenant_id = $1` (as `insertMissingPmPlans` already did).
- Test `apps/server/test/demo-trials-side-by-side.test.ts` fails on main with that exact error and passes with the fix.

## Next

- Test trial `claude-test` should stop at the 02:30 IST reset on 23 Dec and be deleted on 24 Dec (thread checks).
