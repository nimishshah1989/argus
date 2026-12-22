# 0219 — Only the person a transfer named may pick the job up

Date: 22 Dec 2026 · Thread "Rebuild the Desk per Bhaven's review". Bhaven's demo-app test notes (22 Dec), note D4.

## Context

Bhaven transferred a job from the supervisor login to the demo admin. The admin got Pick up, as it should, but the
supervisor (the sender) still had Pick up too. "After a transfer only the person it was transferred to should be
able to pick it up." Until now any person who could work tickets could start a job waiting for pickup, whoever the
transfer named. Bhavin's own app did the same: of his 9 named transfers that were picked up, 2 were picked up by
someone other than the person named, and none by the sender.

## Decision

1. A job handed over to a named person (`ticket.transfer_to_person_id`) may be picked up by that person only. The
   domain's `availableActions` offers Start/Pick up to nobody else (sender, supervisor, admin, other technicians
   alike), and the `start` command refuses anyone else ("Handed over to someone else", 409), so the button and the
   server agree.
2. A supervisor re-routes a handover with **Assign** (ADR 0162, capability `tickets.assign`): on a job waiting for
   pickup, assigning it to someone also makes them the person who may pick it up. A job handed to someone who is
   away is therefore never stuck.
3. A transfer that names nobody (to a shift) stays open to anyone, as before.
4. The transfer event keeps who it named (`payload.toPersonId`), so the history reads "Transferred · sender · to
   receiver · note".
5. The work-the-ticket replay of Bhavin's tickets adds that supervisor re-route before the two pickups made by
   someone other than the named person; every replayed figure still equals his.
