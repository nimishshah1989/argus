# ADR 0285: Report a problem or an idea from inside the app, filed as a private GitHub issue

- **Status:** proposed (22 Dec 2026, thread "Add report-a-bug button"; Nimish 22 Dec: "put in the report
  bug/feature request feature ... with description and screenshot ... that creates itself as a ticket/issue in
  github")

## Context

Bhaven and the plant send problems and ideas by WhatsApp, voice notes and spreadsheets, which then have to be
copied into GitHub by hand. Nimish wants a button in the app that files them straight into GitHub. Three facts
shape it:

- The `argus` repository is public (a private switch is planned). Reports carry plant data, staff names and
  screenshots of real pages, so they must never land in a public repository.
- GitHub's REST API has no documented way to attach an image to an issue (checked 22 Dec 2026: the `gh --attach`
  flag of September 2026 is a CLI feature with no documented endpoint). Files can be committed to a repository
  through the Contents API.
- Bhaven reports from a phone, mostly on the demo, which is rebuilt every night at 02:30 IST.

## Decision

1. **Kept here first, sent later.** A report is one `feedback_report` row (migration 0130), written in the same
   request that the person sends. A worker (`feedback.send`, every two minutes, worker role only) files queued
   reports to GitHub and records the issue number. A failure waits 2, 4, 8 ... minutes, at most six hours, and
   tries again for ever: the app never drops a report. The phone's own key (`client_key`) makes a retried send
   one report.
2. **Where it goes is a server setting.** `GITHUB_REPORTS_REPO` (`owner/name`) and `GITHUB_REPORTS_TOKEN`. Without
   both, reports wait. Before each run the worker asks GitHub whether the repository is private and sends nothing
   if it is not (or if GitHub cannot say): a report waits rather than going public.
3. **Narrowest key:** a fine-grained token for that one repository with Issues (read and write) and Contents
   (read and write); Metadata (read) comes with it. Contents is needed only for the pictures. We advise a
   repository used only for reports, so that key can never write code; pointing it at the code repository once
   it is private works, but then the key can push to it.
4. **Pictures** (at most three, JPEG, PNG or WebP by their first bytes, each at most 1.5 MB after the phone shrinks
   it) are kept in the row and committed to the reports repository at `reports/<yyyy-mm>/<report id>/<n>.<ext>`;
   the issue shows them by link. Only people with access to that private repository can open them.
5. **What is attached, shown to the person before sending:** the page they were on, the app version (the
   server's commit), the device (browser, system, screen size), their role, their name and the plant. The issue
   carries the plant's name and the environment (`APP_ENV`), never a password, token or ticket data beyond what
   the person typed or pictured. An `@name` in the text is broken so GitHub pings nobody.
6. **Who can report:** every signed-in login except the wall board's (no keyboard, no person). A shared floor
   phone reports as its acting person when one is chosen. This is not a plant permission: it is how the product
   hears about itself, so it is not on the access map.
7. **The demo's nightly rebuild carries unsent reports over** to the new demo company (matched by sign-in name).
   Trials deleted after their last day lose reports still unsent; with a working key that is minutes, not days.
8. **A person sees their own reports** and whether each has reached the team. The GitHub link is not shown: they
   cannot open the private repository.

## Consequences

- Routes: `POST /api/v1/feedback`, `GET /api/v1/feedback/mine`. Screen S75 `/report` ("App problem or
  idea", so it is not mixed up with the floor's machine "Report a problem"), opened from the profile menu everywhere and the floor's account sheet.
- A sent issue lives on in GitHub after a person is erased; the issue names them. Erasure covers our copy only
  (the row keeps a person id, never a name).
- An issue filed while the database write of its number then fails is filed again on the next run (rare: the
  write follows the call at once). The issue body carries `uptimo-report:<id>` so a duplicate is easy to spot.
- If the token expires, reports queue and the server logs `feedback.send` failures; nothing is lost.
