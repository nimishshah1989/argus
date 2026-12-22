# 0297 — One work history for the WhatsApp message and the ticket PDF

Date: 22 Dec 2026 · Thread "Rebuild the Desk per Bhaven's review". Bhaven's demo-app test notes (22 Dec), notes D1
and D2.

## Context

- **D1.** The ticket page's "Send on WhatsApp" message carried the head line, the problem, three times and the
  figures, but none of the work history. Bhaven wants every step in it (updates, who joined or left, spares, status),
  in the format the other app (Bhavin's phone app) uses.
- **D2.** The ticket PDF (`/api/v1/tickets/:id/pdf`) printed the ticket, the report and the figures, but no history.
  Bhaven wants every pause and resume, transfer, join and leave, status change and update, each with time and person,
  laid out as the other app's PDF does, and from the same data as D1 so the two agree.
- The other app writes each step as `<time> <Label> - <person>: <detail>`, with details per kind (transfer "to X:
  note", pause "reason: note · expected …", resume "after N waiting · note", update "note · spare: x · expected …"),
  keeps the message to 25 history lines (the first, "… N earlier steps …", the latest 23) and 3,500 characters, and
  adds "_Report_", "Who worked: …" and "As of …" around it. Its PDF adds a "Work timeline" of the same lines.
- Two pieces of history were being lost: a resume's note (only a pause's note was stored as the step's text) and an
  update's spare and expected day (stored on the ticket only, overwritten by the next update).

## Decision

1. `@uptimo/shared` `ticket-history.ts` owns the history words: `HISTORY_LABEL_KEYS` (the catalogue key per event
   kind, which the ticket page and the chat now import), their English (`HISTORY_LABELS_EN`, held equal to the English
   catalogue by a test), `historyLines(events, { names, reasonLabels, timeZone })` and `cutHistory`. Every event kind
   is a line; no new event types (agreed with thread "Fix ticket times and follow-up tasks": a done task reads "Task
   done", a hand-back reads "Production confirmed the fix" / "Production said it is not fixed").
2. The full WhatsApp message (`shareText(…, 'full')` with `config.story`) adds, after the figures: `*Report*` (once
   filed: what was done, done by, supported by, observed by, maintenance code, E / M, spare used, shift, root cause),
   `Who worked: Name (Role) minutes, …`, `*History*` with one `• line` per step (25 lines at most) and `As of <time>`;
   the whole message stays within 3,500 characters. The message stays English, as before.
3. The ticket PDF adds a "Work timeline" section after the figures: "Who worked" and every step, uncut, from the same
   `historyLines`. The server reads the events, crew, lead and minutes through the tickets module's `ticketStory`.
4. A resume's note is stored as its step's text, and an update's or a pause's spare and expected day are kept in the
   step's payload; the detail reply carries them as `spare` and `expectedOn` (optional fields).

## Consequences

- The PDF and the message agree by construction; a server test reads the detail reply, builds the lines and finds
  each one in the PDF.
- Steps written before this change have no resume note or update spare; their lines simply omit them.
- The ticket page's own history list is unchanged (it is translated; the message and the PDF are English).
