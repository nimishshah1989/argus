# Settings polish (design sweep, 29 Dec 2026)

Thread "Polish the Settings screens". Rule: polish only, nothing moves (Nimish, 29 Dec 23:27 IST).
Checklist: /mnt/project-files/design-sweep/CHECKLIST.md. Pictures: /mnt/project-files/design-sweep/settings/.

## Round 1 (PR 1253, merged d0d47db)

Who sees what grid in a card with row names on their rows; Audit pack tiles on one row and form headers in
columns; Settings cards full width; Services rows aligned and empty kinds explained; Lists cards; Translations meter;
Background jobs and Part and fault learning headings; Duty roster wording and date; PM plans dates.

## Round 2 (PR 1260, merged 23c5fab)

- Phone: Translations keys become short cards with a full-width Gujarati box; Approvals changes become short cards
  (the page no longer scrolls sideways); Settings tabs stay on one line; roster and audit pack buttons keep their
  words on one line; the help box's "Hide this" starts at the text's edge.
- Who sees what: each part's card and each change in the log have padding.
- Company details: fields start at the card heading's edge; the language menus have their label above, like the other
  boxes, at the same height; a switch's help line starts under its words; file picker in the button look.
- Part and fault learning: the empty "Right first time, by month" card has its heading.
- Every crud list: On/Off is the shared state label (green On, grey Off), not a bare grey word (`crud-page.tsx`
  `OnOff`, agreed with the shared-parts thread).

## Round 3 (PR 1263, merged b4a17df)

- Who sees what: the role whose rights are open below is marked in the row of roles; Save, "See the app as" and the
  logins line have room between them.
- Shifts: hours read "10 h 30 min" (the kit's time format) instead of "10.5" and "10.52"; the "Crosses midnight"
  chip is gone because the line under the shift's name already says it.
- Translations: the missing count is said once; the line under the search box shows only while searching and then
  counts the matches.
- Part and fault learning: "Close-outs checked so far" ends the intro instead of floating on its own line.

## Round 4 (PR 1269, merged 6703746)

- Company details: the two language menus use the text boxes' type size and inset; tick boxes and the logo picker
  in the app's ink instead of the browser's blue.
- Services: in AMC and warranty, Add sits on the new name's line like the other two cards.
- Who sees what: the row of roles starts clear of the map card.

## Round 5 (PR 1272, merged 8ec53db)

- Audit pack: the Breakdowns card says "Breakdowns on production machines in the period." and the register gaps say
  "on any machine", so 187 and 224 read as two counts, not a mistake (seed changes build.test.ts wording).
- Settings > Machines: a company with no machines sees "No machines yet." on the first step, not a blank page.
- Checked a new empty company locally (`company:new`, same code as Resource): pictures in
  /mnt/project-files/design-sweep/settings/empty-company/.

## Round 6 (this PR, CSS and two words)

- Audit trail: the From and To date boxes match the Area and Person menus (height, type, label).
- Lists and PM types: a table whose rows have no buttons draws no empty button column at its right edge.
- A link inside a sentence takes the sentence's size (Who sees what "Logins").
- Duty roster: "Copy to the next 7 days" is as tall as its date box. Machines: "Show all machines" starts at the edge.
- Words: "The numbers the figures are worked out from" (was "numbers figures"); "live board" in lower case on Groups.

## Round 7 (CSS only, after the final walk on main 9494616: 14 / 21)

- Settings list on a phone: each row is its name, the grey line under it, and the arrow on the right (was three stacked lines with the arrow alone under them).
- Audit trail: "Older changes" starts at the card's inner edge under "Rows: 50"; on a phone the four filters line up one a row with full-width boxes; From/To labels match Area/Person.
- Audit pack on a phone: long gap chips wrap as rounded boxes, not tall pills.
- Services on a phone: the new-type box is as tall as its Add button (44 px).

## Round 8 (after the round 7 re-walk)

- Phone Settings list: the rows that open another page (Data checklist, Severity and SLA, Emergencies) get the same arrow and dark name as the others (settings/menu.tsx, seed plan/settings-polish-8-seed).
- Audit trail at 1440: the filter row starts at the page's left edge, like the heading and Export CSV.
- Not changed, on purpose: tables whose last row is cut at the bottom of the card. That's the kit's scrolling table box (it scrolls inside), so it belongs to the shared parts. The PM plans phone gap between the title and Edit is handled by the shared thread's PR 1284.

## Round 9

- Audit pack on a phone: the "Fix these before you print" chips stand one under another with 6 px between them (they used to touch).
- Final count after rounds 7-9, by a fresh reviewer on main: 18 / 21. Not passed: Logins on a phone (the role column sits under the pinned buttons, shared parts / People thread), Setup on a phone (lone dash and bare number, Company setup thread), Audit pack (chip widths; see LIST.md).

## Left, and why

Kit or shared (with the shared-parts thread): menu width on some pages (PR 1259), off switch look (PR 1259), table
scroll cutting the last row (low priority), phone crud rows. Severity and SLA (`desk-settings`) was not in this
thread's folders.
Translations shows the app's own keys: that is the page's job. PM plans "(11 days)" wording and the overdue row
mark, Approvals "(no switch)" heading: wording, not polish. Shifts 18:29 vs 18:30 is the demo data. Date boxes show
mm/dd/yyyy only in an en-US browser (the browser's own date picker follows the phone or PC language).
