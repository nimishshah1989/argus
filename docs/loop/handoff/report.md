# Handoff: report an app problem or idea from the app (Nimish, 22 Dec)

## Done

- "App problem or idea" in the account menu (desk profile menu and the floor's account sheet; not for the wall
  board or support sign-ins) opens `/report` (screen S75): kind (problem, new idea, change), words, up to 3
  pictures (shrunk to JPEG ≤1600 px, ≤1.5 MB on the phone), what is sent with it, and "Your reports".
- Saved first in `feedback_report` (migration 0130, ADR 0285); a worker (`feedback.send`, every 2 min) files a
  GitHub issue with retries (2, 4, 8 … min, at most 6 h apart, never gives up). Pictures are committed to the
  reports repo and linked from the issue (GitHub has no documented API to upload issue images).
- It sends nothing until `GITHUB_REPORTS_REPO` + `GITHUB_REPORTS_TOKEN` are set, and never to a public repo.
  While the server holds reports (no key, public repo, GitHub refusing, or the plant's oldest unsent report is
  over 10 min old) the sent card says they are kept and wait. With a key set, a report waiting over an hour writes
  one `reports-stuck` alarm line per plant each hour (`feedback-held.test.ts`).
- The demo's nightly rebuild carries unsent reports across, matched by login name. Proven end to end on a real
  rebuild by `apps/server/test/demo-reset-keeps-reports.test.ts` (25 Dec). Gap: if a rebuild fails after the new
  company is committed (history load), `createDemo` deletes the half-built company and the carried reports with it.
- Checked: server tests with a fake GitHub (`apps/server/test/feedback.test.ts`), local demo screenshots at phone
  and desktop width (`/mnt/project-files/report-a-bug/`).

## Not done / next

- `infra/terraform/alarms.tf` now also matches `reports-stuck`; it needs a terraform apply. Until then the line
  still counts in the general server-errors alarm (level 50).
- The remove button on a picture is 32 px to look at, 44 px to tap (`::before`).

- Nimish: create the private reports repo + a fine-grained token (Issues + Contents, that repo only), put both in
  the Cosmos secret and the demo's SSM parameters. Until then reports wait, saved.
- Not checked against real GitHub: that committed pictures show inline in a private repo's issue (links work
  for repo members either way).
- Wireframe S75 approval is not recorded yet (needs Nimish's `loop approve`).
- No e2e spec yet; Gujarati has only the menu name and title translated.
