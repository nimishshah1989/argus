# Argus Staging: the base of the staging AWS account (ADR in infra/ACCOUNTS.md). The demo and every prospect trial run
# here, never beside a paying company. This stack makes what the demo stack (infra/demo) expects to find in its
# account: the two image repositories, the GitHub deploy role, and the DNS zone the demo answers in. The demo machine
# itself is infra/demo, applied into this same account with its own state key.
#
#   cd infra/staging && terraform init -backend-config=backend.hcl && terraform plan && terraform apply
#   First time: infra/ACCOUNTS.md, "Bring up Argus Staging".
terraform {
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = ">= 5.0"
    }
  }
  # Partial configuration: bucket, key and region come from backend.hcl (copy backend.hcl.example).
  backend "s3" {}
}

variable "region" {
  type    = string
  default = "ap-south-1"
}
variable "github_repo" {
  type        = string
  default     = "nimishshah1989/argus"
  description = "owner/name of the repository whose main branch may deploy here."
}
variable "github_sub_prefix" {
  type        = string
  default     = ""
  description = "The OIDC subject prefix GitHub sends, when the repository customises it (Argus Prod's deploy role uses the same value). Empty: repo:<github_repo>."
}
variable "demo_zone" {
  type        = string
  default     = "demo.uptimo.parallaxindia.com"
  description = "The DNS zone of the demo and its trials. Argus Prod's zone (uptimo.parallaxindia.com) delegates it here with one NS record."
}
variable "alert_email" {
  type        = string
  description = "Where the monthly cost alert goes."
}
variable "monthly_budget_usd" {
  type    = number
  default = 40
}

provider "aws" {
  region = var.region
}

data "aws_caller_identity" "me" {}

# GitHub Actions signs in with a short-lived token; no AWS key is stored in GitHub.
resource "aws_iam_openid_connect_provider" "github" {
  url             = "https://token.actions.githubusercontent.com"
  client_id_list  = ["sts.amazonaws.com"]
  thumbprint_list = ["6938fd4d98bab03faadb97b34396831e3780aea1"]
}

resource "aws_iam_role" "deploy" {
  name = "argus-staging-deploy"
  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Principal = { Federated = aws_iam_openid_connect_provider.github.arn }
      Action    = "sts:AssumeRoleWithWebIdentity"
      Condition = {
        StringEquals = {
          "token.actions.githubusercontent.com:sub" = "${var.github_sub_prefix != "" ? var.github_sub_prefix : "repo:${var.github_repo}"}:ref:refs/heads/main"
          "token.actions.githubusercontent.com:aud" = "sts.amazonaws.com"
        }
      }
    }]
  })
}

# Push release images, and run the release command on the demo machine only (found by its Name tag, so a replaced
# machine needs no policy change).
resource "aws_iam_role_policy" "deploy" {
  role = aws_iam_role.deploy.id
  name = "argus-staging-deploy"
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      { Effect = "Allow", Action = ["ec2:DescribeInstances", "ssm:GetCommandInvocation", "ecr:GetAuthorizationToken"], Resource = "*" },
      { Effect = "Allow", Action = ["ssm:SendCommand"], Resource = "arn:aws:ssm:${var.region}::document/AWS-RunShellScript" },
      {
        Effect    = "Allow"
        Action    = ["ssm:SendCommand"]
        Resource  = "arn:aws:ec2:${var.region}:${data.aws_caller_identity.me.account_id}:instance/*"
        Condition = { StringEquals = { "aws:ResourceTag/Name" = "argus-demo" } }
      },
      {
        Effect = "Allow"
        Action = [
          "ecr:BatchCheckLayerAvailability", "ecr:InitiateLayerUpload", "ecr:UploadLayerPart",
          "ecr:CompleteLayerUpload", "ecr:PutImage", "ecr:BatchGetImage", "ecr:GetDownloadUrlForLayer", "ecr:DescribeImages",
        ]
        Resource = [aws_ecr_repository.server.arn, aws_ecr_repository.web.arn, aws_ecr_repository.reader.arn]
      },
    ]
  })
}

# Same names as Argus Prod's repositories, so infra/demo and the image tags work unchanged. Tags are immutable.
resource "aws_ecr_repository" "server" {
  name                 = "uptimo-server"
  image_tag_mutability = "IMMUTABLE"
}
resource "aws_ecr_repository" "web" {
  name                 = "uptimo-web"
  image_tag_mutability = "IMMUTABLE"
}
resource "aws_ecr_lifecycle_policy" "server" {
  repository = aws_ecr_repository.server.name
  policy = jsonencode({
    rules = [{
      rulePriority = 1
      description  = "keep the last 10 images"
      selection    = { tagStatus = "any", countType = "imageCountMoreThan", countNumber = 10 }
      action       = { type = "expire" }
    }]
  })
}
# The page reader for machine manuals (ADR 0166); same name as Argus Prod's.
resource "aws_ecr_repository" "reader" {
  name                 = "uptimo-reader"
  image_tag_mutability = "IMMUTABLE"
}
resource "aws_ecr_lifecycle_policy" "reader" {
  repository = aws_ecr_repository.reader.name
  policy     = aws_ecr_lifecycle_policy.server.policy
}
resource "aws_ecr_lifecycle_policy" "web" {
  repository = aws_ecr_repository.web.name
  policy     = aws_ecr_lifecycle_policy.server.policy
}

resource "aws_route53_zone" "demo" {
  name    = var.demo_zone
  comment = "Argus demo and prospect trials (delegated from Argus Prod)"
}

resource "aws_budgets_budget" "monthly" {
  name         = "argus-staging-monthly"
  budget_type  = "COST"
  limit_amount = tostring(var.monthly_budget_usd)
  limit_unit   = "USD"
  time_unit    = "MONTHLY"
  notification {
    comparison_operator        = "GREATER_THAN"
    threshold                  = 80
    threshold_type             = "PERCENTAGE"
    notification_type          = "FORECASTED"
    subscriber_email_addresses = [var.alert_email]
  }
}

output "deploy_role_arn" {
  value = aws_iam_role.deploy.arn
}
output "demo_zone_name_servers" {
  value       = aws_route53_zone.demo.name_servers
  description = "Put these four in one NS record named demo.uptimo.parallaxindia.com in Argus Prod's zone."
}
