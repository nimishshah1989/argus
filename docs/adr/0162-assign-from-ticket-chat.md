# 0162 — A supervisor asks someone to take a ticket, from its chat

Date: 15 Dec 2026 · Thread "Make chat the floor's ticket tool". Follows ADR 0161. Nimish answered "yes" on 15 Dec (17:17Z, through the coordinator) to "should supervisors be able to put someone else on a ticket from chat? ... only for supervisors and above". Number from this thread's block 0160–0164.

## Decision

1. **A new ticket command, `assign`** (`POST /api/v1/tickets/:id/assign`, body `{ toPersonId }`): it sets the ticket's assignee (`assigned_to_person_id`, the column a pause's "assign to" already uses) and writes one `assign` event with `payload.toPersonId`. The ticket's status, lead, crew and work segments do not change. It works on an open, working or waiting ticket; assigning the same person again is refused, and so is assigning the lead. The person must be on (switched on, this plant), as for a handover.
2. **Who may**: a new capability `tickets.assign`, held by supervisor, head and admin by default (plants can change it in the access map, ADR 0130).
3. **Asking is not putting on the crew.** The person asked still taps Take or Join themselves (ADR 0161), so their own lockout confirmation is asked and their work minutes start only when they are at the job. Adding them straight to the crew would skip both, and would count minutes for someone not there yet.
4. **They are told.** The person asked gets a push ("You were asked to take a ticket", a tap opens the ticket), joins the ticket's chat if it has one, and the ticket becomes theirs in the lists that read the assignee (acknowledge, the person's open work).
5. **In chat**: under a message that names people, a supervisor or above sees "Assign to <name>" for each person named who is not already on the ticket or asked. The chat line reads "<who> · Assigned · to <name>"; the ticket's History shows the same.

## Not done here

- Assigning from the ticket page or the Desk (the command is there; the button is in chat only).
