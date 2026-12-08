# 0067 — The site shows real data only; open screens refresh themselves

Date: 8 Dec 2026 · Decided by: Nimish ("everything related to some kind of demo data should be out … one site which opens up to real data … it should be able to refresh live", 8 Dec), after he opened `/gallery?view=v2-dashboard` on staging and read the kit demo's fixed "Friday 20-Nov-2026" as the plant's dashboard.

## Context

- Staging was built with `VITE_GALLERY: 'on'` (`deploy.yml`), so `/gallery` served every v2 screen on frozen fixtures and invented plants. It looks like the real app, so testers mistake it for the plant.
- Even with the gallery off, each screen's `frozen` provider in `screens/v2/<screen>/register.ts` was a dynamic `import()` of its fixture. Those chunks shipped and the service worker precached them on every phone (119 precache entries; 33 of them fixtures, answer-key sources and stand-ins, about 860 KB).
- v2 screens loaded their figures once on opening (`useScreenModel`). A ticket raised on the floor showed on an open analytics screen only after a reload.

## Decision

1. **No gallery on the deployed site.** `deploy.yml` builds the web app without `VITE_GALLERY`. `/gallery` on staging answers "Not found". The gallery stays a dev-only page (Vite dev server, `playwright.gallery.config.ts`), where it serves as the test fixture for the kit.
2. **No fixture code ships.** Every `frozen:` entry is written as `import.meta.env.DEV || import.meta.env.VITE_GALLERY === 'on' ? … : undefined`, inline in its own `register.ts`. Vite writes the value in at build time and the bundler drops the import. The check has to be inline: a shared constant imported from another file is not folded, and the chunks still ship (tried, measured).
3. **Open screens refresh.** `useScreenModel` (`screens/v2/data.ts`, through `keepFresh`) reads again every 30 s while the tab is visible, and as soon as the tab comes back. It keeps the figures on screen while it reads, swaps them only when the answer changed, keeps them when a background read fails, and recovers a page whose first read failed. The gallery and test-supplied providers load once.

## Consequences

- Proof: `pnpm build:web` without `VITE_GALLERY` has no `fixture-*`, `source-*`, `frozen-*` chunks; none of "Arjun V", "20-Nov-2026", "Stop axis motor", "VC-67", "Person 11" is in `dist/`; the service worker precaches 86 entries, down from 119. `apps/web/src/screens/v2/data-refresh.test.ts` covers the refresh rules.
- How fresh: the server serves its kept figures run and, when the data changed, queues a warm job (`served.ts`, ADR 0024). After a ticket is raised, an open screen shows it on the second refresh at most, so within about a minute.
- Not solved here: Dashboard, A2, A3, A10, registers, age, machine page, compare and the data checklist still count history rows only (ADR 0064). A breakdown raised in the app since cutover does not move those figures however often they refresh. That is the next change.
- Test fixtures and the answer key stay in the repository. They are the proof the engine's numbers are right, and they never reach the site.

## Cost if wrong

Put `VITE_GALLERY: 'on'` back on the `pnpm build:web` step in `deploy.yml`. Pass a provider to `useScreenModel`, or drop the document argument to `keepFresh`, to stop refreshing.
