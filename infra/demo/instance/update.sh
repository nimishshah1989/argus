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
# The manual reader (ADR 0166) has its own tag, services/reader's tree hash, shipped by deploy.yml as reader.tag.
# No reader.tag (a fresh demo): the reader stays off and the server gets no READER_URL.
reader="$(cat /opt/demo/reader.tag 2>/dev/null || true)"
case "$reader" in *[!A-Za-z0-9._-]*) echo "bad reader.tag"; exit 1 ;; esac
[ -z "$reader" ] ||
  aws ecr describe-images --region "$AWS_REGION" --repository-name uptimo-reader --image-ids imageTag="$reader" >/dev/null
sed -i "s/^IMAGE_TAG=.*/IMAGE_TAG=${tag}/" .env
sed -i '/^READER_TAG=/d;/^COMPOSE_PROFILES=/d;/^READER_URL=/d' .env
[ -z "$reader" ] ||
  printf 'READER_TAG=%s\nCOMPOSE_PROFILES=reader\nREADER_URL=http://reader:8090\n' "$reader" >> .env
docker image prune -af >/dev/null 2>&1 || true
exec /opt/demo/reset.sh release
