# Live data checks on Cosmos (readiness step 23)

Read-only structure checks run against the live Cosmos database, one row per run, newest last. Each run needs
Nimish's go. It runs from his Mac through SSM on the Cosmos server, as the SELECT-only `app_backup` role (migration
0016). Its only side effect is a session TEMP table. It prints counts only.

| Date (UTC)        | Release tag | rlsMissing | crossCompanyRows | latent | Took | Notes                                                                                                                                                                                                                                                                                |
| ----------------- | ----------- | ---------- | ---------------- | ------ | ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 2026-12-21 ~15:20 | 1e889b9e    | 0          | 0                | 0      | ~1 s | First run. At the time Cosmos held 6,509 tickets, 199 machines and 33 migrations (last `0115_same_company_links.sql`). A row-secured table without an `app_backup` read rule would read as 0 and hide a problem, so that count was checked too: 0, so the result covers every table. |

## Command (on the Cosmos instance, via SSM RunShellScript)

```bash
set -euo pipefail
cd /opt/uptimo
set -a; . ./.env; set +a
/opt/uptimo/instance/refresh-env.sh >/dev/null
set -a; . ./migrate.env; set +a
IMG="$ECR_REGISTRY/uptimo-server:$(cat .current_tag)"
# The URL is written for node-postgres (sslmode=no-verify); psql only knows sslmode=require.
URL="${MIGRATION_DATABASE_URL//sslmode=no-verify/sslmode=require}"
docker run --rm --entrypoint cat "$IMG" /app/tools/readiness/integrity.sql >/tmp/readiness-integrity.sql
{ echo 'SET ROLE app_backup;'; cat /tmp/readiness-integrity.sql; } |
  docker run --rm -i --network host -e PGOPTIONS='-c statement_timeout=120000' postgres:16-alpine \
    psql "$URL" -v ON_ERROR_STOP=1 -f -
rm -f /tmp/readiness-integrity.sql
```

Not run on live: `pnpm validate:full`. It keeps a figures run inside a transaction it rolls back, and it runs the
engine on the server's CPU, so it is not read-only. It runs nightly on the demo copy instead.
