# 0430 — One approval-steps setting signs every kind of request

Date: 1 Jan 2027 · Thread "Add leave requests with approvals". Nimish asked for a leave module "similar to expenses" with "an approval metric, all of this customizable as a part of settings". The travel claims thread ("Add travel claim form to Desk") and the plant tasks thread use the same setting and rule; the shape was agreed between the three threads on 1 Jan.

## Decision

1. **One `setting` row, `approval_steps`, value `{ leave?: Step[], travel?: Step[] }`.** A Step is `{ key, label, roles, over? }`:
   - `roles` names who may sign the step: any of supervisor, head, plant head, admin. Operators, technicians and the board sign nothing.
   - `over` makes the step apply only to bigger requests: leave days, travel rupees. "A supervisor checks everything; a head also signs leave over 3 days" is two steps, the second with `over: 3`. This is the "approval matrix".
   - One to five steps per kind, each with its own key.
   - A kind with no steps stored runs on one step, "Approved by", for head, plant head and admin.
   - Written through the existing `PUT /api/v1/settings/approval_steps` (the plant's writable list), by a head or admin, audited like every setting. No new route.
2. **One pure rule in `@uptimo/domain/approvals`:** `stepsFor`, `nextStep`, `approvalStatus`, `whyNotSign`, `maySign`, `sign`.
   - Steps are signed in order. A refusal at any step ends the request.
   - The person a request is for never signs it. Whoever files for someone else signs the first step their role may sign, as the check that step asks for (added 1 Jan after the walk); every later step still needs another person.
   - A shared login signs nothing.
   - One person signs at most one step of a request, so two steps always mean two people.
3. **Each request keeps its own trail** in its own table, as `signoffs jsonb`: `[{ step, decision, by_login, at, note }]`. The trail holds login ids, never names; a reply reads names at send time (`SignoffView`), so erasing a leaver leaves nothing to rewrite in JSON.
4. **The steps are read at each signature, not frozen on the request.** A company that adds a step mid-way makes waiting requests pass it too; approved and refused requests keep their outcome.
   - A waiting request whose next step was taken out (removed, or now above its size) does not sit forever: it waits on the last step that still applies to it, or on the default head step when none does, and a head, the plant head or an admin may always sign it (`waitingStep`; `SignerCheck.waiting`). Its card says the steps changed. Added 1 Jan after the merge re-walk.

## Why

- One setting and one rule keep leave, travel claims and later kinds reading and signing the same way on the Desk, as Nimish asked ("similar to expenses").
- This is separate from Settings › Approvals' switches (ADR 0349). Those hold a _change to the plant's records_ until someone approves it and then replay it; these are _requests a person makes for themselves_ that only count once signed. Both show on the same Settings page so a company finds every approval in one place.
- Roles rather than named people: companies rename and move people often, and a named approver who leaves blocks every request. A step can be narrowed to named people later without changing the stored trail.

## Not done

- No reminder or hand-over to an admin after N days without an answer (ADR 0349 has one). Added if requests sit.
- No per-cell or per-team scoping: any supervisor may sign a supervisor step.
