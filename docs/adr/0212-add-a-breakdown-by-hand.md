# 0212 — "+ Add breakdown" on the Breakdown log files a past breakdown

Date: 20 Dec 2026 · Thread "Rebuild the Desk per Bhaven's review" (batch 7). Bhaven's review notes (19 Dec), row 58.

## Decision

1. **"+ Add breakdown"** sits at the top right of the Breakdown log table (and alone, right-aligned, on an empty log)
   for a login that may file a breakdown report late (`tickets.late_report`: technician, supervisor, head, admin). It
   opens a full page, `/analytics/breakdowns/new`, never a side panel.
2. **The old platform's fields, in its sections:** Machine and timing (machine, its category, date, the time it
   stopped, shift), Problem and resolution (problem, observed by from the old list Operator/Setter/Supervisor/Engineer,
   corrective action), Done by and supported by, Downtime and classification (downtime, response, repair, maintenance
   code, breakdown category), Spares. Required as the old form marked them, plus the time it stopped.
3. **Saved through the existing `POST /api/v1/tickets/past`:** a closed ticket with its report, so it shows in the
   log and every figure. The stop is the date and time on the plant clock; the machine runs again after the downtime;
   work starts after the response time when one is given. An empty shift is the one the stop falls in. The server's
   refusals (an overlap with another breakdown of the machine, a time in the future) are shown in its words. After
   saving, the new ticket opens.
4. **The time it stopped is new.** The old form had date and shift only; a ticket needs an instant, and inventing one
   (the shift's start) would misplace it in the day view and Work flow.

## Not built here

The old form's PM hours and three spares with costs (Argus keeps one spare line and no costs on a report), and photos
(row 83). The same form opened filled in from a ticket is row 56.
