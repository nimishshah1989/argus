# 0420 — Travel claims: trips logged on the Desk, fixed rates per km, the month's claim signed in steps

Date: 1 Jan 2027 · Thread "Add travel claim form to Desk". Nimish, 1 Jan 08:11Z: "need to create a form like attached
in teams section; rates are fixed for 2 wheeler and 4 wheeler; so if they are going out they can immediately put in to
their app itself so this kind of a file gets generated for their transportation as well. and it should be under desk
section". The attached photo is the plant's paper Local Conveyance Report: one person, one month, one line per trip
(date, from, to, mode, km, Rs per km, amount), a total, then Received by, Checked by, Approved by and a remark.

## Decision

1. **A trip is logged the day it happens, from the Desk** (`/desk/travel`, opened from the Mine tab): date, from,
   to, how many times, km each time, two-wheeler or four-wheeler, an optional note. The paper's "Mode" column holds
   the number of times the trip was made (4 km once, 8 km twice, 12 km three times), so the app asks "Times" and
   prints it under "Mode". Km = times × km each. Places the person used before are offered with their last km,
   because the same few routes repeat; no separate route list is kept.
2. **Rates are the company's**: one `setting` row `travel_rates`, `{ twoWheeler, fourWheeler }` in paise per km,
   edited in Settings. With no row, Rs 3.75 (the paper form) and Rs 7 (Nimish, 1 Jan 08:26Z: "consider it as 7 - we
   will then go ahead and change"). A rate set to null switches that vehicle off. Each trip keeps the rate it was logged at, also when
   it is changed later (only a change of vehicle takes that vehicle's rate of the day), so a later change of rate never
   rewrites a trip or a month already claimed. Rates are changed by a login holding `travel.rates`
   (head and admin by default: the roles that run Settings, so the plant head keeps no Settings page), with an audit line.
3. **The month is the claim** (`travel_claim`, one per person per month). The person sends it; it is then signed in
   the steps the company sets for travel in the shared approval setting (`approval_steps.travel`, owned by the leave
   thread, ADR 0430): each step names who may sign and, optionally, the amount above which it applies. With no
   setting, one step, "Approved by", for the head, plant head or admin. A refusal sends the month back; the person
   may change it and send it again (the earlier signatures stay in the audit log). Nobody signs their own claim, a
   shared login signs nothing, and a signed trip cannot be changed.
4. **The file** is the paper form, made from the entries: `GET /api/v1/travel/claims/:id/pdf`, with the signers'
   names and dates in Checked by / Approved by, Received by left for the accounts person's hand. The boxes go by
   position, whatever the company calls its steps: the last step that applied is Approved by, the first of two or more
   is Checked by, and any step between is printed on the line under the boxes. The team's month is
   one Excel (`GET /api/v1/travel/team/xlsx`): a sheet of totals per person and a sheet of every trip.
5. **Who sees what**: `travel.log` (technician, supervisor, head, plant head, admin) logs their own trips; `travel.team`
   (supervisor and above) sees the team's month on `/desk/travel/team` (opened from the Team tab) and each person's
   claim as a full page. Signing needs `travel.team` and the step's role.

## Why two new tables

A trip has a date, two places, numbers and a rate, and a month's claim has a state and its signatures; neither fits a
`setting` row (hundreds of trips a month per plant) nor `list_item`. Trips point at their claim with a foreign key so a
signed month's lines can be found and locked together. Table budget: 2 more, named in `isolation.test.ts`.

## Consequences

- The people module's person is the traveller; a login with no person (a shared login) cannot log trips.
- Leave requests (ADR 0430) use the same approval rule and sign-off trail, so both look and work alike on the Desk.
