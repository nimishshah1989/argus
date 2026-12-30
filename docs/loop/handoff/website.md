# Handoff: public website at uptimo.parallaxindia.com (29 Dec 2026)

- `website/`: the marketing site (plain HTML/CSS/JS, no build). Story: STORY.md in the project's marketing folder;
  claims follow the marketing claims list (no result numbers, only what is built, plans marked "Planned").
  Private preview of the same files: claude.ai artifact "Uptimo website (preview)".
- `infra/website/`: its own Terraform stack (state key `website/terraform.tfstate`): private S3 + CloudFront at the
  zone apex, ACM cert in us-east-1, Lambda `uptimo-website-form` behind `/api/interest` that keeps each entry in a
  private bucket and emails it through SNS to bhaven@parallaxindia.com (one confirmation click first).
  It only reads the Route 53 zone owned by `infra/terraform`; no app server, database or deploy job is touched.
- Decision (Nimish, 29 Dec 17:48Z): go live once built; host apart from the app; contact Bhaven (email, phone).
- Checked here: Lambda handler against mocked AWS clients (valid entry stored + emailed, short phone refused,
  bot field dropped, other-site origin 403, GET 405, base64 body). Site rendered at 1440x900 and 390x844 with
  Playwright: no sideways scroll, no script errors.
- Not checked here: `terraform validate/plan` (the provider registry is blocked in this sandbox). The plan and
  apply run from Nimish's Mac; see `infra/website/README.md`.
