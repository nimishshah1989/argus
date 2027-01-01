#!/usr/bin/env bash
# Writes app.env and migrate.env from the Secrets Manager secret. Never prints a value.
set -euo pipefail
UPTIMO_DIR="${UPTIMO_DIR:-/opt/uptimo}"
cd "$UPTIMO_DIR"
set -a; . ./.env; set +a

secret="$(aws secretsmanager get-secret-value --secret-id "$SECRET_ID" --region "$AWS_REGION" \
  --query SecretString --output text)"
umask 077
# AI_LOOKUP is left out on purpose: the online lookup stays hidden until it can prove its values (ADR 0384 item 7).
jq -er '"DATABASE_URL=" + .DATABASE_URL,
  (["APP_ENV","ANTHROPIC_API_KEY","AI_PROVIDER","AWS_BEARER_TOKEN_BEDROCK","AI_BEDROCK_REGION","SARVAM_API_KEY","AI_MODEL","AI_PRICE_INPUT_USD_PER_MTOK","AI_PRICE_OUTPUT_USD_PER_MTOK","AI_MAX_OUTPUT_TOKENS","AI_DEFAULT_MONTHLY_CAP_USD","AI_RESIDENCY_RECORD","AWS_LOOKUP_ACCESS_KEY_ID","AWS_LOOKUP_SECRET_ACCESS_KEY","AI_LOOKUP_MODEL","AI_LOOKUP_REGION","AI_PLATE_MODEL","VAPID_PUBLIC_KEY","VAPID_PRIVATE_KEY","VAPID_SUBJECT","ERASURE_HASH_KEY","SUPPORT_KEYS","PUBLIC_BASE_DOMAIN","GITHUB_REPORTS_REPO","GITHUB_REPORTS_TOKEN","GITHUB_REPORTS_BRANCH","AI_MANUALS_PROVIDER","AI_MANUALS_MODEL","AI_MANUALS_REGION","AI_MANUALS_RESIDENCY_RECORD","AI_MANUALS_PRICE_INPUT_USD_PER_MTOK","AI_MANUALS_PRICE_OUTPUT_USD_PER_MTOK"][]
   as $k | select(has($k) and .[$k] != "") | "\($k)=\(.[$k])")' <<<"$secret" > app.env
# The environment name comes from the secret, else from its id: only ".../staging" is staging.
if ! jq -e 'has("APP_ENV") and .APP_ENV != ""' <<<"$secret" >/dev/null; then
  case "$SECRET_ID" in */staging) echo "APP_ENV=staging" ;; *) echo "APP_ENV=production" ;; esac >> app.env
fi
# ROUTER_DATABASE_URL (import undo, D24) is an operator credential: migrate.env only, never app.env. On RDS the
# master login is the member of app_router, so it is the same login as MIGRATION_DATABASE_URL.
jq -er '"MIGRATION_DATABASE_URL=" + .MIGRATION_DATABASE_URL, "ROUTER_DATABASE_URL=" + .MIGRATION_DATABASE_URL,
  "APP_API_PASSWORD=" + .APP_API_PASSWORD' \
  <<<"$secret" > migrate.env
# The addresses Caddy answers for (infra/COMPANIES.md): Terraform keeps them in one parameter, so adding a company
# never touches the server's user data (changing it would replace the server). A missing parameter, or a server role
# that may not read it, keeps .env's value. Only host-name characters pass, so the value cannot inject a line.
SITE_PARAMETER="${SITE_PARAMETER:-/uptimo/site-address}"
if site="$(aws ssm get-parameter --name "$SITE_PARAMETER" --region "$AWS_REGION" \
  --query Parameter.Value --output text 2>/dev/null)"; then
  # The address the server was built with (its user data) stays first, so a wrong parameter cannot take the main
  # company's address away: one that does not start with it is ignored.
  if [[ "$site" =~ ^[a-z0-9.:,\ -]+$ ]]; then
    grep -q '^BASE_SITE_ADDRESS=' .env || printf 'BASE_SITE_ADDRESS="%s"\n' "${SITE_ADDRESS%%,*}" >> .env
    base="$(sed -n 's/^BASE_SITE_ADDRESS="\{0,1\}\([^",]*\).*/\1/p' .env)"
  fi
  if ! [[ "$site" =~ ^[a-z0-9.:,\ -]+$ ]]; then
    echo "site address parameter ignored: not a list of host names"
  elif [ -z "$base" ] || [ "${site%%,*}" != "$base" ]; then
    echo "site address parameter ignored: it must start with $base"
  else
    sed -i "s|^SITE_ADDRESS=.*|SITE_ADDRESS=\"$site\"|" .env
    echo "site addresses: $site"
  fi
fi
echo "env refreshed"
