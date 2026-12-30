# 0351 — Settings: one menu by task, in the app menu's place

Date: 29 Dec 2026 · Thread "Make every settings page clear and working". Nimish asked for Settings "properly classified under the right heads with each heads in proper bold and right page/sub-page structure" (09:33Z) and approved seven headings (09:36Z, "go ahead and build this out asap and get it live"). At 09:51Z he asked why Settings showed the main menu, the Settings menu and the page side by side.

## Decision

1. **Seven bold headings by what a person is trying to do:** Company (setup, details, Data checklist), Machines (machines with areas and groups, services), PM (PM types and plans), Breakdowns and alerts (Severity and SLA, Emergencies, escalation ladder, part and fault words), People (people and access, shifts and duty roster, approvals), Words and lists (lists, translations), Records (audit trail and audit pack, background jobs).
2. **One row per entry; related pages are tabs above the page** (kit `Segmented`): Company details | Figures and targets, Machines | Areas and groups, PMs per machine type | PM plans, The plant's own words | Learned words to approve, People | Who sees what, Shifts | Duty roster, Audit trail | Audit pack. Logins open from the People list, not a tab.
3. **Old addresses stay.** `/settings/<page>` opens the same page with its entry marked. No route changes.
4. **"Find a setting"** at the top of the menu matches entry names, tab names and each page's "What this page is" line.
5. **Inside Settings, its menu takes the app menu's place** (`Shell` `rail` prop): Back at the top returns to the last page outside Settings in this tab (Today if none), the Desk at the foot. A phone opens the same menu from the header's menu button.
6. **The open entry is marked lightly** (white row, bold, an accent bar on its left), so it never looks like the Desk button.

## Why

- The old menu listed 25 pages under headings that mixed tasks with storage (Glossary apart from fault words, Duty roster apart from Shifts, PM split across two headings).
- Three columns (app menu, Settings menu, page) left a busy table about 1,100 px at laptop width.

## Consequences

- Gallery `board-settings-order` pins every Settings screen with the new frame (`settingsShell`).
- Kit change: `Shell` takes an optional `rail`; `.v2-crud-actions` aligns a button to the bottom of a labelled field beside it instead of stretching it.
