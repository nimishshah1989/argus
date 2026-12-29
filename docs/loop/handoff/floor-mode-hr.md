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

## Next

- Screens S76–S80 (approved as drawn by Nimish 29 Dec 04:03Z, card): Team › Floor phones, person's day, link phone, rules, code screens. Separate PR; wireframes to `design/wireframes` + `approved.json` in its seed.
- After deploy: give the phone thread the demo base URL and a pair code.
- Known gap: a note written on a later day about an old line shows on the line's day only when it falls in that day's window.
