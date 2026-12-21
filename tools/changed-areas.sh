#!/bin/sh
# Which CI suites a pull request can exercise, from the paths it touches.
# Usage: bash tools/changed-areas.sh <changed path>...
# Prints one line, `server=false web=true gallery=false browser_all=false`. No arguments means nothing changed.
# browser_all: run the phone and Gujarati browser projects too, not only desktop (ADR 0248).
# The ci.yml `changes` job fails OPEN when the diff itself is unavailable, so this script stays dumb.
set -eu

server=false
web=false
gallery=false
browser_all=false

for path in "$@"; do
  # A root manifest, lockfile or compiler config can break every suite, so it gates all three.
  # The no-slash guard keeps a nested config (apps/web/vite.config.ts) in its own suite.
  case "$path" in
    */*) ;;
    package.json | package-lock.json | pnpm-lock.yaml | tsconfig*.json | *.config.ts)
      server=true
      web=true
      gallery=true
      ;;
  esac
  # tools/ is tested by loop-tests on every PR, so it no longer runs the server suite (ADR 0248).
  case "$path" in
    apps/server/* | packages/* | scripts/* | *.sql) server=true ;;
  esac
  case "$path" in
    apps/web/* | packages/shared/src/* | playwright.config.ts) web=true ;;
  esac
  case "$path" in
    apps/web/src/ui/* | apps/web/src/gallery/* | apps/web/src/patterns/* | apps/web/e2e/gallery/* | packages/shared/src/i18n/* | *__screenshots__/*) gallery=true ;;
  esac
  # Only screens and paperwork leave the phone and Gujarati journeys to the main run (ADR 0248).
  case "$path" in
    apps/web/src/screens/* | docs/* | changes/* | wiki/* | design/* | .claude/* | tools/*) ;;
    */*) browser_all=true ;;
    *.md) ;;
    *) browser_all=true ;;
  esac
done

printf 'server=%s web=%s gallery=%s browser_all=%s\n' "$server" "$web" "$gallery" "$browser_all"
