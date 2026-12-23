# Handoff: PM calendar month layout (ADR 0311)

Status: built on plan/pm-calendar-layout-seed (protected kit files, so a plan branch), on top of PR 1163's calendar
colours (8878abb02) and the ADR 0310 seed. Merge after 1163 and 1162.

- Done: aspectRatio 2.4 (rows 146 -> 82 px at 1440), `now` = plant today, past greyed / today ringed via dayCellClass,
  secondary-tier arrow buttons via the theme's button variables, mouse sizes, title size, phone chips icon-above-code.
- Checked locally: ui:check 0, typecheck clean, vitest ui + pm-calendar 550 passed, prettier clean; desk 1440 and
  iPhone 13 screenshots (/mnt/project-files/design-rhythm/pm-calendar-*.jpg), no sideways scroll at 390 px.
- Not checked: dark mode, Gujarati, a month with 6+ chips on one day.
- Trap: the library sets each week row's flex-basis inline from aspectRatio; change the option, not CSS.
