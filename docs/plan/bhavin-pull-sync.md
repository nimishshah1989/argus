# Pull sync from Bhavin's phone app: design (not built)

_14 Dec 2026. Read from his Worker source in `docs/discovery/real-2026-11-13/bhavin-source/server/worker.js`. Nothing
here was run against his server._

## The problem in one line

Until cutover the floor logs breakdowns in Bhavin's phone app, so Argus goes stale the minute after every file load. A
pull sync keeps Argus level by asking his server for what changed, on a timer, with no person in the loop.

## What his server offers

| Endpoint                           | Gives                                                        | Limit to design around                       |
| ---------------------------------- | ------------------------------------------------------------ | -------------------------------------------- |
| `GET /api/export?from&to&offset`   | every ticket raised in a window, with all events and reports | 200 tickets a page; window is by raised time |
| `GET /api/edits?since`             | tickets corrected since a time                               | last 7 days only, 300 tickets                |
| `GET /api/history?changed&reports` | tickets closed or reported since a time                      | 500 tickets, no events                       |

All three accept the machine key (`X-Client` + `X-Key` headers). `/api/export` and `/api/edits` also accept an admin
login. The key is one secret per company in his Worker's `CLIENT_KEYS`; in the source it is not read-only: the same
key can also raise and close tickets.

## Design

1. **One direction.** Argus reads. It never writes to his server.
2. **One source of rows: `/api/export`.** It is the only endpoint with full events, which the importer needs to
   derive response, repair and follow-up minutes. `/api/edits` is used only as a cheap "did anything change" signal.
3. **A job, not a command.** A pg-boss job per plant, every 15 minutes: pull the window from (last success minus 2
   days) to now, page until `offset >= total`, hand the tickets to `importRealExport` with `keepHeld`. The overlap makes
   paging safe: a ticket that shifts pages is seen on the next run and skipped if held.
4. **A nightly wide pull** (last 60 days) catches corrections older than the 7 days `/api/edits` covers.
5. **The hard part still to write: replace a ticket that changed.** (The job, its cursor, the alarm, the version
   check and the conflict list are also unbuilt, but they are routine.) Today a changed ticket is listed and left
   (`changedSinceLoad`). An open ticket changes at every step, so a real sync must replace it. Rule: replace only a
   ticket that came from this import and that nobody touched in Argus (the same fingerprint `import:undo` checks);
   undo that one ticket and load the new version in one transaction. A ticket touched in Argus is never overwritten:
   it goes on a conflict list a person settles.
6. **Loud failure.** The cursor moves only after a whole run commits. An alarm fires when the last good run is older
   than one hour. A version check on his server's root response stops the job if his data shape changes.
7. **The key** lives in the server's secret store, never in the repo, a PR or a chat.

## What this does not solve

- **Two entry points.** If the floor raises breakdowns in both apps, the same stop becomes two tickets and no sync can
  tell. Until cutover, breakdown entry stays in his app only. This is a decision for Nimish, not code.
- **It is temporary.** After cutover his app is read-only and the job is switched off. Build the smallest thing that
  is correct, not a general sync engine. If cutover is within a week, running `import:bhavin --keep-held` by hand
  once a day is cheaper than building this.

## Not verified

- Whether the server can reach his `workers.dev` host from the Mumbai network.
- How the importer treats a ticket that is still open in his app (it was only tried on closed tickets here).
- Cloudflare request limits on his plan. A pull every 15 minutes is a few hundred requests a day, which should be far
  inside any plan, but check his dashboard.

## Needed from Bhavin

1. The Worker address and the company id (`X-Client`).
2. A key for Argus. Better: a small change in his Worker so one key can only read (GET). Otherwise Argus holds a key
   that could write.
3. In his Breakdown Log, 14 phone tickets have two rows. Which row is current, the first or the last?
4. Does a ticket's id or BD number ever change after it is raised (restore, renumber)?
5. A word before he changes the ticket or event fields, and the version number he ships.
6. On cutover day: a way to make his app read-only, so the last pull is final.
