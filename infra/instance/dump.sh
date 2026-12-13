#!/usr/bin/env bash
# dump.sh: the weekly logical backup. Runs on the instance; the backup workflow ships it over SSM.
# Needs BACKUP_BUCKET (Terraform output backup_bucket). Never prints a credential.
set -euo pipefail
UPTIMO_DIR="${UPTIMO_DIR:-/opt/uptimo}"
: "${BACKUP_BUCKET:?BACKUP_BUCKET is required}"
cd "$UPTIMO_DIR"
set -a; . ./.env; set +a
"$UPTIMO_DIR/instance/refresh-env.sh" >/dev/null
set -a; . ./migrate.env; set +a

# libpq does not know node-pg's `sslmode=no-verify`: drop the query string and ask for SSL.
export DBURL="${MIGRATION_DATABASE_URL%%\?*}"
stamp="$(date -u +%Y-%m-%dT%H%MZ)"
name="uptimo-$stamp.dump"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
# -e DBURL (no value) passes it from the environment, so the password never shows in the process list.
pg() { docker run --rm --user "$(id -u):$(id -g)" -e PGSSLMODE=require -e DBURL -e READY_SQL -v "$work:/out" postgres:16-alpine "$@"; }

# Whether a login that is subject to row security can dump everything through app_backup: prints ok or what is missing.
# It checks access (grant and policies) on every table in public and pgboss; it does not count rows.
READY_SQL="$(cat <<'SQL'
select case
  when to_regrole('app_backup') is null then 'no app_backup role (migration 0016 not applied)'
  when not pg_has_role(current_user, 'app_backup', 'MEMBER') then 'this login is not a member of app_backup'
  else coalesce((
    select 'tables app_backup cannot fully read: ' || string_agg(c.relname, ', ' order by c.relname)
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname in ('public', 'pgboss') and c.relkind in ('r', 'p')
      and (not has_table_privilege('app_backup', c.oid, 'SELECT')
        or (c.relrowsecurity and (
          -- needs one permissive SELECT policy for app_backup that lets every row through ...
          not exists (
            select 1 from pg_policy p
            where p.polrelid = c.oid and p.polcmd in ('r', '*') and p.polpermissive
              and pg_get_expr(p.polqual, p.polrelid) = 'true' and to_regrole('app_backup')::oid = any(p.polroles))
          -- ... and no restrictive policy that would narrow it
          or exists (
            select 1 from pg_policy p
            where p.polrelid = c.oid and p.polcmd in ('r', '*') and not p.polpermissive
              and (0::oid = any(p.polroles) or to_regrole('app_backup')::oid = any(p.polroles))))))
  ), 'ok')
end AS ready
SQL
)"
export READY_SQL

# Row security applies to a table owner that is neither superuser nor BYPASSRLS (the RDS master), and pg_dump stops
# rather than write tables it cannot fully read. Such a login dumps through app_backup (migration 0016), which sees
# every row through one SELECT policy per table. A table without that policy or grant would be written EMPTY without
# an error, so stop instead of storing a backup that looks complete and is not.
ok="$(pg sh -c 'psql "$DBURL" -Atc "select rolsuper or rolbypassrls from pg_roles where rolname = current_user"')"
role_flags=""
if [ "$ok" != "t" ]; then
  # Prints ok, or what is missing. A row-secured table needs a SELECT-capable policy for app_backup and SELECT on it.
  ready="$(pg sh -c 'psql "$DBURL" -Atc "$READY_SQL"')"
  if [ "$ready" != "ok" ]; then
    echo "STOP: this login is subject to row security and cannot dump through app_backup ($ready); a dump would be incomplete. Nothing was uploaded. The point-in-time restore (infra/RESTORE.md, Drill A) does not depend on this."
    exit 1
  fi
  role_flags="--role=app_backup --enable-row-security"
fi

pg sh -c "pg_dump \"\$DBURL\" $role_flags -Fc -f /out/$name"
# The archive must be readable and hold the ticket table, or it is not a backup. List it to a file first: piping into
# `grep -q` lets grep exit at the first match, the listing then dies on a broken pipe, and pipefail reports that as a
# failure (the 13 Dec run stopped here with a good dump).
pg sh -c "pg_restore -l /out/$name" > "$work/toc.txt" || { echo "STOP: the dump is not a readable archive"; exit 1; }
grep -q "TABLE DATA public ticket " "$work/toc.txt" || { echo "STOP: the dump has no ticket data"; exit 1; }

size="$(stat -c %s "$work/$name")"
aws s3 cp "$work/$name" "s3://$BACKUP_BUCKET/dumps/$name" --only-show-errors
remote="$(aws s3api head-object --bucket "$BACKUP_BUCKET" --key "dumps/$name" --query ContentLength --output text)"
[ "$remote" = "$size" ] || { echo "STOP: uploaded $remote bytes, dump is $size bytes"; exit 1; }
echo "dump ok: s3://$BACKUP_BUCKET/dumps/$name ($size bytes)"
