# 0396 — Back names the page it returns to, and the Breakdown log shows each machine type apart

Date: 30 Dec 2026 · Thread "Fix issues from Bhaven's video". Source: Bhaven's 108-second video on Cosmos, in Gujarati,
transcribed with Sarvam (transcript in the project files, `bhaven-video-30dec/transcript.md`).

## What Bhaven said

1. (0:00–0:25) A ticket opened from the Breakdown log has "← Open tickets" at the top, and it goes to the Desk, so
   Bhaven loses their place in the log.
2. (0:25–1:48) The log mixes machine types: "a band saw ticket here, ITL, HMC". The old tool has CNC, Conventional,
   Process, Utilities tabs over its table, and clicking one shows only those machines' tickets. Everything showing
   together is fine, as long as a filter can narrow it.

## Decision

1. **Back is the browser's Back, named.** The kit's `BackButton`/`BackLink` (`ui/v2/back-button.tsx`) reads the page
   trail (`ui/v2/page-trail.ts`). `PlaceKeeper` writes the address and header name (`h1`) of every page as the reader
   leaves it, keyed by history place in sessionStorage. Back then shows "‹ Breakdown log" and goes one step back in
   history, so the log returns with its filters, tab and scroll (ADR 0206). It is still a link to that address, so
   it can open in a new tab. With nothing of the app behind the page (opened from a link or typed), it goes to the
   page's home list under that list's name. The ticket page, used as a full page, uses it with the Desk as home
   ("Open tickets", the name it also gives `/desk`). The ticket beside a desk list keeps its own close link. The
   machine page, the capacity model page and an emergency's page use the same button.
2. **Every log row has one machine type, and the tabs add up.** The engine marks a production-log row whose machine
   is not CNC with that machine's segment (`extra.rows[].group`, absent for CNC). On Cosmos these are 29 imported rows
   (19 Conventional, 8 Utility, 2 Process). The log's choice reads **All · CNC · Conventional · …**, each with its
   row count, and sits directly over the table. CNC is still where the log opens. A type's tab shows the app's
   breakdowns on those machines first, then the old log's rows on them. All shows every row. The types add up to All.
   A saved copy without types reads as all CNC, as before.

## Limits

- Figures do not change. The 29 old rows stay in the production log's figures (Today, A1–A4) as before. Whether the
  old tool left them out of its CNC figures is being checked, and any figure change goes to Bhaven first.
- The page name is the shell header's `h1`. A page left before its header was drawn is called "Back".

## Amendment, 30 Dec (link check)

The kit drawer's Back follows the same rule. A drawer that came with its page from a link on another page, before
anything was pressed on it (a ticket opened from PM dates beside the Desk list, Action Center's "Open Team Focus",
Settings' "Add machine"), goes back to that page and is named for it, instead of closing onto the screen under it. A
drawer opened on its own screen, or an item beside its own list (`/desk` and `/desk/<ticket>`), still just closes.

## Amendment, 30 Dec (machine page)

A reference in a kit table cell (a ticket ref in a machine's breakdown history) is a router link inside the app, not a
plain link. A plain link reloaded the app, so nothing was behind the ticket and its Back said "Open tickets" and went to
the Desk. Now the machine's page is behind it, and Back returns there by name.

The same holds for every kit link to another page (`AppLink`): `LinkButton`, the "Open …" link on figure tiles and KPI
cards, action strips, dashboard card doors and the drawer's "Open full page". Each was a plain link that reloaded the
app (the link check's "reload" list, e.g. a machine page's "Open Age analysis"), so the page it opened had no Back to
the page before.
