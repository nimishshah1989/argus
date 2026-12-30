# Every other paying company on this server (infra/COMPANIES.md). Each label is a company's slug and gets the address
# `<label>.<domain>`; the first label of an address picks the company (tenantSlugFromHost). The main company keeps
# site_label. Adding a label adds one DNS record and changes the parameter below; it never replaces the server,
# because the server reads the parameter on every release (instance/refresh-env.sh) instead of its user data.
variable "companies" {
  type    = list(string)
  default = []
  validation {
    condition     = alltrue([for c in var.companies : can(regex("^[a-z][a-z0-9-]{1,28}[a-z0-9]$", c)) && !contains(["demo", "www", "api", "app", "admin", "mail", "staging", "status", "support"], c)])
    error_message = "Each company is a slug: 3 to 30 small letters, digits and dashes, starting with a letter, and not a name kept for the product (demo, www, api, ...)."
  }
}

locals {
  company_hosts = var.domain == "" ? [] : [for c in var.companies : "${c}.${var.domain}"]
  # What Caddy answers for, comma-separated (Caddy reads `a, b` as two site addresses and gets a certificate for each).
  site_addresses = var.enable_https ? join(", ", concat([local.site_host], local.company_hosts)) : ":80"
}

resource "aws_route53_record" "company" {
  for_each = var.domain == "" ? toset([]) : toset(var.companies)
  zone_id  = aws_route53_zone.main[0].zone_id
  name     = "${each.value}.${var.domain}"
  type     = "A"
  ttl      = 300
  records  = [aws_eip.server.public_ip]
}

resource "aws_ssm_parameter" "site_address" {
  name  = "/${var.app}/site-address"
  type  = "String"
  value = local.site_addresses
}

resource "aws_iam_role_policy" "server_site_address" {
  role = aws_iam_role.server.id
  name = "${var.app}-server-site-address"
  policy = jsonencode({
    Version   = "2012-10-17"
    Statement = [{ Effect = "Allow", Action = ["ssm:GetParameter"], Resource = aws_ssm_parameter.site_address.arn }]
  })
}

output "site_addresses" { value = local.site_addresses }
