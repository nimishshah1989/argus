# Handoff: Desk Actions board (S88, ADR 0350)

- Done: `actions.board` right (supervisor and up by default; Desk sub-right "Actions board" on People); `GET /api/v1/desk/actions` (board without good news, Team Focus value from the same loaded plant, month notes); nudge answer/reopen/accept and Team Focus notes accept `actions.board` or Analytics; `/desk/actions` tab with the card board and "Give to someone" (Action Center's own form).
- Checked locally: a supervisor with Analytics off gets the board (200) and is refused Analytics (403 on figures and the Action Center); giving a nudge and a Team Focus action saves and the card shows the owner; gallery desk-order and board-settings-order pass.
- Seed: plan/desk-actions-seed (ADR 0350, wireframe S88 + approval, capability, route count 353, Desk tab pins).
- Watch: switching Analytics off also hides Today, Breakdowns, Machines, PM, Team and Reports from the side menu for that level (existing behaviour of the Analytics switch). Told Nimish.
- Unverified: server suite (Docker) only in CI.
