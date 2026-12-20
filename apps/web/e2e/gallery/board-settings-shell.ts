/** The v2 kit shell and wide Settings menu every listed screen starts with (see board-settings-order-data.ts). */
export const SHELL = [
  'a: Today',
  'a: Machines',
  'a: Breakdowns',
  'a: PM',
  'a: Spares',
  'a: Team',
  'a: Reports',
  'a: Chat',
  'a: Park for lat',
  'a: Desk',
  'button: Keep the men',
  'button: Menu',
  'h1: Settings',
  'button: Search machi',
  'button: Asha',
];
/** The rail's pin shows only on a wide screen (Bhaven's review row 22); a phone has the header menu instead. */
export const PIN = 'button: Keep the men';
/** The live board sits in the same shell (S30, ADR 0055/0056), under its own title. */
export const BOARD_SHELL = SHELL.map((c) => (c === 'h1: Settings' ? 'h1: Live board' : c));
export const MENU = [
  'h3: Desk',
  'a: Open',
  'a: Live',
  'h3: Plant',
  'a: Company setu',
  'a: Machines',
  'a: Segments and',
  'a: Shifts',
  'a: PM plans',
  'a: Asset regist',
  'a: Duty roster',
  'a: Escalation l',
  'a: People',
  'a: Logins',
  'a: Who sees wha',
  'a: Audit trail',
  'a: Audit pack',
  'a: Background j',
  'a: Lists',
  'a: Glossary',
  'a: Company',
  'a: Analytics pr',
  'a: Translations',
  // Bhaven's review row 74: Severity and SLA left the Desk for the plant's settings.
  'a: Severity and',
];
