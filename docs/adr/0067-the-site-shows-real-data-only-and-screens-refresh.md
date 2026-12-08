# 0067 — The site shows real data only

Date: 8 Dec 2026 · Decided by: Nimish ("everything related to some kind of demo data should be out … one site which opens up to real data … it should be able to refresh live", 8 Dec), after he opened `/gallery?view=v2-dashboard` on staging and read the kit demo's fixed "Friday 20-Nov-2026" as the plant's dashboard.

## Context

- Staging was built with `VITE_GALLERY: 'on'` (`deploy.yml`), so `/gallery` served every v2 screen on frozen fixtures and invented plants. It looks like the real app, so testers mistake it for the plant.
- Even with the gallery off, each screen's `frozen` provider in `screens/v2/<screen>/register.ts` was a dynamic `import()` of its fixture. Those chunks shipped and the service worker precached them on every phone (119 precache entries; 33 of them fixtures, answer-key sources and stand-ins, about 860 KB).
- Most analytics screens already load again when the figures refresh (`useRefreshOnFigures`, `live.tsx`; the Dashboard and Action Center on their own 30 s tick). The Machine page did not: it showed what it read when it opened.

## Decision

1. **No gallery on the deployed site.** `deploy.yml` builds the web app without `VITE_GALLERY`. `/gallery` on staging answers "Not found". The gallery stays a dev-only page (Vite dev server, `playwright.gallery.config.ts`), where it serves as the test fixture for the kit.
2. **No fixture code ships.** Every `frozen:` entry is written as `import.meta.env.DEV || import.meta.env.VITE_GALLERY === 'on' ? … : undefined`, inline in its own `register.ts`. Vite writes the value in at build time and the bundler drops the import. The check has to be inline: a shared constant imported from another file is not folded, and the chunks still ship (tried, measured).
3. **The Machine page refreshes like the rest.** It loads again whenever the figures refresh and keeps the last good page meanwhile (`useKept`); the route keys it by machine, so another machine never shows the last one.

## Consequences

- Proof, once #880 (the code) is merged with this: `pnpm build:web` without `VITE_GALLERY` has no `fixture-*`, `source-*`, `frozen-*` chunks; none of "Arjun V", "20-Nov-2026", "Stop axis motor", "VC-67", "Person 11" is in `dist/`; the service worker precaches 86 entries, down from 119.
- How fresh: the figures are read again every 30 s; the server serves its kept run and, when the data changed, queues a warm job (`served.ts`, ADR 0024). A breakdown counts once its report is written; an open screen then shows it within about a minute.
- The figures themselves counted history rows only outside A1 (ADR 0064); ADR 0068 makes the app's own breakdowns on production machines count in every figure that read history rows, except the Shift KPIs platform column.
- Test fixtures and the answer key stay in the repository. They are the proof the engine's numbers are right, and they never reach the site.

## Cost if wrong

Put `VITE_GALLERY: 'on'` back on the `pnpm build:web` step in `deploy.yml`. Drop `useRefreshOnFigures` from `machine/Page.tsx`.
