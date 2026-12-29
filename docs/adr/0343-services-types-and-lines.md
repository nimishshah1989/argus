# 0343 — Services: types set once, lines kept on each machine, one contract on many machines

Date: 29 Dec 2026 · Thread "Simplify AMC, legal and calibration setup". Nimish approved the Services design (S82) on a
decision card on 29 Dec 05:55 UTC ("Approve, build it"), after a call with the plant's maintenance head the same
morning. The old tool kept AMC types, legal test types (with form number and months valid) and one reminder setting
in its Settings, and the dates on each machine. Argus kept everything in one flat "Asset register" list, with the
type typed into a free-text note, and no way to say one contract covers ten machines.

## Decision

1. **Settings > Services** replaces Asset register (the address `/settings/registers` stays, so links keep working).
   It has three headings: **AMC and warranty**, **Legal test** and **Calibration**. Each holds the company's own
   types (`service_type`, migration 0153): a name, a form number (legal tests) and how many months a line runs or
   stays valid. A type is switched off, never deleted, so an old line always names a type. Every company starts with
   four AMC types: AMC (Comprehensive), AMC (Non-comprehensive), Extended warranty, Service contract.
2. **Each heading has one reminder**: how many days before a line ends or falls due the Action Center starts
   nudging (default 15, the platform's old default). It is stored as `setting` `services.remind.<amc|legal|calibration>`
   and written onto every line of that heading (`asset_register.lead_days`), so the Action Center and the owner's
   notice (`register.due`) both read the same window. A new line takes its heading's value.
3. **A line lives on the machine**: type, start (or last test), months, vendor, reference, not renewing. The server
   works out the end (`ends_on`, AMC and warranty: start + months − 1 day) or the next due day (`due_on`, tests and
   calibrations: last test + months), so the reminder, the audit pack and the machine page all read stored days as
   before. A line saved for several machines writes one row per machine sharing a `contract_id`. Changing a shared
   line asks **all N machines on this contract** or **only this machine**; "only this one" takes that row out of the
   contract.
4. **The Action Center** keeps its two rules (`amc`, `legal`) and now reads each line's own window (`lead_days`), its
   type name from `service_type`, and `not_renewing` from the column (the old ` · not renewing` note still counts).
   A nudge opens the machine page's Services card on that line to renew it or record the test; "Not renewing" sets
   the flag and the nudge goes.
5. **Upload**: company setup gets a `services` template (Machine, Kind, Type, Start or last test, Months, Vendor,
   Reference). Type must be one of the company's types of that kind; Machine must exist.
6. **Rights** are unchanged: the Services page and the card's writes need `settings.lists`, as Asset register did.

## Why a new table

`list_item` holds a code, label and order only; a legal test needs its form number and months. A JSON `setting` could
hold the list, but a line must point at a type that exists and a used type must not vanish: that needs a foreign key.

## Consequences

- Existing register rows are untouched: no type id, no months, no contract. They keep reading their type from
  `notes` until someone changes them on the machine page and picks a type.
- Changing a heading's reminder rewrites `lead_days` on every line of that heading. A line with its own window (set
  on the old Asset register form) loses it; the audit log keeps one line per change with the old value.
- The machine page card is the place to add and change lines. The Services page still lists every line with the old
  generated form, so nothing the old screen did is lost.
