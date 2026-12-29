# The public marketing website at https://uptimo.parallaxindia.com (the apex of the product zone).
# It shares NOTHING with Cosmos, Resource or the demo: its own state file, a private S3 bucket behind CloudFront,
# and one small Lambda for the "Book a demo" form. A website change can never restart or touch an app server.
# The zone itself stays owned by infra/terraform; this stack only reads it and adds the apex records.
#
#   cd infra/website && terraform init -backend-config=backend.hcl && terraform plan && terraform apply
#   then ./deploy.sh   (uploads ../../website and clears the CDN cache)
#   Steps and checks: README.md in this folder.
terraform {
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = ">= 5.0"
    }
    archive = {
      source  = "hashicorp/archive"
      version = ">= 2.4"
    }
  }
  # Same state bucket as the prod stack, its own key: `terraform destroy` here cannot touch the app.
  backend "s3" {}
}

variable "region" {
  type    = string
  default = "ap-south-1"
}
variable "domain" {
  type        = string
  default     = "uptimo.parallaxindia.com"
  description = "The Route 53 zone (made by infra/terraform). The site answers at its apex."
}
variable "leads_email" {
  type        = string
  default     = "bhaven@parallaxindia.com"
  description = "Where each form entry is emailed. AWS sends one confirmation email first; entries arrive only after it is clicked."
}

provider "aws" {
  region = var.region
  default_tags { tags = { app = "uptimo-website" } }
}
# CloudFront only takes certificates from us-east-1.
provider "aws" {
  alias  = "us_east_1"
  region = "us-east-1"
  default_tags { tags = { app = "uptimo-website" } }
}

data "aws_caller_identity" "me" {}
data "aws_route53_zone" "main" { name = var.domain }

locals {
  site_bucket  = "uptimo-website-${data.aws_caller_identity.me.account_id}"
  leads_bucket = "uptimo-website-leads-${data.aws_caller_identity.me.account_id}"
}

# ---------- the site files ----------
resource "aws_s3_bucket" "site" { bucket = local.site_bucket }

resource "aws_s3_bucket_public_access_block" "site" {
  bucket                  = aws_s3_bucket.site.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_versioning" "site" {
  bucket = aws_s3_bucket.site.id
  versioning_configuration { status = "Enabled" }
}

resource "aws_cloudfront_origin_access_control" "site" {
  name                              = "uptimo-website"
  origin_access_control_origin_type = "s3"
  signing_behavior                  = "always"
  signing_protocol                  = "sigv4"
}

data "aws_iam_policy_document" "site_read" {
  statement {
    actions   = ["s3:GetObject"]
    resources = ["${aws_s3_bucket.site.arn}/*"]
    principals {
      type        = "Service"
      identifiers = ["cloudfront.amazonaws.com"]
    }
    condition {
      test     = "StringEquals"
      variable = "AWS:SourceArn"
      values   = [aws_cloudfront_distribution.site.arn]
    }
  }
}

resource "aws_s3_bucket_policy" "site" {
  bucket = aws_s3_bucket.site.id
  policy = data.aws_iam_policy_document.site_read.json
}

# ---------- certificate ----------
resource "aws_acm_certificate" "site" {
  provider          = aws.us_east_1
  domain_name       = var.domain
  validation_method = "DNS"
  lifecycle { create_before_destroy = true }
}

resource "aws_route53_record" "cert" {
  for_each = { for o in aws_acm_certificate.site.domain_validation_options : o.domain_name => o }
  zone_id  = data.aws_route53_zone.main.zone_id
  name     = each.value.resource_record_name
  type     = each.value.resource_record_type
  records  = [each.value.resource_record_value]
  ttl      = 300
}

resource "aws_acm_certificate_validation" "site" {
  provider                = aws.us_east_1
  certificate_arn         = aws_acm_certificate.site.arn
  validation_record_fqdns = [for r in aws_route53_record.cert : r.fqdn]
}

# ---------- CDN ----------
data "aws_cloudfront_cache_policy" "optimized" { name = "Managed-CachingOptimized" }
data "aws_cloudfront_cache_policy" "disabled" { name = "Managed-CachingDisabled" }
data "aws_cloudfront_origin_request_policy" "all_but_host" { name = "Managed-AllViewerExceptHostHeader" }
data "aws_cloudfront_response_headers_policy" "security" { name = "Managed-SecurityHeadersPolicy" }

resource "aws_cloudfront_distribution" "site" {
  enabled             = true
  is_ipv6_enabled     = true
  http_version        = "http2and3"
  comment             = "Uptimo website"
  aliases             = [var.domain]
  default_root_object = "index.html"
  price_class         = "PriceClass_200" # includes India edge locations

  origin {
    origin_id                = "site"
    domain_name              = aws_s3_bucket.site.bucket_regional_domain_name
    origin_access_control_id = aws_cloudfront_origin_access_control.site.id
  }

  # The form posts to /api/interest on the same address, so the page needs no cross-site rules.
  origin {
    origin_id   = "form"
    domain_name = replace(replace(aws_lambda_function_url.form.function_url, "https://", ""), "/", "")
    custom_origin_config {
      http_port              = 80
      https_port             = 443
      origin_protocol_policy = "https-only"
      origin_ssl_protocols   = ["TLSv1.2"]
    }
  }

  default_cache_behavior {
    target_origin_id           = "site"
    viewer_protocol_policy     = "redirect-to-https"
    allowed_methods            = ["GET", "HEAD"]
    cached_methods             = ["GET", "HEAD"]
    compress                   = true
    cache_policy_id            = data.aws_cloudfront_cache_policy.optimized.id
    response_headers_policy_id = data.aws_cloudfront_response_headers_policy.security.id
  }

  ordered_cache_behavior {
    path_pattern               = "/api/interest"
    target_origin_id           = "form"
    viewer_protocol_policy     = "https-only"
    allowed_methods            = ["GET", "HEAD", "OPTIONS", "PUT", "POST", "PATCH", "DELETE"]
    cached_methods             = ["GET", "HEAD"]
    cache_policy_id            = data.aws_cloudfront_cache_policy.disabled.id
    origin_request_policy_id   = data.aws_cloudfront_origin_request_policy.all_but_host.id
    response_headers_policy_id = data.aws_cloudfront_response_headers_policy.security.id
  }

  custom_error_response {
    error_code         = 403
    response_code      = 404
    response_page_path = "/index.html"
  }

  restrictions {
    geo_restriction { restriction_type = "none" }
  }

  viewer_certificate {
    acm_certificate_arn      = aws_acm_certificate_validation.site.certificate_arn
    ssl_support_method       = "sni-only"
    minimum_protocol_version = "TLSv1.2_2021"
  }
}

resource "aws_route53_record" "apex" {
  for_each = toset(["A", "AAAA"])
  zone_id  = data.aws_route53_zone.main.zone_id
  name     = var.domain
  type     = each.value
  alias {
    name                   = aws_cloudfront_distribution.site.domain_name
    zone_id                = aws_cloudfront_distribution.site.hosted_zone_id
    evaluate_target_health = false
  }
}

# ---------- the form: store a copy, email it ----------
resource "aws_s3_bucket" "leads" { bucket = local.leads_bucket }

resource "aws_s3_bucket_public_access_block" "leads" {
  bucket                  = aws_s3_bucket.leads.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_versioning" "leads" {
  bucket = aws_s3_bucket.leads.id
  versioning_configuration { status = "Enabled" }
}

resource "aws_sns_topic" "leads" { name = "uptimo-website-leads" }

resource "aws_sns_topic_subscription" "leads" {
  topic_arn = aws_sns_topic.leads.arn
  protocol  = "email"
  endpoint  = var.leads_email
}

data "aws_iam_policy_document" "assume_lambda" {
  statement {
    actions = ["sts:AssumeRole"]
    principals {
      type        = "Service"
      identifiers = ["lambda.amazonaws.com"]
    }
  }
}

resource "aws_iam_role" "form" {
  name               = "uptimo-website-form"
  assume_role_policy = data.aws_iam_policy_document.assume_lambda.json
}

data "aws_iam_policy_document" "form" {
  statement {
    actions   = ["s3:PutObject"]
    resources = ["${aws_s3_bucket.leads.arn}/entries/*"]
  }
  statement {
    actions   = ["sns:Publish"]
    resources = [aws_sns_topic.leads.arn]
  }
  statement {
    actions   = ["logs:CreateLogStream", "logs:PutLogEvents"]
    resources = ["${aws_cloudwatch_log_group.form.arn}:*"]
  }
}

resource "aws_iam_role_policy" "form" {
  role   = aws_iam_role.form.id
  policy = data.aws_iam_policy_document.form.json
}

resource "aws_cloudwatch_log_group" "form" {
  name              = "/aws/lambda/uptimo-website-form"
  retention_in_days = 30
}

data "archive_file" "form" {
  type        = "zip"
  source_file = "${path.module}/lambda/index.mjs"
  output_path = "${path.module}/.build/form.zip"
}

resource "aws_lambda_function" "form" {
  function_name                  = "uptimo-website-form"
  role                           = aws_iam_role.form.arn
  runtime                        = "nodejs22.x"
  handler                        = "index.handler"
  filename                       = data.archive_file.form.output_path
  source_code_hash               = data.archive_file.form.output_base64sha256
  timeout                        = 10
  memory_size                    = 256
  # No reserved concurrency: this account allows only 10 concurrent Lambdas in total, so AWS refuses any
  # reservation. Fake-entry floods are cut by the field checks and origin check; raise the account limit to add one.
  environment {
    variables = {
      LEADS_BUCKET = aws_s3_bucket.leads.id
      TOPIC_ARN    = aws_sns_topic.leads.arn
      SITE_HOST    = var.domain
    }
  }
  depends_on = [aws_cloudwatch_log_group.form]
}

resource "aws_lambda_function_url" "form" {
  function_name      = aws_lambda_function.form.function_name
  authorization_type = "NONE"
}

output "site_url" { value = "https://${var.domain}" }
output "site_bucket" { value = aws_s3_bucket.site.id }
output "distribution_id" { value = aws_cloudfront_distribution.site.id }
output "leads_bucket" { value = aws_s3_bucket.leads.id }

# A public function URL also needs a resource policy that lets anyone call it through the URL.
resource "aws_lambda_permission" "form_url" {
  statement_id           = "public-function-url"
  action                 = "lambda:InvokeFunctionUrl"
  function_name          = aws_lambda_function.form.function_name
  principal              = "*"
  function_url_auth_type = "NONE"
}
