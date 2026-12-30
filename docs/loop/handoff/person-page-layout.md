# Handoff: person page access boxes (30 Dec 2026)

- Cause: the 29 Dec People list restyle (PR 1250) rewrote `settings-people/people.css`, dropped every rule for the
  person's own page and reused `.v2-people-area` (the list's Access label: inline-flex, centred, nowrap). That class is
  also the person page's area fieldset, so each Floor/Desk/Analytics/Settings box stacked full width with centred
  contents.
- Fix (CSS only): the list rule is scoped to `.v2-people-access .v2-people-area`; the person page rules are back
  (boxes side by side from 220 px each, left aligned, level radios spaced, buttons spaced), tick rows sit flush because
  each is already a 52 px tap target. Words, order, controls and behaviour unchanged.
- Checked: before/after at 1280 px and 390 px in the gallery harness (plant mock + one person); `pnpm ui:check`,
  prettier. Not checked here: full e2e/gallery (CI runs them).
- Pictures: /mnt/project-files/person-page/ (project files).
