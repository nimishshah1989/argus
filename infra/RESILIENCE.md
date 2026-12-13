# Surviving a failure

What happens to Argus when a piece of AWS breaks, how long the plant is without it, and what it costs. Terraform:
`terraform/resilience.tf` and `multi_az` / `maintenance_options` in `terraform/main.tf`. Restores: `RESTORE.md`.

## What fails, and what happens

| Failure                                      | Before (to Dec 2026)                                                                     | With `resilience.tf` applied                                                                                                | Data lost                                      |
| -------------------------------------------- | ---------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| Database host or its zone fails              | Down until someone restores to a new server (11 min measured on 14 Nov, plus repointing) | RDS switches to the standby in the other zone by itself, same address. AWS says typically 1 to 2 minutes (unverified here). | none                                           |
| Server's physical host fails                 | AWS's default host recovery (not written down anywhere)                                  | Same, now pinned in Terraform, plus an email when it happens                                                                | none (disk, IP and id are kept)                |
| Server's OS hangs (memory, kernel)           | Down until someone notices                                                               | Alarm reboots it after 3 failed one-minute checks, and emails                                                               | none                                           |
| Someone deletes or corrupts records          | Point-in-time restore, 14 days                                                           | Same                                                                                                                        | back to any second you choose                  |
| All of Mumbai (region) is lost               | Nothing outside Mumbai: the weekly dump has never succeeded (below)                      | Only if Nimish allows a copy outside Mumbai (off by default): automated backups copied to Hyderabad, 7 days                 | a few minutes of writes (copy lag, unverified) |
| Server's whole zone (ap-south-1b) is lost    | Rebuild by hand                                                                          | Still a rebuild by hand: section 3. The database survives; the app is down until the rebuild is done                        | none                                           |
| Database storage fills (20 GB, no autoscale) | Writes stop                                                                              | Email at 4 GB left                                                                                                          | none                                           |

## The weekly dump has never worked

Every scheduled `backup.yml` run since 16 Nov failed with `STOP: this login is subject to row security`. The RDS master
login owns the tables, every table has `FORCE ROW LEVEL SECURITY`, and the login cannot be given `BYPASSRLS`. Reproduced
locally on 13 Dec (`pg_dump: error: query would be affected by row-level security policy for table "ai_suggestion"`).
Until it is fixed the only copies are RDS's own: point-in-time, the pre-deploy snapshots, and (once applied) the Hyderabad copy.
The fix (a read-only `app_backup` role with a `SELECT` policy on every table, and `pg_dump --role=app_backup
--enable-row-security`) needs a migration and is proposed separately; it was proven on a local copy (drill log, 13 Dec).

## 1. Applying it (Nimish's Mac, his go first)

1. The Hyderabad backup copy is **off by default**: README ground rule 7 says data stays in AWS Mumbai, so it needs Nimish's
   decision and an ADR first. To turn it on after that: enable Asia Pacific (Hyderabad) in the AWS console (Account, AWS
   Regions) and add `-var backup_copy_region=ap-south-2` to the plan below.
2. `cd infra/terraform && terraform plan -out resilience.plan`. **Read the plan before applying:**
   - `aws_db_instance.postgres` must say **update in-place** (`multi_az: false -> true`), never replace.
   - `aws_instance.server` must say **update in-place** for `maintenance_options`, never replace. If it says replace, stop.
   - New: three alarms and one RDS event subscription (plus the KMS key and backup copy only if `backup_copy_region` is set).
3. `terraform apply resilience.plan`. The standby is built in the next maintenance window (no outage, `apply_immediately` is
   not set). To build it now instead: `aws rds modify-db-instance --db-instance-identifier uptimo-postgres --multi-az --apply-immediately`.
4. Check: `aws rds describe-db-instances --db-instance-identifier uptimo-postgres --query 'DBInstances[0].MultiAZ'` prints `true`
   (after the window). Only if `backup_copy_region` was set: `aws rds describe-db-instance-automated-backups --region ap-south-2`
   lists `uptimo-postgres`.

Cost (approximate, verify in the AWS pricing calculator): Multi-AZ doubles the database instance and storage line; the
Hyderabad copy adds backup storage and cross-region transfer for a database this small (well under 1 GB of data on 13 Dec,
unverified on AWS) plus about USD 1 a month for its key. Alarms and the event subscription are free or cents.

## 2. Failover drill (after the standby exists)

`aws rds reboot-db-instance --db-instance-identifier uptimo-postgres --force-failover`, then watch
`/api/v1/health` and note how long it answered errors. The app should reconnect by itself (the pool survives a dropped connection since PR 884); the drill is what proves it.
Log the minutes in `docs/plan/restore-drill-log.md`. Not yet run.

## 3. Rebuilding the server in another zone (unverified)

If ap-south-1b is down for hours: `terraform apply -var server_az_suffix=a` replaces the public subnet and the server in
zone a, keeping the Elastic IP; then `gh workflow run deploy.yml` puts the release back. Never rehearsed: AWS may be slow to
delete the old server while its zone is down. A second always-on server behind a load balancer would remove this gap; it is
not built, because for one plant it would roughly double the server bill and adds moving parts (decision for Nimish).
