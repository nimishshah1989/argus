/**
 * What each screen lists: every control and heading, top to bottom (see board-settings-order.spec.ts). Read off the
 * screens before the 88b restyle; the Settings screens re-read for S26-1 (ADR 0046 d2, ADR 0047, wireframe
 * S26-settings): they now sit in the v2 kit shell (`SHELL` first, as on every v2 screen); the wide menu gains its
 * Desk and Plant group headings; the phone home is the page list with sub-lines, then "Back to desk" (no Plant
 * heading). Every page body keeps its old order, except where a page moves onto the kit `CrudPage` table: Machines and
 * Shifts (ticket 789, ADR 0054) list the table's sort headers, then each row's own column controls before its Edit and
 * switch buttons, and a list under 10 rows has no search box (ADR 0036 R13); no other control is dropped. S26-8
 * (ticket 795) puts /desk/settings in the shell too: each machine code becomes an EntityChip button, and the read-only
 * Restore clock pauses card (link to Lists) follows SLA policies. ADR 0085: a machine's name is a link to its page, so
 * each machine chip on the board and on /desk/settings reads `a:` where it read `button:`; no control moved.
 */
import { BOARD_SHELL, GROUPED, PIN, SHELL } from './board-settings-shell.js';
import { WIDE_LISTS } from './board-settings-order-wide.js';

export { MENU, SHELL } from './board-settings-shell.js';

const PHONE_LISTS: [string, string[]][] = [
  [
    '/desk/board',
    [
      ...BOARD_SHELL,
      // The Desk's phone-app tabs (Bhaven's review row 73).
      'a: Open, 3',
      'a: Mine, 2',
      'a: Team',
      'a: Report',
      'a: Live',
      'a: Report a pro',
      'h2: Stopped 1 · ',
      'a: CNC-01',
      'a: Open the tic',
      'h2: In progress ',
      'a: DRL-04',
      'a: Open the tic',
      'h2: Waiting 1 · ',
      'a: GRD-07',
      'a: Open the tic',
      'h2: Open breakdo',
    ],
  ],
  [
    '/desk/settings',
    [
      ...SHELL,
      'a: Back to desk',
      'h2: Machine crit',
      'a: CNC-01',
      'select: Criticality ',
      'a: CNC-02',
      'select: Criticality ',
      'a: DRL-04',
      'select: Criticality ',
      'a: GRD-07',
      'select: Criticality ',
      'h2: Severity mat',
      'select: A Machine st',
      'select: A Support se',
      'select: B Machine st',
      'select: B Support se',
      'select: C Machine st',
      'select: C Support se',
      'select: Work request',
      'select: Urgent work ',
      'button: Save matrix',
      'h2: SLA policies',
      'input: ',
      'input: ',
      'input: ',
      'input: ',
      'input: ',
      'input: ',
      'input: ',
      'input: ',
      'input: ',
      'input: ',
      'input: ',
      'input: ',
      'button: Save SLA pol',
      'h2: Restore cloc',
      'a: Edit wait re',
    ],
  ],
  [
    '/settings',
    [
      ...SHELL,
      // Bhaven's review row 81: the phone home lists the pages under the same five headings, and no "Back to desk".
      'h3: Plant',
      'a: Company setu',
      'a: Company Name',
      'a: Machines Cod',
      'a: Segments and',
      'a: Shifts Busin',
      'h3: Maintenance',
      'a: PM plans Int',
      'a: Asset regist',
      'a: Duty roster ',
      'a: Escalation l',
      'a: Severity and',
      'h3: People and a',
      'a: People Names',
      'a: Logins Roles',
      'a: Who sees wha',
      'h3: Lists and wo',
      'a: Lists Wait r',
      'a: Glossary The',
      'a: Analytics pr',
      'a: Translations',
      'h3: Records and ',
      'a: Audit trail ',
      'a: Audit pack M',
      'a: Background j',
    ],
  ],
  [
    '/settings/machines',
    [
      ...SHELL,
      'a: Settings',
      'h2: Machines',
      'button: Add machine',
      'button: All 3',
      'button: Turning 3',
      'button: 1 machine no',
      'button: Code',
      'button: Type',
      'button: Criticality',
      'button: Status',
      'button: Cell',
      'button: Production d',
      'button: Not counted ',
      'button: Edit CNC-01',
      'button: Not counted ',
      'button: Edit CNC-02',
      'button: Not counted ',
      'button: Edit DRL-04',
    ],
  ],
  [
    '/settings/shifts',
    [
      ...SHELL,
      'a: Settings',
      'h2: Shifts',
      'button: Add shift',
      'button: Code',
      'button: Starts at',
      'button: Hours',
      'button: Edit Day',
      'button: Switch off D',
      'button: Edit Evening',
      'button: Switch off E',
    ],
  ],
  ['/settings/groups', [...SHELL, 'a: Settings', 'h2: Segments and', 'button: Add group']],
  [
    '/settings/lists',
    [
      ...SHELL,
      'a: Settings',
      'h2: Lists',
      'a: Wait reasons',
      'a: Work typesWh',
      'a: Quick proble',
      'a: Breakdown ca',
      'a: Lockout step',
      'a: Failure code',
    ],
  ],
  [
    '/settings/company',
    [
      ...SHELL,
      'a: Settings',
      'h2: Company',
      'h3: Details',
      'input: ',
      'select: EnglishGujar',
      'select: GujaratiHind',
      'input: ',
      'h3: Features',
      'input: ',
      'input: ',
      'input: ',
      'h3: Logo',
      'input: Choose a fil',
      'button: Upload logo',
      'button: Save changes',
    ],
  ],
  ['/settings/jobs', [...SHELL, 'a: Settings', 'h2: Background j', 'button: Retry Report']],
  [
    '/settings/audit',
    [
      ...SHELL,
      'a: Settings',
      'h2: Audit trail',
      'select: Area',
      'select: Person',
      'input: ',
      'input: ',
      'button: Export CSV',
    ],
  ],
  ['/settings/people', [...SHELL, 'a: Settings', 'h2: People', 'button: Add person']],
  ['/settings/logins', [...SHELL, 'a: Settings', 'h2: Logins', 'button: Add login']],
  [
    '/settings/roster',
    [
      ...SHELL,
      'a: Settings',
      'h2: Duty roster',
      'button: Add a duty l',
      'input: ',
      'button: Copy to the ',
    ],
  ],
  ['/settings/glossary', [...SHELL, 'a: Settings', 'h2: Glossary', 'button: Add term']],
  ['/settings/registers', [...SHELL, 'a: Settings', 'h2: Asset regist', 'button: Add register']],
  ['/settings/ladder', [...SHELL, 'a: Settings', 'h2: Escalation l', 'button: Add a rule']],
  ['/settings/pm-plans', [...SHELL, 'a: Settings', 'h2: PM plans', 'button: Add PM plan']],
];

/** A phone has no rail pin: the header menu button opens the rail there. */
export const PHONE: [string, string[]][] = PHONE_LISTS.map(([path, list]) => [
  path,
  list.filter((control) => control !== PIN),
]);

/** A wide screen has no header menu button: the top menu is the menu there (ADR 0230), with no pin and no grouped page. */
export const WIDE: [string, string[]][] = WIDE_LISTS.map(([path, list]) => [
  path,
  list.filter(
    (control) => control !== 'button: Menu' && control !== PIN && !GROUPED.includes(control),
  ),
]);
