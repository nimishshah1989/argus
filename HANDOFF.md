# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2027-01-01 · **By:** project thread "Get the demo back up" · **Branch:** claude/project-thread-vx47zd

## This PR: demo reset survives the Alpine to pgvector Postgres move

- Failure: deploy run 53186810200 (46e3cbf) failed in the demo job, so the prod job was skipped. `reset.sh` ran
  `ALTER DATABASE ... REFRESH COLLATION VERSION` on databases made on postgres:16-alpine. Alpine records NO collation
  version (NULL), and Postgres refuses NULL -> 2.41 with "invalid collation version change".
- Fixed by hand on the stand-in demo (i-045228535c6097eed, Argus Prod) at 19:45Z: REINDEX postgres, demo, template1,
  then `UPDATE pg_database SET datcollversion = pg_database_collation_actual_version(oid)`. Re-ran failed jobs: demo
  health 46e3cbf, sign-in with the demo password works. Cosmos untouched.
- `infra/demo/instance/reset.sh` now writes the version after REINDEX instead of REFRESH, so the old Staging demo
  (also Alpine data) won't hit this when it comes back.
- Stand-in state and the move-back steps: `infra/DEMO-FALLBACK.md`. Repo variables now DEMO_ACCOUNT=prod,
  DEMO_DOWN=false.

## Unverified

- The reset.sh change ran only as the equivalent hand commands, not as the script itself. The next nightly rebuild
  (21:00 UTC) on the stand-in finds no mismatch, so the new branch first really runs on the old Staging demo.
