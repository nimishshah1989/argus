# 0348 — Settings: a box that explains each page, machines as a tree, and an Approvals page

Date: 29 Dec 2026 · Thread "Make every settings page clear and working". On 29 Dec (05:57Z) Nimish asked that every Settings page explain itself, that settings can be ticked onto many machines (and a machine can carry many settings), and that approvals be thought through as a setting. Nimish approved four wireframes on a decision card at 07:24Z ("Approve all four"): S84, S85, S86 and S87.

## Decision

1. **Every Settings page opens with the same box (S84)**: three lines, "What this page is", "What it changes elsewhere", and "Example". There is also an optional "Related" line that links to the page it depends on. The box is open the first time a login opens a page and is a single line after "Hide this". The choice is kept per page on that device (local storage), and the line opens it again. The words live in the i18n catalogue, one set per page, so they translate like every other word. One kit piece draws it for all 21 pages from the Settings frame, so no page draws its own.
2. **Machines become a tree (S85)**: area, then machine type, then machine. Areas are today's segments, so the live board's sections do not change. The Segments and groups page leaves the menu and its data stays. What is set on a type is shown with the count of machines that differ. Ticking many machines lets one action switch "Counted in production" or "Show on live board" for all of them, or add a service or a PM type to all of them.
3. **A change made from one machine asks "all of this type, or only this one" (S86)**. Before saving, it says which machines keep their own setting and which dates move. Nothing already started changes.
4. **Approvals is a Settings page (S87)**. It has five switches and all are off when a plant starts, because an approval on everything stops a plant:
   - correcting a closed breakdown;
   - leaving a machine out of production or hiding it from the live board;
   - skipping a PM or moving it more than 7 days;
   - giving Settings or Analytics access;
   - an upload that replaces existing rows.

   When a switch is on, the change waits and shows to the approver. It counts only once approved. Nobody approves their own change. After 2 days with no answer, any admin may approve, and the person who made a waiting change may withdraw it. The six approvals that are already built in are listed on the page without switches: production taking a machine back, production confirming PM dates, the PM report sign-off, the manpower plan, learned words, and support access.

## Why

- A box per page, rather than a help page, puts the reason next to the switch that it explains. Closing it to one line keeps daily use clean.
- A tree, rather than a separate groups page, lets one setting reach many machines without a second place to keep in step.
- Approvals stay off by default because the plant runs on quick fixes. A second person is worth it only where one change moves figures that people outside maintenance read.

## Consequences

- The per-machine "show on live board" switch is kept in the machine's metadata, as "counted in production" already is (ticket 77a). No migration is needed for the tree.
- Approvals that wait need somewhere to keep the waiting change. That is decided when that page is built, in a later ADR from this thread's block.
