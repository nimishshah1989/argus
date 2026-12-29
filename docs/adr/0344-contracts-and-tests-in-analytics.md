# 0344 — Contracts and tests: warranty, AMC, legal test and calibration expiry in Analytics

Date: 29 Dec 2026 · Thread "Simplify AMC, legal and calibration setup". In the same call as ADR 0343, the plant's
maintenance head asked to see warranty and AMC expiry in Analytics, not only as nudges. Nimish approved the design
(S82b, drawn with the app's own kit parts) on a decision card on 29 Dec 08:40 UTC ("Approve, build it").

## Decision

1. **Where**: the Machines register gets one more choice beside its registers, **Contracts and tests**
   (`/analytics/machines?show=services`). It is a view of the register, not a new menu entry: the same people who
   open the Machines register (`canAnalytics`) see it, read only. Changing a line stays on the machine page card and
   in Settings > Services (ADR 0343).
2. **What it shows**, top to bottom: one answer line (how many lines are expired or overdue and how many end inside
   their reminder), four tiles (expired or overdue · inside the reminder · machines with no running AMC or warranty
   · not renewing), one stacked bar chart of what ends or falls due each month of the next 12 (AMC and warranty,
   legal test, calibration), and every line soonest first, with filters All / Expired / Inside the reminder. A row
   opens the machine page on that line. The Excel download holds every line.
3. **States**: a line is _expired_ (AMC, warranty) or _overdue_ (test, calibration) once its end or due day is
   before today; _inside the reminder_ when it ends within its own window (`lead_days`, ADR 0343); otherwise
   _valid_. A line with no end or due day is _no date_ and counts in none of the tiles. A machine is "with no
   running AMC or warranty" when none of its AMC or warranty lines ends today or later. Scrapped machines are left out.
4. **Read**: `GET /api/v1/services/expiry` (plant module) returns the plant's machines (code) and every register line
   with its type name (from `service_type`, or the older note), form, vendor, end or due day, not-renewing flag and
   reminder days. Notes pass the plant's redactor, as every analytics read does. Today and the states are worked out
   in the page, in the plant's own time zone.
5. **Legal nudge title**: a form typed as "Form 13" or "Form No 11" no longer prints "(Form Form No 11)"; a form
   that already starts with "Form" is printed as typed.

## Not done

- A plant-wide money view of contracts (contract value is not stored).
- Reminders by e-mail; the Action Center and the owner's notice stay the only nudges.
