/** The v2 kit shell and wide Settings menu every listed screen starts with (see board-settings-order-data.ts). */
export const SHELL = [
  'a: Today',
  'a: Breakdowns',
  'a: Machines',
  'a: Spares',
  'a: PM',
  'a: Team',
  'a: Reports',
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
 * The Settings menu (29 Dec 2026, Nimish): seven bold headings by task, one row per entry (its related pages are tabs
 * on the page), a "Find a setting" box first. Inside Settings it takes the app menu's place: Back at the top, the Desk
 * at the foot, so there is one menu (`SETTINGS_SHELL`). Phone rows carry their sub-line.
 */
export const MENU = [
  'input: Find a setti',
  'h3: Company',
  'a: Company setu',
  'a: Company deta',
  'a: Data checkli',
  'h3: Machines',
  'a: Machines',
  'a: Services',
  'h3: PM',
  'a: PM types and',
  'h3: Breakdowns a',
  'a: Severity and',
  'a: Emergencies',
  'a: Escalation l',
  'a: Part and fau',
  'h3: People',
  'a: People and a',
  'a: Shifts and d',
  'a: Approvals',
  'a: Travel rates',
  'h3: Words and li',
  'a: Lists',
  'a: Translations',
  'h3: Records',
  'a: Audit trail ',
  'a: Background j',
];
/** The phone's rows read their sub-line into the first 15 characters where the name is short. */
const PHONE_ROW: Record<string, string> = {
  'a: Machines': 'a: Machines Cod',
  'a: Services': 'a: Services AMC',
  'a: Approvals': 'a: Approvals Ch',
  'a: Lists': 'a: Lists Wait r',
};
export const MENU_PHONE = MENU.map((c) => PHONE_ROW[c] ?? c);
/** Every Settings screen's frame: its menu in the rail's place, then the header (a phone keeps its menu button). */
export function settingsShell(phone: boolean): string[] {
  return [
    'a: Back',
    ...(phone ? MENU_PHONE : MENU),
    'a: Desk',
    ...(phone ? ['button: Menu'] : []),
    'h1: Settings',
    'button: Search machi',
    'button: Asha',
  ];
}
