/** The v2 kit shell and wide Settings menu every listed screen starts with (see board-settings-order-data.ts). */
export const SHELL = [
  'a: Today',
  'a: Breakdowns',
  'a: Machines',
  'a: Spares',
  'a: PM',
  'a: Team',
  'a: Reports',
  'a: Park for lat',
  'a: Chat',
  'a: Desk',
  'button: Keep the men',
  'button: Menu',
  'h1: Settings',
  'button: Search machi',
  'button: Asha',
];
/**
 * The rail's pin showed only on a wide screen (Bhaven's review row 22); since the top menu (ADR 0230) it shows on none.
 * A wide screen's bar also leaves out the pages grouped under another (Spares under Machines, Park under Reports).
 */
export const PIN = 'button: Keep the men';
export const GROUPED = ['a: Spares', 'a: Park for lat'];
/** The live board sits in the same shell (S30, ADR 0055/0056), under its own title. */
export const BOARD_SHELL = SHELL.map((c) => (c === 'h1: Settings' ? 'h1: Live board' : c));
/**
 * Bhaven's review row 81: the wide menu lists the pages under five headings (no Desk group); Severity and SLA (row 74)
 * sits under Maintenance.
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
  'h3: Records and ',
  'a: Audit trail',
  'a: Audit pack',
  'a: Background j',
];
