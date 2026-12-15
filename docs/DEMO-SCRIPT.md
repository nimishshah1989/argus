# Demo script (about 20 minutes)

Same path every time. Reset first (`infra/DEMO.md`): the company is then exactly as below. Screen names are as built on
15 Dec; rehearse once on the demo server and fix any label that moved.

## Logins (one password, `/argus-demo/demo-password`)

| Who                   | Login    | Role       | Use for                              |
| --------------------- | -------- | ---------- | ------------------------------------ |
| Operator on the floor | `aarush` | operator   | raise a breakdown (phone, by voice)  |
| Maintenance head      | `tarak`  | head       | the Desk, assigning, the audit pack  |
| Supervisor            | `navya`  | supervisor | the board, assigning to a technician |
| Technician            | `ojas`   | technician | acting on and closing a ticket       |
| Plant head            | `saanvi` | plant head | the figures and dashboards           |
| Administrator         | `admin`  | admin      | access map, setup                    |
| Wall screen           | `board`  | live board | the shop-floor board                 |

## The path

1. **The plant head's morning** (`saanvi`). Open the dashboard: availability, MTTR, MTBF, worst machines, the year
   trend. Say: twelve months of breakdowns on 36 machines, an invented demo company, rebuilt every night. Click the worst machine and
   follow it down to its tickets.
2. **A breakdown on the floor** (`aarush`, on a phone). Raise a breakdown on a machine from the worst-machine list. If
   voice entry is set up, speak it in Gujarati; if not, use the quick problem buttons. Say the machine, what it did.
3. **It lands** (`board` on the wall screen, `tarak` on the Desk). The ticket shows on both within seconds, red, with
   its clock running. This is the moment the prospect sees "it appeared without anyone phoning anyone".
4. **Assign and respond** (`tarak`, then `ojas`). Assign to `ojas`; as `ojas` accept it and start work. The response time
   is now a figure, not a feeling.
5. **Close with a spare** (`ojas`). Close the ticket with the action taken and one spare used. The spare is recorded on the ticket (stock levels are not in the demo yet).
6. **Figures move** (`saanvi`). Reload the dashboard: today's downtime, the machine's MTTR and the response figure now
   include this ticket. This is the loop: floor to figure in one minute.
7. **Preventive maintenance** (`navya`). Open PM: a few plans are due and a few late. Show the due and late plans (visit history is not in the demo yet).
8. **Proof for an auditor** (`tarak`). Generate the audit pack for the month and open the PDF.
9. **Who can see what** (`admin`). The access map: view as an operator, then as the plant head.

## If something goes wrong

Reset (`sudo /opt/demo/reset.sh`, 2 minutes) and start again. Never demo from staging.

## What the demo does not show yet

Open tickets before you start (you raise them live, which is the better demo), spare stock levels and costs, PM visit
history, chat on a ticket, saved dashboards and planner positions. Each needs its own demo rows or a scripted run
through the app's own API after its screen merges; see `infra/DEMO.md`.
