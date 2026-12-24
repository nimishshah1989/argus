/** The v2 kit shell and wide Settings menu every listed screen starts with (see board-settings-order-data.ts). */
export const SHELL = [
  'a: Today',
  'a: Breakdowns',
  'a: Machines',
  'a: Spares',
  'a: PM',
  'a: Team',
  'a: Reports',
  'a: Chat',
  'a: Desk',
  'button: Fold the men',
  'button: Menu',
  'h1: Settings',
  'button: Search machi',
  'button: Asha',
];
/** The sidebar's fold button (ADR 0234) shows from 761 px; a phone has the header menu instead. Open is the default. */
export const PIN = 'button: Fold the men';
/** The live board sits in the same shell (S30, ADR 0055/0056), under its own title. */
export const BOARD_SHELL = SHELL.map((c) => (c === 'h1: Settings' ? 'h1: Live board' : c));
/**
 * Bhaven's review row 81: the wide menu lists the pages under five headings (no Desk group); Severity and SLA (row 74)
 * sits under Maintenance; Emergencies and the Data checklist under Records and system (ADR 0320).
 */
export const MENU = [
  'h3: Plant',
  'a: Company setu',
  'a: Company',
  'a: Machines',
  'a: Segments and',
  'a: Shifts',
  'h3: Maintenance',
  'a: PM plans',
  // The PMs of each kind of machine (ADR 0278), for whoever plans PMs.
  'a: PM setup',
  'a: Asset regist',
  'a: Duty roster',
  'a: Escalation l',
  'a: Severity and',
  'h3: People and a',
  'a: People',
  'a: Logins',
  'a: Who sees wha',
  'h3: Lists and wo',
  'a: Lists',
  'a: Glossary',
  'a: Analytics pr',
  'a: Translations',
  'a: Part and fau',
  'h3: Records and ',
  'a: Audit trail',
  'a: Audit pack',
  'a: Background j',
  // Park for later left the menu (ADR 0320): Emergencies and the records to fix are listed here.
  'a: Emergencies',
  'a: Data checkli',
];
