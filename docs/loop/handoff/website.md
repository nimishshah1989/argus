# Handoff: public website v3 at uptimo.parallaxindia.com (30 Dec 2026)

- `website/` is now the 12-page design C site (dark, story first): index, breakdowns, pm, machines, chat, costs,
  safety, who, and four role pages under "Who it's for": operators, supervisors, technicians (with engineers),
  plant-heads. Plain HTML/CSS/JS, no build. Each page: a film scene hero, then a bento of moving app screens
  (step players with highlight boxes), then the "Book a demo" form.
- Decision (Nimish, 30 Dec 08:29 IST "go ahead and build it out"; 30 Dec 05:02Z go-live yes; role pages asked
  04:35Z). The old one-page site (commit d7203b4) is the rollback.
- Screens: demo company only. The role pages and Breakdowns follow one daytime stop (VC-07, BD-0559, 10:11 to
  10:23 IST) acted out on a local copy of the demo. Claims follow the marketing claims list (no result numbers,
  phone app "In testing", voice "Hindi or English, or your own language on request").
- Colours: every colour is in `website/tokens.css`; `site.css` uses only `var(--…)` (loop-guard rule).
- `infra/website/deploy.sh`: the `--delete` sync now skips the backups kept in the bucket (`_backup-*`, `_v2-*`,
  `_live-*`). Before this change a deploy would have deleted them.
- Checked here: every card's resting frames at 1440 and 390 (Playwright), full pages at 1440, pixel-identical
  render after the token move and after prettier; eslint and prettier clean on `website/`.
- Not checked here: the deploy itself and the live form POST (they run from Nimish's Mac with AWS access; see
  `infra/website/README.md`).
- Open: the manpower planner and "who responded" views are left off (empty or broken on the demo); a clean full
  film for a "Watch a factory day" button is not ready.
