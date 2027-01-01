# Offline check of the stand-in demo in Argus Prod (infra/DEMO-FALLBACK.md, ADR 0462): no AWS call is made.
#   cd infra/demo && terraform init -backend=false && terraform test
mock_provider "aws" {
  mock_data "aws_caller_identity" {
    defaults = { account_id = "067506874684" }
  }
  mock_data "aws_ecr_repository" {
    defaults = {
      arn            = "arn:aws:ecr:ap-south-1:067506874684:repository/uptimo-server"
      repository_url = "067506874684.dkr.ecr.ap-south-1.amazonaws.com/uptimo-server"
    }
  }
  mock_data "aws_iam_role" {
    defaults = { name = "uptimo-deploy" }
  }
  mock_resource "aws_eip" {
    defaults = { public_ip = "13.200.1.2" }
  }
  mock_resource "aws_instance" {
    defaults = { arn = "arn:aws:ec2:ap-south-1:067506874684:instance/i-0123456789abcdef0" }
  }
}
mock_provider "random" {}

variables {
  billing_email    = "ops@example.com"
  image_tag        = "72ad72b3"
  deploy_role_name = "uptimo-deploy"
}

run "stand_in_makes_no_dns_records" {
  command = plan
  variables {
    manage_dns    = false
    instance_type = "t4g.small" # the stand-in stays small until Nimish picks a size (infra/DEMO-FALLBACK.md)
  }
  assert {
    condition     = length(aws_route53_record.demo) == 0 && length(aws_route53_record.demo_trials) == 0 && length(data.aws_route53_zone.product) == 0
    error_message = "manage_dns = false must make no DNS record and read no zone"
  }
  assert {
    condition     = aws_iam_role_policy.deploy_demo[0].role == "uptimo-deploy" && aws_iam_role_policy.deploy_demo[0].name == "argus-demo-release"
    error_message = "the only change to an existing Argus Prod thing is the argus-demo-release policy on uptimo-deploy"
  }
  assert {
    condition     = aws_instance.demo.instance_type == "t4g.small" && aws_vpc.demo.cidr_block == "10.50.0.0/24"
    error_message = "the stand-in runs at the size its tfvars pin, in its own network"
  }
}

run "staging_default_still_makes_its_records" {
  command = plan
  # manage_dns is left at the module's default, so a change of default shows here.
  variables {
    zone_name        = "demo.uptimo.parallaxindia.com"
    deploy_role_name = "argus-staging-deploy"
  }
  override_data {
    target = data.aws_route53_zone.product[0]
    values = { zone_id = "Z0000000000000" }
  }
  override_data {
    target = data.aws_iam_role.deploy[0]
    values = { name = "argus-staging-deploy" }
  }
  assert {
    condition     = length(aws_route53_record.demo) == 1 && length(aws_route53_record.demo_trials) == 1
    error_message = "the usual demo in Argus Staging keeps its two records"
  }
}
