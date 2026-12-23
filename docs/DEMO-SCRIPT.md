# Demo script (about 20 minutes)

Same path every time. Reset first (`infra/DEMO.md`): the company is then exactly as below. Screen names are as built on
15 Dec; rehearse once on the demo server and fix any label that moved.

## Logins (one password, `/argus-demo/demo-password`)

| Who                   | Login    | Role       | Use for                                       |
| --------------------- | -------- | ---------- | --------------------------------------------- |
| Operator on the floor | `aarush` | operator   | raise a breakdown (phone, by voice)           |
| Shared floor phone    | `floor`  | operator   | asks who is using it, then raises a breakdown |
| Maintenance head      | `tarak`  | head       | the Desk, assigning, the audit pack           |
| Supervisor            | `navya`  | supervisor | the board, assigning to a technician          |
| Technician            | `ojas`   | technician | acting on and closing a ticket                |
| Plant head            | `saanvi` | plant head | the figures and dashboards                    |
| Administrator         | `admin`  | admin      | access map, setup                             |
| Wall screen           | `board`  | live board | the shop-floor board                          |

## The path

1. **The plant head's morning** (`saanvi`). Open the dashboard: availability, MTTR, MTBF, worst machines, the year
   trend. Say: twelve months of breakdowns on 36 machines, an invented demo company, rebuilt every night. Click the worst machine and
   follow it down to its tickets. Seven breakdowns are open right now on the worst machines (one overdue, one on a
   critical machine, two waiting for a spare or the vendor): point at them on the board.
2. **A breakdown on the floor** (`aarush`, on a phone). Raise a breakdown on a running machine from the worst-machine
   list; the first seven already have a ticket open, so pick the eighth or later. If voice entry is set up, speak it in Gujarati; if not, use the quick problem buttons. Say the machine, what it did.
3. **It lands** (`board` on the wall screen, `tarak` on the Desk). The ticket shows on both within seconds, red, with
   its clock running. This is the moment the prospect sees "it appeared without anyone phoning anyone".
4. **Assign and respond** (`tarak`, then `ojas`). Assign to `ojas`; as `ojas` accept it and start work. The response time
   is now a figure, not a feeling.
5. **Close with a spare** (`ojas`). Close the ticket with the action taken and one spare used, picked from the list.
   The list has prices and stock: the line carries the price on the day and takes the quantity off the stock. Then, as `navya`, open
   Spares: four parts are below their minimum (the spindle bearing set is also on the critical list).
6. **Figures move** (`saanvi`). Reload the dashboard: today's downtime, the machine's MTTR and the response figure now
   include this ticket. This is the loop: floor to figure in one minute.
7. **Preventive maintenance** (`navya`). Open PM: a few plans are due and a few late, twelve dates are planned over the
   next 45 days (some proposed, some waiting for production, some confirmed, some locked with people on them), and six
   months of visits are done with their tick lists and readings. Open one visit to show the readings.
8. **Proof for an auditor** (`tarak`). Generate the audit pack for the month and open the PDF.
9. **Who can see what** (`admin`). The access map: view as an operator, then as the plant head.

## If something goes wrong

Reset (`sudo /opt/demo/reset.sh`, 2 minutes) and start again. Never demo from staging.

## What the demo does not show yet

Chat on a ticket and planner positions (their modules are not built), and a missed PM visit. Everything else is in the
data; see `infra/DEMO.md`. The saved board is "Morning view" under `tarak`, shared with supervisors and the plant head.
