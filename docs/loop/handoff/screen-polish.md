# Handoff: Polish of 1 Jan new screens (1 Jan 2027)

- Done: My requests as rows with a kind mark (leave = new kit calendar icon, travel = rupee), status pill by the title, one quiet line, buttons right, empty lines with an icon and New request. Travel: status and For picker on the month line, only Sent back stays a red notice, remark/worth/Send on one row, claim page headed by the month. Plant tasks page hides unused columns and shows a repeat mark; the Work card heads a task with no place "Plant task"; Open › Work now finds a task raised ahead of its day (useOpenTaskItems). Kit: DataTable `words.empty` draws title + one line instead of heads and a zero total; phone card tables' Total row no longer overlaps.
- Approval: Nimish, 1 Jan 12:10 UTC, card "Approve the tidier look for requests, travel and plant tasks?" -> "Approve, go live" (noted in design/approved.json for S92, S95, S96, S97).
- Seed: plan/screen-polish-seed (calendar icon in protected icons.tsx, scope rows in desk/travel/approvals, approval notes).
- Checked: typecheck, eslint on changed files, ui:check 0, vitest 847 tests in travel/desk/plant-tasks/approvals/ui/v2/shared; local real-app walk with before/after pictures (laptop and 390 px phone).
- Unverified: e2e and gallery suites (CI). Gujarati for the three new travel keys: they fall back to English until translated.
- Not done here: the Actions badge counting travel claims belongs to the travel thread.
- Follow-up (PR after 1357): a travel claim's trail on My requests reads "Tarak P approved" like leave's, not "Approved by Tarak P, approved".
