# Handoff: Floor Mode phones on the Uptimo server (ADR 0340)

## Done (server PR)

- Migration 0150: `floor_phone` (phones and code screens, token/pair-code hashes only), `floor_log` (append-only: app role has SELECT, INSERT), `floor_key` (gate-code key per plant, versioned).
- Phone routes (device token `fd_…`, public to the session guard, checked in `modules/floor`): pair, config, events (batch ≤500, duplicates by id, unknown keys dropped), screen codes. Contract: `/mnt/project-files/phone-mode/floor-mode-app/phone-server-contract-v1.md` (29 Dec: `media_saved` added; new `phone_check` keys need no change).
- HR routes: live page, a person's day, notes, link phone (QR), unlink, rules (GET/PUT), new key, code screens, Excel (`By day` + `Log`).
- `floor.watch` job every minute: left without exit code, protection off, stopped reporting → one alert per person per problem to the plant's chosen roles, written in the log.
- Status rules in `@uptimo/domain/floor` (pure, 11 tests). Server end-to-end tests: `apps/server/test/floor.test.ts` (15).

## Checks run locally

- typecheck, lint (0 errors), format:check, boundaries, check-size: pass.
- floor tests 26/26; db isolation + migration-runner up/down; guard, access-every-route, openapi, reply-contract: pass.
- pii:scan / private-data tools: not runnable here (private data not pulled); CI runs them.

## Unverified

- A real phone against the server (phone thread builds to the contract; needs this on the demo first).
- Load at Cosmos size: the live page reads 36 h of lines for every linked phone in one query.

## Done (screens PR)

- Team › Floor phones (`screens/v2/floor-phones/`): live page (S76), a person's day (S77), link a phone (S78), rules (S79), code screens list + `/gate-codes` full-screen QR (S80). Wireframes and Nimish's approval (card, 29 Dec 04:03 UTC) in `design/`. Coverage: `docs/design/v2/scope/floor-phones.md`.
- Server additions for the screens: people with no phone on the live reply, who linked a phone, Excel for one person.
- Gap fixes asked by the coordinator 29 Dec: quiet minutes in the last 30 days, link page returns to the log by itself, app version column with older builds tagged (the phone app let WhatsApp through on every build so far, so HR must spot old builds), full Gujarati (needs a native read).
- 30 Dec demo run: with quiet set to 5 min the list kept "On the floor" for 8 min of silence because "reports late" started at a fixed 10 min. Fixed in PR 1311: the late/quiet marks follow the plant rule, and the heartbeat shrinks to a third of the quiet window (max 300 s).
- 30 Dec retest on 0.6.x: crash loop never cleared on the live list because it reads no heartbeat lines; PR (this) feeds the newest heartbeat per person to the live list and the person page.

## Done (pair address fix, 30 Dec)

- Link phone failed on the demo ("company address for QR codes is not set up"): the QR was built as `<slug>.<PUBLIC_BASE_DOMAIN>`, and the demo has no PUBLIC_BASE_DOMAIN (a trial under the demo could never fit that shape anyway). Now the QR carries the public host the HR person is on; only a local host (tests, laptop) falls back to the setting.
- Test fix: "keeps notes beside a line" reads the plant day the shift started on, so it passes between 00:00 and 00:30 IST.
- Link page: developer note removed; breadcrumb no longer ends in "›".

## Done (app version after updates, 30 Dec)

- Demo link test: the emulator went from 0.5.8 to 0.5.9 but HR's "App version" stayed 0.5.8 (only the pair call set it). `heartbeat` and `phone_check` now carry an optional `appVersion`; the newest one updates the phone. Phone thread told (contract change).
- A phone check failed with `crash_loop` (the app sent it after 3 crashes in 5 minutes, from 0.6.0) now counts as protection off: live problem "Floor Mode keeps stopping", alert like protection off, cleared by a passed check or by 10 minutes of normal heartbeats with no new crash. During the 0.5.8 crash loop HR showed "On the floor" for ~3 minutes.

## Next

- Give the phone thread the demo base URL and a pair code; run one phone end to end.
- Native Gujarati read of `fphone.*`.
- Known gap: a note written on a later day about an old line shows on the line's day only when it falls in that day's window.
