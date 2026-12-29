# 0340 — Floor Mode phones report to Uptimo; HR sees facts, never apps

Date: 29 Dec 2026 · Thread "Build Floor Mode HR system". Nimish (29 Dec 03:45Z): "build that connection to uptimo servers and the complete hr system around it". Floor Mode is the Android app that, during a shift, opens only calls, SMS and Uptimo on a worker's own phone. Until now its log stayed on the phone. Bhaven's note (24 Dec) asks for a live HR screen, alerts, an uneditable log and an Excel; Nimish (29 Dec) set the bar: removing or tampering with the app only has to be trackable, and no solution may depend on the phone model.

## Decision

1. **A phone is a device, not a login.** HR makes a 10-minute pair code (QR `UPTIMO-PAIR:<plant address>:<12-char code>`); the phone trades it once for a device token `fd_…`. Only SHA-256 hashes of codes and tokens are stored. The four phone routes (`/api/v1/floor/phone/{pair,config,events}`, `/api/v1/floor/screen/codes`) are public to the session guard and check the device token in the floor module; the tenant comes from the host. A person has one linked phone at a time: linking a new one unlinks the old, and an unlinked token gets 401 `device_unlinked`. The contract the phone builds to: `/mnt/project-files/phone-mode/floor-mode-app/phone-server-contract-v1.md`.
2. **One append-only log** (`floor_log`, migration 0150): phone events, server lines (linked, unlinked, alert sent/cleared) and HR notes. The app role has `SELECT, INSERT` only, so nobody can edit or delete a line, HR included. A correction is a note beside the line. Person erasure scrubs the person's lines through a trigger, as every personal table does. Event ids come from the phone, so a resend is a duplicate, never a second line.
3. **Status is computed, not stored.** `@uptimo/domain/floor` reads the log and the shift and says what the person is now (working, break, phone area, protection off, stopped reporting, left without the exit code, checked out, not at work, off shift) and what a shift added up to. The worst state is "Stopped reporting at 11:42", never a violation: a flat battery, no signal and a removed app look the same until the phone reports again. A phone that reported 5% battery or "switching off" reads as switched off.
4. **Shifts come from the roster.** The manpower planner's planned shift for the day, else the person's usual shift on the plant's shift table. No shift, no alerts.
5. **Supervisors never see apps.** Phone events carry no app names: only the kind of event, protection switches, battery, mode, and for `media_saved` the kind of media and the mode, never a file name or picture. Unknown keys are dropped before storage.
6. **Alerts** (`floor.watch`, every minute): left without the exit code, protection off, stopped reporting for longer than the plant's quiet minutes. One alert per person per problem (a deterministic id), sent to the roles the plant picks (default plant head and admin), and written in the log. When the phone reports again the log says so; nobody is woken for that.
7. **Gate codes** (entry, break, exit) change every 30 s: `UPTIMO-<KIND>:<window>:<first 8 bytes hex of HMAC-SHA256(key, msg)>`. The key (`floor_key`) is per plant and versioned; a new key keeps the old one valid for 24 h so phones catch up. The code screen at the gate is a linked device that only shows codes.
8. **Rights:** `floor.view` (supervisor, head, plant head, admin) for the live page, a person's day and the Excel; `floor.manage` (head, plant head, admin) to link and unlink phones, write notes and add code screens; `floor.settings` (plant head, admin) for the rules and the key.

## Why new tables

Phones as devices with token hashes, an append-only event log the app may not update, and a signing key per plant have no home in `0017`'s tables: none of them is insert-only, and none holds device credentials.

## Consequences

- The phone must hold a token and upload in batches (at most 500); a clock more than 5 minutes off is shown to HR.
- The live page reads 36 h of lines per person; at Cosmos size (a few hundred phones) that is one query. Not load-tested yet.
- Notes written on a later day about an old line show on the line's day only if the note falls inside that day's window: known gap.
