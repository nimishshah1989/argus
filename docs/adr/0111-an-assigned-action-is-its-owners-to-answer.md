# 0111 — An Action Center item with an owner is that person's to answer, on the same record

Date: 14 Dec 2026 · Thread T6 of the 14 Dec build. Asked for by Nimish on 14 Dec (the deep plan: "an assigned action lands in the assignee's work list").

## Context

- A supervisor can acknowledge an Action Center item with an owner, a due date and a note. It is stored as one `setting` row, `nudge:<key>` (D31, migration 0014). The owner never saw it unless they could open the Action Center, which a technician cannot.
- The accountability module was checked first. It owns SLA timers, escalation, the roster and sign-off, all hung on a ticket. An Action Center item is not a ticket and most name no single machine, so there is nothing there to reuse without raising a ticket.
- The table budget is full (D17, ADR 0082).

## Decision

1. **One record, two sides.** No task table and no copy. `GET /api/v1/my/actions` lists the signed-in person's items: stored acknowledgements with status `ack` whose owner is them and whose item is still on today's board. `PUT /api/v1/my/actions/:key` is their answer: `{ done, note }`.
2. **Done closes the item.** It sets the record's status to `done`, which the Action Center already shows as Resolved. Not done keeps the item acknowledged and theirs. Either way the note is saved and the owner and due date stay as the supervisor set them.
3. **Only the owner may answer**, and only while the item is acknowledged. Anyone else, and a second answer after done, gets 404. Any signed-in person may ask for their own list; a login with no person behind it has none.
4. **The owner is matched by name**, trimmed and without regard to case. That is how the record has always held the owner and how the Action Center draws the owner chip.
5. **Each answer is one audit line** under the login the owner is signed in with: `nudge.owner_note` or `nudge.resolve`. On a shared phone that is the shared login; the line's before and after values carry the owner's name, which is how the audit log already records who a shared login acted for on a setting.

## Rejected

- Raising a ticket for each assigned item (the existing "accept" path). It needs one machine, it resolves the item when the ticket is raised instead of when the work is done, and it would put non-breakdown work into ticket counts.
- A new `task` table. The record already exists; a second one would have to be kept in step with it.
- Storing a person id beside the name now. The stored shape is pinned by the board's published contract and the frozen answer key; changing it is its own change (see limits).

## Limits

- Two active people with the same name would both see an item, and renaming a person unlinks their items, exactly as the owner chip already behaves. The fix is a person id on the record, with a migration of stored rows.
- Team Focus actions also carry an owner (`focus:<period>|<action>`) and are not in the list yet.
- The owner is not notified. They see the item when they open their list.
- Showing the list on the phone changes a phone screen. ADR 0083 does not cover that, so it waits for Nimish.
