# The demo server: one small machine with its own network and its own database, for showing Argus to a prospect.
# It shares NOTHING with staging (which becomes production): own state file, own VPC, own database (a container on the
# machine), own address. It only pulls the same release images from the account's registry.
# Nimish, 15 Dec 2026: it is created in the new Uptimo AWS account (ap-south-1), not the current one. Nothing here
# names an account: the state bucket comes from backend.hcl and the images from the account's own registry.
#
#   cd infra/demo && terraform init -backend-config=backend.hcl && terraform plan && terraform apply
#   One-time steps for a fresh account: infra/DEMO.md, "First time in a new account".
terraform {
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = ">= 5.0"
    }
    random = {
      source  = "hashicorp/random"
      version = ">= 3.0"
    }
  }
  # Same bucket as staging, a different key: `terraform destroy` here cannot touch staging.
  # Partial configuration: bucket, key and region come from backend.hcl (copy backend.hcl.example).
  backend "s3" {}
}

variable "region" {
  type    = string
  default = "ap-south-1"
}
variable "instance_type" {
  type        = string
  default     = "t4g.large"
  description = "2 vCPU, 8 GB. The manual page reader needs about 4 GB (ADR 0166; Nimish's card, 1 Jan 2027); t4g.small (2 GB) was enough before it."
}
variable "az_suffix" {
  type    = string
  default = "b"
}
variable "image_tag" {
  type        = string
  description = "The release (a commit SHA already in the registry) the demo runs. Only the first boot reads it; afterwards the tag lives in /opt/demo/.env and moves with infra/demo/instance/update.sh."
}
variable "billing_email" {
  type        = string
  description = "Caddy's certificate email."
}
variable "server_repository" {
  type        = string
  default     = "uptimo-server"
  description = "ECR repository (in this account) holding the server image."
}
variable "web_repository" {
  type        = string
  default     = "uptimo-web"
  description = "ECR repository (in this account) holding the web image."
}
variable "domain" {
  type        = string
  default     = "uptimo.parallaxindia.com"
  description = "Product domain (Route 53 zone in this account, delegated from GoDaddy). The demo answers at demo.<domain> and at its sslip.io address. Empty: sslip.io only."
}
variable "zone_name" {
  type        = string
  default     = ""
  description = "The Route 53 zone (in this account) that holds the demo's records. Empty: the zone named by domain. In Argus Staging it is demo.<domain>, a zone of its own delegated from Argus Prod (infra/ACCOUNTS.md)."
}
variable "manage_dns" {
  type        = bool
  default     = true
  description = "false: make no DNS records here. Used by the stand-in demo in Argus Prod (infra/DEMO-FALLBACK.md): its address is moved by one reviewed change batch, so the machine is checked on its sslip.io name first and the move back is one batch too."
}
variable "deploy_role_name" {
  type        = string
  default     = "uptimo-deploy"
  description = "The GitHub Actions deploy role (made by infra/terraform). It may send the release command to this machine, so every main deploy moves the demo too (ADR 0190). Empty: no grant."
}
variable "reset_hour_utc" {
  type        = number
  default     = 21
  description = "Hour (UTC) of the nightly reset. 21:00 UTC is 02:30 in India."
}

provider "aws" {
  region = var.region
}

data "aws_caller_identity" "me" {}
data "aws_ecr_repository" "server" {
  name = var.server_repository
}
data "aws_ecr_repository" "web" {
  name = var.web_repository
}
data "aws_ecr_repository" "reader" {
  name = "uptimo-reader"
}
data "aws_ami" "al2023" {
  most_recent = true
  owners      = ["amazon"]
  filter {
    name   = "name"
    values = ["al2023-ami-2023.*-arm64"]
  }
}

locals {
  registry = split("/", data.aws_ecr_repository.server.repository_url)[0]
  sslip    = "demo.${replace(aws_eip.demo.public_ip, ".", "-")}.sslip.io"
  host     = var.domain != "" ? "demo.${var.domain}" : local.sslip
  # Caddy serves (and gets a certificate for) every name in this comma list; the sslip.io name keeps old links working.
  site_address = var.domain != "" ? "${local.host}, ${local.sslip}" : local.sslip
}

# In Argus Staging the records live in the demo's own zone (zone_name, made by infra/staging). Before that they lived in
# the zone made by infra/terraform (prod state). It was first added by hand on 16 Dec 2026;
# allow_overwrite lets the first apply take it over instead of failing on "already exists".
data "aws_route53_zone" "product" {
  count = var.domain != "" && var.manage_dns ? 1 : 0
  name  = var.zone_name != "" ? var.zone_name : var.domain
}
resource "aws_route53_record" "demo" {
  count           = var.domain != "" && var.manage_dns ? 1 : 0
  zone_id         = data.aws_route53_zone.product[0].zone_id
  name            = local.host
  type            = "A"
  ttl             = 300
  records         = [aws_eip.demo.public_ip]
  allow_overwrite = true
}

# Prospects' trials (infra/DEMO.md, "Prospect trials") live at <label>.demo.<domain>: one wildcard record sends every such name to this machine,
# so a new trial needs no DNS change. Caddy only answers (and gets a certificate for) the names of trials that exist.
resource "aws_route53_record" "demo_trials" {
  count           = var.domain != "" && var.manage_dns ? 1 : 0
  zone_id         = data.aws_route53_zone.product[0].zone_id
  name            = "*.${local.host}"
  type            = "A"
  ttl             = 300
  records         = [aws_eip.demo.public_ip]
  allow_overwrite = true
}

resource "aws_vpc" "demo" {
  cidr_block           = "10.50.0.0/24"
  enable_dns_support   = true
  enable_dns_hostnames = true
  tags                 = { Name = "argus-demo-vpc" }
}
resource "aws_internet_gateway" "demo" {
  vpc_id = aws_vpc.demo.id
  tags   = { Name = "argus-demo-igw" }
}
resource "aws_subnet" "demo" {
  vpc_id                  = aws_vpc.demo.id
  cidr_block              = "10.50.0.0/26"
  availability_zone       = "${var.region}${var.az_suffix}"
  map_public_ip_on_launch = true
  tags                    = { Name = "argus-demo-public" }
}
resource "aws_route_table" "demo" {
  vpc_id = aws_vpc.demo.id
  route {
    cidr_block = "0.0.0.0/0"
    gateway_id = aws_internet_gateway.demo.id
  }
}
resource "aws_route_table_association" "demo" {
  subnet_id      = aws_subnet.demo.id
  route_table_id = aws_route_table.demo.id
}

# Web and API only. No SSH: the machine is reached through SSM Session Manager.
resource "aws_security_group" "demo" {
  name        = "argus-demo"
  description = "Public web for the demo"
  vpc_id      = aws_vpc.demo.id
  ingress {
    from_port   = 443
    to_port     = 443
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
  }
  ingress {
    from_port   = 80
    to_port     = 80
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
  }
  egress {
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }
}

# Secrets are made here and read by the machine from Parameter Store; none is in the repo or in user data.
resource "random_password" "owner" {
  length  = 32
  special = false
}
resource "random_password" "api" {
  length  = 32
  special = false
}
resource "random_password" "logins" {
  length  = 16
  special = false
}
resource "aws_ssm_parameter" "secrets" {
  for_each = toset(["owner-password", "api-password", "demo-password"])
  name     = "/argus-demo/${each.key}"
  type     = "SecureString"
  value = {
    "owner-password" = random_password.owner.result
    "api-password"   = random_password.api.result
    "demo-password"  = random_password.logins.result
  }[each.key]
  # The value is only the first one. Moving the demo to another account copies the old password across by hand so the
  # presenter's login keeps working (infra/ACCOUNTS.md); a later apply must not put the random one back.
  lifecycle {
    ignore_changes = [value]
  }
}

resource "aws_iam_role" "demo" {
  name = "argus-demo"
  assume_role_policy = jsonencode({
    Version   = "2012-10-17"
    Statement = [{ Effect = "Allow", Principal = { Service = "ec2.amazonaws.com" }, Action = "sts:AssumeRole" }]
  })
}
resource "aws_iam_role_policy_attachment" "ssm" {
  role       = aws_iam_role.demo.name
  policy_arn = "arn:aws:iam::aws:policy/AmazonSSMManagedInstanceCore"
}
resource "aws_iam_role_policy" "demo" {
  role = aws_iam_role.demo.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      { Effect = "Allow", Action = "ecr:GetAuthorizationToken", Resource = "*" },
      {
        Effect   = "Allow"
        Action   = ["ecr:BatchGetImage", "ecr:GetDownloadUrlForLayer", "ecr:BatchCheckLayerAvailability", "ecr:DescribeImages"]
        Resource = [data.aws_ecr_repository.server.arn, data.aws_ecr_repository.web.arn, data.aws_ecr_repository.reader.arn]
      },
      {
        Effect   = "Allow"
        Action   = "ssm:GetParameter"
        Resource = "arn:aws:ssm:${var.region}:${data.aws_caller_identity.me.account_id}:parameter/argus-demo/*"
      },
    ]
  })
}
resource "aws_iam_instance_profile" "demo" {
  name = "argus-demo"
  role = aws_iam_role.demo.name
}

resource "aws_eip" "demo" {
  domain = "vpc"
  tags   = { Name = "argus-demo-eip" }
}

resource "aws_instance" "demo" {
  ami                    = data.aws_ami.al2023.id
  instance_type          = var.instance_type
  subnet_id              = aws_subnet.demo.id
  vpc_security_group_ids = [aws_security_group.demo.id]
  iam_instance_profile   = aws_iam_instance_profile.demo.name
  root_block_device {
    volume_size = 30
    volume_type = "gp3"
    encrypted   = true
  }
  metadata_options {
    http_tokens                 = "required"
    http_put_response_hop_limit = 1 # containers cannot reach the instance role
  }
  # First boot only: install Docker, drop the files, start the demo. Every release ships the current scripts anyway
  # (deploy.yml job "demo"), so a later change to them no longer replaces the machine: that wiped prospect trials, and
  # a size change (ADR 0166, t4g.large) must stay in place. The files are gzipped to stay under AWS's 16 KB limit.
  user_data_replace_on_change = false
  user_data = templatefile("${path.module}/user-data.sh.tftpl", {
    registry       = local.registry
    site_address   = local.site_address
    email          = var.billing_email
    region         = var.region
    image_tag      = var.image_tag
    reset_hour_utc = var.reset_hour_utc
    compose        = base64gzip(file("${path.module}/instance/docker-compose.yml"))
    reset          = base64gzip(file("${path.module}/instance/reset.sh"))
    update         = base64gzip(file("${path.module}/instance/update.sh"))
  })
  lifecycle {
    ignore_changes = [ami, user_data]
  }
  tags = { Name = "argus-demo" }
}
# Every main deploy moves the demo to the same release (deploy.yml job "demo"). The grant is this machine only:
# the deploy role can run a command here, never read the demo's passwords or touch its database directly.
data "aws_iam_role" "deploy" {
  count = var.deploy_role_name != "" ? 1 : 0
  name  = var.deploy_role_name
}
resource "aws_iam_role_policy" "deploy_demo" {
  count = var.deploy_role_name != "" ? 1 : 0
  role  = data.aws_iam_role.deploy[0].name
  name  = "argus-demo-release"
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect   = "Allow"
      Action   = ["ssm:SendCommand"]
      Resource = ["arn:aws:ssm:${var.region}::document/AWS-RunShellScript", aws_instance.demo.arn]
    }]
  })
}
resource "aws_eip_association" "demo" {
  instance_id   = aws_instance.demo.id
  allocation_id = aws_eip.demo.id
}

output "demo_url" {
  value = "https://${local.host}"
}
output "password_command" {
  value = "aws ssm get-parameter --with-decryption --name /argus-demo/demo-password --query Parameter.Value --output text"
}
output "public_ip" {
  value = aws_eip.demo.public_ip
}
output "instance_id" {
  value = aws_instance.demo.id
}
