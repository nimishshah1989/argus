/** The v2 kit shell and wide Settings menu every listed screen starts with (see board-settings-order-data.ts). */
export const SHELL = [
  'a: What needs m',
  'a: Why machines',
  'a: Which machin',
  'a: Is the team ',
  'a: How the mont',
  'a: Desk',
  'button: Menu',
  'h1: Settings',
  'button: SearchCtrl K',
  'a: Data checkli',
  'a: Guide',
  'button: Alerts',
];
/** The live board sits in the same shell (S30, ADR 0055/0056), under its own title. */
export const BOARD_SHELL = SHELL.map((c) => (c === 'h1: Settings' ? 'h1: Live board' : c));
export const MENU = [
  'h3: Desk',
  'a: Open',
  'a: Live',
  'h3: Plant',
  'a: Machines',
  'a: Segments and',
  'a: Shifts',
  'a: PM plans',
  'a: Asset regist',
  'a: Duty roster',
  'a: Escalation l',
  'a: People',
  'a: Logins',
  'a: Audit trail',
  'a: Background j',
  'a: Lists',
  'a: Glossary',
  'a: Company',
  'a: Analytics pr',
  'a: Translations',
];
