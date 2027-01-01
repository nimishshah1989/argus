/**
 * The box at the top of every Settings page (S84, ADR 0348): what the page is, what it changes elsewhere, and an
 * example. One set per page, keyed by the page's address under /settings.
 */
export const settingsGuideEn = {
  'settings.guide.label': 'About this page',
  'settings.guide.what': 'What this page is',
  'settings.guide.changes': 'What it changes',
  'settings.guide.example': 'Example',
  'settings.guide.related': 'Related',
  'settings.guide.hide': 'Hide this',
  'settings.guide.show': 'What this page does',

  'settings.guide.setup.what':
    'Everything a company needs in {{product}}, list by list: what is in, and what is still missing. Fill it from one Excel workbook, or type straight into each list.',
  'settings.guide.setup.changes':
    'It fills the other Settings pages. Anything loaded here can still be changed one by one on its own page.',
  'settings.guide.setup.example':
    'Download the whole workbook, fill the Machines tab, and load it: every machine appears on the Machines page, and the table counts it.',

  'settings.guide.setupSheet.what':
    'Each list of the company as a tab you fill like Excel: type, or paste rows copied from any Excel.',
  'settings.guide.setupSheet.changes':
    'A row is saved into {{product}} when you leave it, and "{{product}} says" tells you if it was saved or what to fix. Rows not finished wait here, on your company’s own server.',
  'settings.guide.setupSheet.example':
    'On the Machines tab, type VC-11 and CNC, then click the next row: it says Saved, and VC-11 is on the Machines page.',

  'settings.guide.company.what': "The company's name, logo, language and time zone.",
  'settings.guide.company.changes':
    'The header, every PDF and Excel file, and which day a late-night breakdown is counted on.',
  'settings.guide.company.example':
    'Upload the logo once, and every report and audit pack you download carries it.',

  'settings.guide.machines.what':
    'Every machine with its code, type, cell and criticality, and whether it counts in production.',
  'settings.guide.machines.changes':
    'Everything that names a machine: the live board, breakdowns, PM dates, reports and MTTR, MTBF and availability.',
  'settings.guide.machines.example':
    'A spare VMC used only in rush weeks: switch "Counted in production" off. Its breakdowns are still logged, but they stop pulling down availability.',

  'settings.guide.groups.what':
    'How machines are grouped on the live board: segments, the groups inside them, and their order.',
  'settings.guide.groups.changes':
    'The live board only. A hidden group or a segment kept off the board leaves its machines off the board; their breakdowns still count everywhere else.',
  'settings.guide.groups.example':
    'Keep the "Utilities" segment off the live board so the floor screen shows only production machines.',

  'settings.guide.shifts.what': "The plant's shifts and their start and end times.",
  'settings.guide.shifts.changes':
    'Which shift a breakdown is booked to, the duty roster, the time limits that count working hours, and the day reports.',
  'settings.guide.shifts.example':
    'If night shift ends at 7:00 instead of 6:00, change it here; a breakdown at 6:30 is then booked to the night shift.',

  'settings.guide.pm-plans.what':
    'Each PM plan: which machine or kind of machine, how often, how long it takes, and its checklist.',
  'settings.guide.pm-plans.changes':
    'The PM dates calendar, the PM jobs on the Desk, the checklist the technician fills in, and PM compliance.',
  'settings.guide.pm-plans.example':
    'Change the VMC full PM from every 90 days to every 60, and the next dates move closer on the PM calendar.',

  'settings.guide.pm-types.what':
    'Which kinds of PM each machine type gets (full PM, monthly lubrication, daily checks), how often, and with which checklist.',
  'settings.guide.pm-types.changes':
    'PM dates, the checks operators tick on the Floor, and PM compliance. Machines left out here get no dates for that PM.',
  'settings.guide.pm-types.example':
    'Add "Weekly coolant check" for every CNC: it shows on the Floor as a tick for the operator, with no job and no date.',

  'settings.guide.registers.what':
    'Service contracts and legal dates per machine: AMC, warranty, legal tests and calibration, each with its start and end.',
  'settings.guide.registers.changes':
    "The reminder its owner gets before a date (the lead days set how early), each machine's services, and the audit pack.",
  'settings.guide.registers.example':
    'Enter the compressor AMC ending 31 Dec with 15 lead days: its owner is reminded from 16 Dec.',

  'settings.guide.roster.what': 'Who is on duty, shift by shift, and who is the first call.',
  'settings.guide.roster.changes':
    'Who the escalation ladder reaches at each level during the shift that is running. Anyone can still work on a ticket.',
  'settings.guide.roster.example':
    'Put a second technician on the Sunday night shift, and the ladder reaches both of them that night.',

  'settings.guide.ladder.what':
    'Who is told, and when, if a breakdown is not picked up or not fixed in time.',
  'settings.guide.ladder.changes':
    'The alerts and WhatsApp messages people get, and the "late" marks on the Desk and Today. It does not change who can work on a ticket.',
  'settings.guide.ladder.example':
    'After 30 minutes with nobody on a high-severity breakdown, alert the shift supervisor; after 60 minutes, the plant head.',
  'settings.guide.ladder.related':
    'Severity and SLA sets the time limits this ladder counts against.',

  'settings.guide.people.what':
    'Everyone at the plant: name, team, cell, shift, level, login, and the four areas each person may open.',
  'settings.guide.people.changes':
    'Who appears in pickers, rosters and reports, who can sign in, and what each login sees and may change.',
  'settings.guide.people.example':
    'A new technician joins: add them, give a login, set the level to Technician. They can sign in today and appear in the roster.',

  'settings.guide.logins.what': 'Every login, its role, and the shared floor phones.',
  'settings.guide.logins.changes':
    'Who can sign in, with which role. Switching a login off signs that person out everywhere; their past work stays.',
  'settings.guide.logins.example':
    'A floor phone is lost: switch its login off here, and it can no longer sign in.',
  'settings.guide.logins.related': 'People shows the same logins next to each person.',

  'settings.guide.access.what': 'Each role, and what it may see or change.',
  'settings.guide.access.changes':
    'What every login with that role sees in the menu and may do. A change reaches everyone with that role.',
  'settings.guide.access.example':
    'Switch Analytics on for supervisors, and every supervisor sees Analytics the next time they open the app.',
  'settings.guide.access.related': 'People changes one person or one level at a time.',

  'settings.guide.audit.what': 'Every change made in the app: who, what, when, before and after.',
  'settings.guide.audit.changes': 'Nothing. It is a record to read and to download as CSV.',
  'settings.guide.audit.example':
    'A PM date moved and nobody remembers why: search the machine code to see who moved it and when.',

  'settings.guide.audit-pack.what':
    'The maintenance registers an auditor asks for, in one PDF: machines, PM, breakdowns, KPIs, calibration, spares and changes.',
  'settings.guide.audit-pack.changes':
    'Nothing. It reads the other pages. A gap in the pack is fixed on the page its Open button leads to.',
  'settings.guide.audit-pack.example':
    'Before an audit, download the pack for the last 12 months; fix any register marked with a gap first.',

  'settings.guide.jobs.what':
    'Work the app does in the background, such as nightly PM dates, reports and messages, that failed.',
  'settings.guide.jobs.changes':
    'A retry runs the job again. Until then, whatever it makes (a PM date, a report, a message) is missing.',
  'settings.guide.jobs.example':
    'PM dates did not move overnight: find the failed "Planned maintenance dates" job here and retry it.',

  'settings.guide.lists.what':
    'The words people pick from: wait reasons, work types, quick problems, machine categories and sizes, and plant task categories.',
  'settings.guide.lists.changes':
    'The choices in the report and close forms, and how reports group breakdowns. Switching a word off keeps it on old tickets.',
  'settings.guide.lists.example':
    'Add "Waiting for crane" as a wait reason; technicians can pick it when pausing a job, and reports count that time.',

  'settings.guide.glossary.what':
    "The plant's own words for parts and faults, beside the standard word, in English and Gujarati.",
  'settings.guide.glossary.changes':
    'How voice notes are heard and how typed problems are read and grouped in reports.',
  'settings.guide.glossary.example':
    'Add "chuck jaw" with its floor spelling; a voice note that says it is then heard and grouped correctly.',

  'settings.guide.analytics-profile.what':
    'The numbers the figures are worked out from: production hours per day, working days, warning thresholds and money.',
  'settings.guide.analytics-profile.changes':
    'MTBF, availability, money lost, forecasts, and when a machine is flagged for repeat faults or slow repairs.',
  'settings.guide.analytics-profile.example':
    'The plant moves from 2 shifts to 3: change production hours per day from 16 to 22.5, and availability is worked out on the new hours.',

  'settings.guide.translations.what': 'Gujarati words for app text that has no Gujarati yet.',
  'settings.guide.translations.changes':
    'What people see when the app is in Gujarati. English is never changed.',
  'settings.guide.translations.example':
    'Type the Gujarati for a button label, and every phone set to Gujarati shows it.',

  'settings.guide.fault-learning.what':
    'Part and fault words the app learned from closed breakdowns, waiting for a person to approve them.',
  'settings.guide.fault-learning.changes':
    'An approved word is used to read part and fault codes on new breakdowns. A word nobody approves is never used.',
  'settings.guide.fault-learning.example':
    'The app saw "spindle jam" on several closed breakdowns: approve it as part "Spindle", fault "Jammed".',
  'settings.guide.sla.what':
    "How serious a new breakdown is, from the machine's criticality and whether the machine stopped, and the time limits for each severity.",
  'settings.guide.sla.changes':
    'The severity every new breakdown gets, its acknowledge and restore clocks, the late marks, and when the escalation ladder starts.',
  'settings.guide.sla.example':
    'Set High to 15 acknowledge minutes: a High breakdown nobody has taken after 15 minutes shows as late and the ladder starts.',
  'settings.guide.sla.related': 'The escalation ladder sets who is told when a limit passes.',
} as const;
