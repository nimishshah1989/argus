# Three stages; only the last ships. See the notes at each stage for what goes in and why.

# 1. build: the whole workspace with dev tools, to bundle the server (scripts/build-server.ts ->
#    apps/server/dist/server.mjs). Runs on the build machine's own architecture: the bundle is plain JS, and the
#    cross-arch (QEMU) `pnpm install` of every dev tool is the step that once died with "Illegal instruction".
FROM --platform=$BUILDPLATFORM node:24-alpine AS build
RUN corepack enable
WORKDIR /app
COPY . .
RUN pnpm install --frozen-lockfile && pnpm build:server

# 2. app: production dependencies of the root and the server only (no web app, no test or lint tools), plus the
#    sources that deploy runs inside the image with tsx: scripts/migrate.ts (and --pending), scripts/pdf-smoke.ts,
#    scripts/restore-check.ts, apps/server/src/seed/history-load.ts (reads fixtures/answer-key/input.json),
#    tools/load-legacy.ts. tsx and pg are root `dependencies` for that reason. Health reads packages/db/migrations.
FROM node:24-alpine AS app
RUN corepack enable
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
COPY packages/db/package.json packages/db/
COPY packages/domain/package.json packages/domain/
COPY packages/shared/package.json packages/shared/
RUN pnpm install --frozen-lockfile --prod --filter uptimo --filter '@uptimo/server...' \
  && rm -rf apps/web /root/.cache /root/.local/share/pnpm
COPY tsconfig.json ./
COPY packages packages
COPY apps/server apps/server
COPY scripts scripts
COPY tools tools
COPY fixtures/answer-key/input.json fixtures/answer-key/
COPY --from=build /app/apps/server/dist apps/server/dist

# 3. runtime
FROM node:24-alpine

# Chromium makes the report PDFs (CHROMIUM_PATH); the Noto fonts shape Gujarati and Devanagari, and
# font-noto the Latin text. Package names checked against Alpine 3.22 and 3.23, aarch64 (13 Nov 2026).
# `apk upgrade` takes the base image's own packages (busybox, which the health check's wget needs) to their patched
# versions. npm, npx, corepack and yarn ship with the node image but nothing here runs them; Trivy found 22 high CVEs
# in npm's bundled tar alone, so they leave the image (ADR 0240).
RUN apk upgrade --no-cache \
  && apk add --no-cache chromium font-noto font-noto-gujarati font-noto-devanagari \
  && rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack /opt/yarn-* \
    /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack /usr/local/bin/yarn /usr/local/bin/yarnpkg \
  && test -x /usr/bin/chromium \
  && fc-list :lang=gu family | grep -q . \
  && fc-list :lang=hi family | grep -q .

WORKDIR /app
COPY --from=app /app /app

# The server runs as the image's own non-root user. It writes nowhere but /tmp (Chromium's scratch folder
# per PDF, tsx's cache) and its HOME. Chromium keeps its sandbox off (--no-sandbox in pdf.ts) because the
# Docker default seccomp profile blocks the user namespaces the sandbox needs; see docs/decisions/D25.
ENV NODE_ENV=production PORT=3001 CHROMIUM_PATH=/usr/bin/chromium
USER node
EXPOSE 3001
CMD ["node", "apps/server/dist/server.mjs"]
