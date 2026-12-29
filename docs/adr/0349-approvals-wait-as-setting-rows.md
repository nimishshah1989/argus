# 0349 — Approvals: a change that waits is a `setting` row, made later as its maker through its own route

Date: 29 Dec 2026 · Thread "Make setup simpler from Bhaven's call" (the Approvals page moved here from "Make every settings page clear and working" so both could be built at once). Builds ADR 0348 point 4 and wireframe S87, which Nimish approved on a decision card at 07:24Z ("Approve all four"). At 07:48Z Nimish asked for everything to go live as soon as possible.

## Decision

1. **The switches are one `setting` row, `approvals`, with value `{ on: [...] }`.** When the row is missing, all five are off. Only a login that holds `people.access_map` may change them, through `PUT /api/v1/approvals/switches`, and each change leaves an audit line.
2. **A change that waits is one `setting` row, `approval:<uuid>`.** This works the same way as the `nudge:` and `focus:` rows. The row keeps:
   - the request as it came: method, address, route and JSON body;
   - what the change is about, in the plant's words, such as a ticket ref, a machine code, a login or a file name;
   - the maker, as they were when they asked;
   - its state: `waiting`, `approved`, `refused` or `withdrawn`, with who decided, when, and an optional note.

   There is no new table and no migration. Waiting changes are rare, because all five switches are off by default. The plant's `setting` table already has `tenant_id`, row-level security and an `updated_at`. The settings list (`selectSettings`) never shows these rows.

3. **One hook decides, and each module says which of its requests count.** A module adds a gate with `addApprovalGate` (kernel). A gate names its kind, its method and route, and a `check` that runs in the caller's tenant transaction. The check returns null, or what the change is about. It also refuses to count a request whose caller would be refused anyway, so a change nobody could make never waits.
   - The single `preHandler` hook (plant, registered before every route) reads the switches.
   - When a gated request waits, the hook keeps it and answers `409 approval_waiting` with a plain message. The route's handler never runs. Every screen already shows an error's message, so no screen claims the change was saved.
   - Asking for the same change twice keeps one row.

   The gates:
   - **Correct a closed breakdown.** `PUT /tickets/:id/report` and `POST /tickets/:id/correct` on a closed ticket.
   - **Leave a machine out of production.** `PUT /machines/:id/production-data` when it takes the machine out. Bringing it back in does not wait. The live-board switch of ADR 0348 point 2 joins this gate when it lands.
   - **Skip a PM, or move it more than 7 days.** `POST /pm/occurrences/:id/cancel`, and `.../move` by more than 7 days either way. Production's own answers are already the built-in approval.
   - **Give Settings or Analytics access.** `POST /logins`, `PUT /logins/:id`, and `PUT /access/roles/:key` on a role that has logins, when the change adds any right of the People page's Analytics or Settings switch. Taking rights away does not wait.
   - **Upload that replaces existing rows.** `POST /setup/batches/:id/apply` when the file's preview changes at least one row already in the plant.

4. **An approved change is made as its maker, through its own route.** The approver's `POST /approvals/:id/approve` runs in this order:
   1. It marks the row approved, inside a lock, so two approvers cannot make the change twice.
   2. It reads the maker's login as it is now (`findLogin`): their current rights, and whether the login is still on.
   3. It sends the stored request again with `app.inject`. The request carries a one-time random key, made in this process and held only in memory (`replayKey`). The auth guard swaps that key for the maker's sign-in, and the gate lets the request through.

   The route's own rules, refusals and audit lines therefore apply unchanged. The record says who made the change, and the approval row says who approved it. If the route refuses, for example because the record moved on, the change waits again with that reason shown. The maker can then withdraw it.

5. **Who decides.** The approver is the role named on the page: the plant head, the head, or an admin. For "access", that admin must not be the maker. Nobody approves or refuses their own change, and a shared login decides nothing. Any admin may decide in two cases:
   - after 2 days without an answer;
   - at once, when the plant has no other login on the named role.

   The maker may withdraw a change while it waits. A head, plant head or admin sees every change. Anyone else sees their own.

6. **Where it shows.** A "Waiting for approval" card in the Action Center lists the changes the reader may approve, then their own that wait. It draws nothing when none wait. Settings › Approvals (under Records) shows:
   - the five switches;
   - what is waiting and what was decided in the last 30 days;
   - the six approvals built into the work, with no switch.

## Why

- Making the change again through its own route, rather than writing each kind of change a second time in an "apply" function, keeps one copy of every rule. A later change to a route's rules then applies to approved changes too.
- Replaying as the maker, not the approver, matters because the approver often may not make the change themselves. For example, a plant head may not edit a closed ticket's report. It also keeps the record honest about who changed what.
- A `setting` row rather than a table keeps this live today without a migration, while the release line waits on 1216's migration. The cost: no foreign keys and no index on the waiting state. That is acceptable at a few rows a month. A table can replace these rows later without changing the API.

## Consequences

- Five routes: `GET /approvals`, `PUT /approvals/switches`, `POST /approvals/:id/approve | refuse | withdraw`. The API description's route count moves from 347 to 352 (`tools/openapi.test.ts`).
- Error code `approval_waiting` is added.
- Other upload paths (the spares stock file, the HR loader) are not gated yet. Only the setup files of Settings are.
- A plant with one admin who turns on "Give Settings or Analytics access" cannot give access until a second admin exists. The maker can withdraw the change. This is the design's "another admin", and the switch is off by default.
