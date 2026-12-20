# 0201 — The Desk is the phone app

Date: 20 Dec 2026 · Thread "Rebuild the Desk per Bhaven's review". Bhaven's review notes (19 Dec), rows 73, 74, 75, 78
and 79. Nimish asked for the whole review to be built (20 Dec 13:45Z) and said yes to plan/ seed branches and merging
each batch once green (13:57Z). Reference: the maintenance phone app in Bhavin's tool v10.5.6 (`maint.html`).

## Decision

1. **Row 73, "an exact copy of the mobile app, nothing more, nothing less".** Every Desk page (Open, Mine, Team, Live)
   carries the phone app's five tabs: Open (breakdown count), Mine (my working and waiting jobs), Team, Report (the
   floor's report screen) and Live. On a phone they are a bar fixed at the bottom; on a wide screen the same row sits
   under the page head and the page is one centred column. The Desk's own tool row goes: the Analytics link (the main
   menu's sections carry the figures for the roles that read them), the Plant settings and Settings links (row 74), and
   the Account button (the header's profile menu is the person's own settings, review row 21).
2. **Row 74, plant settings leave the Desk.** The Desk shows only what a person sets for themselves (the header's profile
   menu: password, language, sign out). Severity and SLA (`/desk/settings`) is reached from Settings, as a link after
   the plant pages, for logins that hold `settings.sla`.
3. **Row 75, every team member gets the Desk on a phone.** Every maintenance role already opens the Desk
   (`DESK_ROLES`); the change is that it now works as a phone app (tabs at the bottom, rows stacked, no sideways
   scroll, tables fit the screen).
4. **Row 78, the Desk home is Mine.** Supervisor and admin land on `/desk/mine` (technicians already did); the main
   menu's Desk entry opens Mine. The plant head has no Mine (they start and close no ticket, DOMAIN §3) and keeps Open.
   Bhavin's app opens on Open; Bhaven's row says Mine, and the row wins. Mine's order is the phone app's: "Download my
   day report" first, then In progress, Waiting, Closed in the last 30 days.
5. **Row 79, Team gets "Download team day report" at the top.** It makes the existing team day report
   (`GET /reports/day.pdf?team=1`) and, where the phone can share files, opens the share sheet (WhatsApp among them);
   otherwise it saves the PDF. Shown only to logins that hold `reports.day_team` (supervisor, head, plant head, admin),
   since the server refuses anyone else. Mine's report shares the same way.
6. **Fix Finder** (row 86, ADR 0202) leaves the Breakdowns menu in this change, now that the Desk has it.

## Not built here

Row 77 ("View last 10 breakdowns") and row 80 (a plainer Live board) wait for Bhaven's answer on the proposal doc.
