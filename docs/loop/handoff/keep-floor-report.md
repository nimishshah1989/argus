# Handoff: keep a floor report when sign-in ends (22 Dec 2026)

- Fault (bug sweep): an operator's report sent just as the session ended was lost. The 401 took the phone to sign-in and nothing was kept; raises are not in the offline outbox.
- Fix: `apps/web/src/faces/floor/kept-report.ts` keeps the raise body + Idempotency-Key in localStorage before the POST. Success or any non-401 answer drops it. After sign-in, `useReport` restores it only when `isMine` (same login and non-empty acting person) and under 2 h old; it opens on Step 3 with a "Not sent yet" note and waits for Send. Same body = same key, so no second ticket.
- Checked: unit tests `kept-report.test.ts`; local demo run at phone size (session rows deleted mid-send): another operator saw nothing; the same operator got Step 3 back, Send reused the key, one ticket made (BD-0551), note gone after reload.
- 18:30Z: the note now says when it was typed ("Typed at HH:MM"); it expires after 2 h, so a next-shift return never sees it.
- Not checked: real phones; the support → stopped upgrade path (a command, not a raise) is not kept; Other work (kind general) is not kept.
