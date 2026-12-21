# Load test on a Cosmos-sized plant

Proves (or disproves) "every page answers in under 1 s at p99 with about three times a busy plant's traffic", on
invented data the size of Cosmos. **Never run it against Cosmos or any real plant.** The script refuses a host that
is not local unless `ALLOW_HOST` names it, and refuses any URL or host containing "cosmos".

## What is in here

- `pnpm load:plant`: the demo company grown to Cosmos's size: 195 machines (Cosmos 196), about 6,300 invented
  breakdowns over two years (Cosmos 6,451 tickets), the demo's 19 logins, PM plans for every machine, open tickets,
  spares, PM visits and a shared dashboard. Same generator as `pnpm demo:create` (shapes from Cosmos aggregates only,
  every name and text invented), with `--machines N --years N`. Builds in about a minute. Like the demo, it refuses a
  database that holds any other company, and refuses `APP_ENV=staging|production`.
- `pages.js`: what each page reads when it opens, recorded from a production build in a real browser, and which pages
  each role opens how often (an assumption, see below).
- `k6-plant.js`: the traffic. Each virtual user is one person with Uptimo open: opens a page (shell reads, then the
  page's own, in parallel like a browser), stays 20-60 s while it polls like the app does (active emergencies every
  5 s, figures version every 5 s on analytics pages, every other read every 30 s), opens the next. Figures ETags are
  kept, so a second open gets a 304 like a browser. `COLD=6` adds six simultaneous figures reads for dates nothing was
  worked out for, every `COLD_EVERY` seconds (the 21 Dec 11:45 IST freeze).

## Pass mark

`page_ms{page:...}` p99 under 1,000 ms for every page, `poll_ms` p99 under 1,000 ms, under 1% failed requests. k6
exits non-zero when any is crossed. `cold_figures_ms` is reported, not judged: a cold read waits for the worker by
design (PR 1050); the test judges whether everyone else stays fast meanwhile.

## Run it (a sandbox or a throwaway server, never a real plant)

1. Postgres 16 with an owner login, an empty database: `pnpm migrate` with `MIGRATION_DATABASE_URL` and
   `APP_API_PASSWORD`.
2. `DATABASE_URL=<app_api url> DEMO_PASSWORD=<12+ chars> pnpm load:plant`.
3. Start the server as on Cosmos, an API and a worker: `ROLE=api PORT=3000` and `ROLE=worker`, both
   `node --import tsx apps/server/src/index.ts`. To mimic Cosmos's box, pin both to two CPUs
   (`taskset -c 0,1`; Cosmos is an m6g.large) and Postgres to one (`taskset -pc 2 <pid>`; Cosmos uses a
   db.t4g.micro). k6 on the remaining CPU.
4. Optional, to update `pages.js` from a recording: `vite build`, `vite preview` with `/api` proxied to the API,
   open each page with Playwright, log requests under `/api/`, and update the matching `PAGES` entries by hand.
5. `k6 run -e PASSWORD=<DEMO_PASSWORD> -e USERS=78 -e DURATION=8m [-e COLD=6] tools/load/k6-plant.js`
   (`BASE_URL` defaults to `http://127.0.0.1:3000`, `HOST` to `demo.localhost`).

## How many users is "3x"

Cosmos's own logs (16-21 Dec) hold about 24,400 requests in five days, half of them the 5 s emergency poll: on
average well under one person with the app open at a time. That is a plant still starting to use it, not a
busy one. So the test does not scale today's traffic; it takes **every one of Cosmos's 26 logins open at once all
shift** as "busy" (`USERS=26`) and three times that (`USERS=78`) as the pass mark. Who opens which page how often
(`ROLES` in `pages.js`) is an assumption, not a measurement: Cosmos's logs do not say which page a request came from.

## Known differences from Cosmos

- The Desk team view's list is read to its end on every open and every 30 s refetch. The app stops once a page is
  all older than 30 days, which never happens on freshly imported history (ordered by last change, all changed on
  import day). That matches this plant and, I expect, Cosmos until about mid-January; later it overstates that page.
- Results of the first run: `results-2026-12-21.md`.

- Cosmos's data also holds events, chat, glossary readings and older legacy rows the generator does not make; its
  figures engine has taken 15-20 s per cold run there (six at once, two CPUs) against 3.5-4 s here alone.
- The API is reached directly, without Caddy: no TLS, no compression. Reply sizes are real (the figures reply is about
  6.6 MB of JSON before compression), but download time to a phone is not part of `page_ms`.
- One sandbox CPU is not a db.t4g.micro (2 burstable vCPUs, 1 GB, about 100 MB free on Cosmos).
