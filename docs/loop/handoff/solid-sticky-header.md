# Handoff: solid sticky header (22 Dec 2026)

- Fault: on every page, text showed through the sticky header behind the title when scrolling (worst in dark mode on Desk/Floor). Cause: `--color-v2-glass` was white at 78% (dark: 80%) plus a blur.
- Fix: `--color-v2-glass` 0.95 in light and dark (`apps/web/src/ui/tokens.css`). The same token also backs the chart tooltips (`cards.css` `.v2-glass-tip`) and bubble-plot labels (`bubble.css`): both just get more solid.
- Checked: `apps/web/src/ui` tests (94 files, incl. contrast and tokens) pass; before/after pictures, phone and desktop, light (Dashboard) and dark (Desk), in /mnt/project-files/bug-sweep-22dec/header-compare-*.png.
- Waiting: tokens.css is protected, so loop-guard is red on this claude/ branch. Needs Nimish's yes, then a plan/ branch (or he merges it as is).
