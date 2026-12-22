#!/usr/bin/env bash
# update.sh <image tag>: moves the demo to another release (a commit SHA in the registry). Keeps the demo company and
# everyone's sign-ins (reset.sh release); the nightly reset is what rebuilds the company.
set -euo pipefail
cd /opt/demo
tag="${1:?usage: update.sh <image tag>}"
case "$tag" in *[!A-Za-z0-9._-]*) echo "bad tag"; exit 1 ;; esac
set -a; . ./.env; set +a
aws ecr describe-images --region "$AWS_REGION" --repository-name uptimo-server --image-ids imageTag="$tag" >/dev/null
aws ecr describe-images --region "$AWS_REGION" --repository-name uptimo-web --image-ids imageTag="$tag" >/dev/null
sed -i "s/^IMAGE_TAG=.*/IMAGE_TAG=${tag}/" .env
docker image prune -af >/dev/null 2>&1 || true
exec /opt/demo/reset.sh release
