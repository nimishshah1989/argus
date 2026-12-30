#!/usr/bin/env bash
# Upload the website (../../website) to its bucket and clear the CDN cache. Run after `terraform apply` here.
# Needs AWS credentials for the prod account, e.g. AWS_PROFILE=uptimo-prod ./deploy.sh
set -euo pipefail
cd "$(dirname "$0")"
bucket=$(terraform output -raw site_bucket)
dist=$(terraform output -raw distribution_id)
src=../../website
# Pages are re-checked on every visit; images, styles and scripts are kept for a day.
# Backups kept in the bucket (_backup-*, _v2-*, _live-*) are never deleted by --delete.
aws s3 sync "$src" "s3://$bucket" --delete --exclude "_backup-*" --exclude "_v2-*" --exclude "_live-*" --exclude "*.html" --cache-control "public,max-age=86400"
aws s3 sync "$src" "s3://$bucket" --exclude "*" --include "*.html" --cache-control "no-cache" --content-type "text/html; charset=utf-8"
aws s3 cp "s3://$bucket/site.webmanifest" "s3://$bucket/site.webmanifest" --metadata-directive REPLACE \
  --content-type "application/manifest+json" --cache-control "public,max-age=86400"
aws cloudfront create-invalidation --distribution-id "$dist" --paths "/*" --query 'Invalidation.Id' --output text
echo "Deployed to $(terraform output -raw site_url)"
