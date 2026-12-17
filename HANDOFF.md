# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-16 · **By:** project thread "Keep demo in sync with Cosmos" · **Branch:** plan/demo-follows-deploy

## The demo follows every release (ADR 0190)

- Nimish, 16 Dec 21:10Z: whatever ships to Cosmos must ship to the demo, always. Until now the demo was pinned and moved by hand, so it drifted (old sign-in, no red button).
- `deploy.yml` job `demo` (needs the Cosmos job): ships `infra/demo/instance/*` to `/opt/demo`, runs `update.sh <tag>` through SSM on the `argus-demo` instance (retries while a nightly reset holds the lock), then checks `https://demo.uptimo.parallaxindia.com/api/v1/health` reports that commit. Rollback dispatches do not touch the demo.
- Permission: `infra/demo/main.tf` gives the deploy role (`deploy_role_name`, default `uptimo-deploy`) `ssm:SendCommand` on the demo instance only (inline policy `argus-demo-release`). It exists only after `terraform apply` in `infra/demo`; until then the demo job fails with AccessDenied.
- `terraform apply` in `infra/demo` also replaces the demo instance (user data changed in PR 1012 and here); set `image_tag` to the running release first. The first reset rebuilds the demo company (~10 min down).
- Demo moved by hand to release 1b983ffd on 16 Dec ~21:25Z (update.sh via SSM from Nimish's Mac): health ok, 29/29 migrations, 0 breakdowns dated today.

## Still open

- `docs/DEMO-SCRIPT.md` is stale (says chat is not built; audit pack is under Settings, not Reports). The presenter guide for Bhaven is the Claude Doc "Uptimo demo: guide for Bhaven".
- Demo has no voice, AI or push keys (AI runs in sample mode).
- The cosmos.3-108-95-203.sslip.io health URL in CLAUDE.md is dead (old account); the live one is https://cosmos.uptimo.parallaxindia.com/api/v1/health.
