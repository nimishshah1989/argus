# Real customer files outside git (ADR 0241): they sit under private-data/ in the backups bucket (private, encrypted,
# versioned, TLS only; the 91-day expiry covers dumps/ only). CI reads them with this role and nothing else.
# Apply only after the GitHub repository is private: the role trusts this repository's pull requests, and while the
# repository is public anyone can open one.

locals {
  github_sub = var.github_sub_prefix != "" ? var.github_sub_prefix : "repo:${var.github_org}/${var.github_repo}"
}

resource "aws_iam_role" "private_data_reader" {
  name = "${var.app}-private-data-reader"
  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Principal = { Federated = aws_iam_openid_connect_provider.github.arn }
      Action    = "sts:AssumeRoleWithWebIdentity"
      Condition = {
        StringEquals = { "token.actions.githubusercontent.com:aud" = "sts.amazonaws.com" }
        StringLike   = {
          "token.actions.githubusercontent.com:sub" = ["${local.github_sub}:pull_request", "${local.github_sub}:ref:refs/heads/main"]
        }
      }
    }]
  })
}

resource "aws_iam_role_policy" "private_data_reader" {
  role = aws_iam_role.private_data_reader.id
  name = "${var.app}-private-data-read"
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      { Effect = "Allow", Action = ["s3:GetObject"], Resource = "${aws_s3_bucket.backups.arn}/private-data/*" },
      {
        Effect    = "Allow"
        Action    = ["s3:ListBucket"]
        Resource  = aws_s3_bucket.backups.arn
        Condition = { StringLike = { "s3:prefix" = ["private-data/*"] } }
      },
    ]
  })
}

output "private_data_role_arn" { value = aws_iam_role.private_data_reader.arn }
