#!/usr/bin/env bash
# Fetch the real customer files from the private bucket into .private-data/ (ADR 0241). Needs AWS credentials that
# may read s3://$PRIVATE_DATA_BUCKET/private-data/ (CI uses the read-only role; a person uses their own profile).
set -euo pipefail
: "${PRIVATE_DATA_BUCKET:?name of the private bucket (terraform output backup_bucket)}"
dest="${ARGUS_PRIVATE_DATA:-$(cd "$(dirname "$0")/.." && pwd)/.private-data}"
aws s3 sync --only-show-errors "s3://$PRIVATE_DATA_BUCKET/private-data/" "$dest/"
echo "private data: $(find "$dest" -type f | wc -l) files in $dest"
