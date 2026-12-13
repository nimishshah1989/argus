# Surviving a failure (infra/RESILIENCE.md). The database standby is `multi_az` in main.tf and the server's host
# recovery is `maintenance_options` there; this file adds the off-site backup copy and the alarms that say when
# either of them has acted.

# --- Second copy of the database's backups, in another region -------------------------------------------------
# Off until Nimish decides (README ground rule 7: data stays in Mumbai; see main.tf `backup_copy_region`).
# RDS copies every automated backup and the transaction logs to `backup_copy_region`, so the plant's records can be
# restored to any second of the window even if all of Mumbai is lost. Unlike the weekly dump, it does not read the
# tables, so row security cannot block it. The database is encrypted, so the copy needs a key in that region.
resource "aws_kms_key" "backup_copy" {
  count                   = var.backup_copy_region == "" ? 0 : 1
  region                  = var.backup_copy_region
  description             = "${var.app} RDS backup copy"
  deletion_window_in_days = 30
  enable_key_rotation     = true
  tags                    = { Name = "${var.app}-backup-copy" }
}

resource "aws_db_instance_automated_backups_replication" "copy" {
  count                  = var.backup_copy_region == "" ? 0 : 1
  region                 = var.backup_copy_region
  source_db_instance_arn = aws_db_instance.postgres.arn
  kms_key_id             = aws_kms_key.backup_copy[0].arn
  retention_period       = 7
}

# --- Alarms: tell Nimish when AWS has had to act -----------------------------------------------------------------
# The server's hardware failed its check: AWS recovers it by itself (auto_recovery); this only says so.
resource "aws_cloudwatch_metric_alarm" "server_host_failed" {
  alarm_name          = "${var.app}-server-host-failed"
  namespace           = "AWS/EC2"
  metric_name         = "StatusCheckFailed_System"
  dimensions          = { InstanceId = aws_instance.server.id }
  statistic           = "Maximum"
  period              = 60
  evaluation_periods  = 2
  comparison_operator = "GreaterThanOrEqualToThreshold"
  threshold           = 1
  alarm_actions       = [aws_sns_topic.alerts.arn]
  ok_actions          = [aws_sns_topic.alerts.arn]
}

# The operating system stopped answering (out of memory, kernel hang): host recovery does not cover that, so the
# alarm reboots the server. Docker starts at boot and both containers are `restart: unless-stopped`.
resource "aws_cloudwatch_metric_alarm" "server_os_failed" {
  alarm_name          = "${var.app}-server-os-failed"
  namespace           = "AWS/EC2"
  metric_name         = "StatusCheckFailed_Instance"
  dimensions          = { InstanceId = aws_instance.server.id }
  statistic           = "Maximum"
  period              = 60
  evaluation_periods  = 3
  comparison_operator = "GreaterThanOrEqualToThreshold"
  threshold           = 1
  alarm_actions       = [aws_sns_topic.alerts.arn, "arn:aws:automate:${var.region}:ec2:reboot"]
  ok_actions          = [aws_sns_topic.alerts.arn]
}

# The database failed over, failed, ran low on storage, or came back. (Not "backup": it mails every routine start and finish.)
resource "aws_db_event_subscription" "postgres" {
  name             = "${var.app}-postgres-events"
  sns_topic        = aws_sns_topic.alerts.arn
  source_type      = "db-instance"
  source_ids       = [aws_db_instance.postgres.identifier]
  event_categories = ["failover", "failure", "low storage", "recovery"]
}

# 20 GB of storage and no autoscaling: warn at 4 GB left, long before Postgres stops taking writes.
resource "aws_cloudwatch_metric_alarm" "db_storage_low" {
  alarm_name          = "${var.app}-db-storage-low"
  namespace           = "AWS/RDS"
  metric_name         = "FreeStorageSpace"
  dimensions          = { DBInstanceIdentifier = aws_db_instance.postgres.identifier }
  statistic           = "Minimum"
  period              = 300
  evaluation_periods  = 1
  comparison_operator = "LessThanThreshold"
  threshold           = 4 * 1024 * 1024 * 1024
  alarm_actions       = [aws_sns_topic.alerts.arn]
}

output "backup_copy_region" { value = var.backup_copy_region }
