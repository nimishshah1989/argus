# ADR 0250: People come from the plant's on-roll list; usernames ignore case

- **Status:** accepted (Nimish, 21 Dec 2026, thread "Replace cell and LG code names with real people")

## Context

Cosmos showed 60 code names among its 110 people: `cell1`-`cell9` (Bhavin's per-cell reporting phones, imported as
people) and 51 `LG-<8 hex>` codes (DONE BY names in the 2022-2025 workbooks that matched nobody, ADR 0058 R8), plus
pending duplicates the phone import made (a short form beside the full name). Nimish gave the company's on-roll list
(employee id, name, department, designation). Bhavin's rule: load only Maintenance staff who have an employee id; the
username is `CEPL` + the employee id, case does not matter; one default password that each person replaces at first
sign-in, without an admin.

## Decision

1. `pnpm people:hr <roll.xlsx> --tenant <slug> --operator <name>` (`tools/people-hr.ts`, plan in
   `apps/server/src/seed/people-hr.ts`, writes in `people-hr-load.ts`). A dry run performs every write and rolls
   back, so it shows exactly what `--apply` would do. The roll and any answers file stay outside the repository.
2. Each Maintenance row: the plant's matching person is kept (whoever already signs in first), renamed to the roll
   name, given `employee_code` and the designation as title; a person matching nobody is created. Other people with the
   same name and the old-workbook codes that hash from the roll name (`legacyCode`) are folded in: every foreign key to
   them moves to the kept person (catalogue-driven, like `codedPlaceholders`), their own login is switched off, and the
   row stays, switched off and renamed, so a stored code still reads right. A unique-key clash aborts the whole run.
3. A similar but not certain name (a one-letter typo, a short first name, a different initial) waits until its
   employee id is listed in `--answers {"accept":[...],"reject":[...]}`. A person two rows claim makes both wait.
4. Login: `cepl<id>`, stored lower case like every username (the login schema allows only lower case), so sign-in
   lowercases what is typed. An existing personal login is renamed (role kept, sessions ended); a new one is
   `supervisor` for a Supervisor or Manager designation, else `technician`. Every one gets `PEOPLE_DEFAULT_PASSWORD`
   (refused if weak) and `must_change_password`; the existing first sign-in screen makes the person choose their own,
   and Account > Change password stays available.
5. Options: `--cell-phones` turns each `cellN` person's login back into a shared login of that cell (person unset, the
   "who are you" picker asks) and renames the person "Cell N floor phone", switched off, because nobody knows who held
   the phone; `--switch-off-unlisted` switches off personal maintenance logins (never an admin) the roll does not list;
   `--former-staff` names the old-workbook codes no roll row explains "Former staff". Codes that fit exactly one
   non-maintenance roll row get that name (no login).
6. Moving history needs a role that may update `ticket_event`, so the command runs with the owner URL, after a database
   snapshot. Every change writes an audit line `people_hr.*` with ids and the operator, never a name.

## Consequences

- Old first-name usernames stop working once renamed; people sign in with `CEPL<id>`.
- A shared default password is guessable by colleagues until changed; `must_change_password` limits it to the first
  sign-in. Nimish chose this over per-person passwords on 21 Dec.
- No self-service "forgot password" exists (staff have no email or phone on file); an admin reset still gives a new
  one-time password.
- Kept person ids do not change, so stored figures and `P-` codes stay valid.
