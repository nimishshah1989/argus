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
import { BOARD_SHELL, MENU_PHONE, PIN, SHELL, settingsShell } from './board-settings-shell.js';
import { WIDE_LISTS } from './board-settings-order-wide.js';
import { TREE_PHONE, TREE_WIDE } from './board-settings-order-tree.js';

export { MENU, SHELL } from './board-settings-shell.js';

const PHONE_LISTS: [string, string[]][] = [
  [
    '/desk/board',
    [
      ...BOARD_SHELL,
      // The Desk's phone-app tabs (Bhaven's review row 73).
      'a: Open, 3',
      'a: Mine, 2',
      'a: PM',
      'a: Team',
      'a: Chat',
      'a: Actions',
      'a: Report',
      'a: Live',
      'a: Report a pro',
      // Every machine as a tile (Bhaven's review row 80): the filter chips with counts, Find a machine, the tiles.
      'h2: Every machin',
      'button: All 4',
      'button: Stopped 2',
      'button: In progress ',
      'button: Support 1',
      'input: ',
      'h3: Other machin',
      'a: DRL-04, In p',
      'a: GRD-07, Wait',
      'a: CNC-01, Stop',
      'a: CNC-02, Supp',
      'h2: Stopped 1 · ',
      'a: CNC-01',
      'a: Open the tic',
      'h2: In progress ',
      'a: DRL-04',
      'a: Open the tic',
      'h2: Waiting 1 · ',
      'a: GRD-07',
      'a: Open the tic',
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
      'a: PM setup The',
      'a: Services AMC',
      'a: Duty roster ',
      'a: Escalation l',
      'a: Severity and',
      'h3: People and a',
      'a: People Names',
      'h3: Lists and wo',
      'a: Lists Wait r',
      'a: Glossary The',
      'a: Analytics pr',
      'a: Translations',
      'a: Part and fau',
      'h3: Records and ',
      'a: Approvals Ch',
      'a: Audit trail ',
      'a: Audit pack M',
      'a: Background j',
      'a: Emergencies',
      'a: Data checkli',
    ],
  ],
  [
    '/settings/machines',
    [
      ...SHELL,
      'a: Settings',
      'h2: Machines',
      'button: Add machine',
      'button: Download tem',
      'input: Upload the M',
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
      'button: Download tem',
      'input: Upload the S',
      'button: Code',
      'button: Starts at',
      'button: Hours',
      'button: Edit Day',
      'button: Switch off D',
      'button: Edit Evening',
      'button: Switch off E',
    ],
  ],
  [
    '/settings/groups',
    [
      ...SHELL,
      'a: Settings',
      'h2: Segments and',
      'button: Add group',
      'button: Download tem',
      'input: Upload the G',
    ],
  ],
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
      'a: LocationsPla',
      'a: CellsThe cel',
      'a: Machine cate',
      'a: DG capacitie',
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
      'input: Area',
      'select: Person',
      'input: ',
      'input: ',
      'button: Export CSV',
    ],
  ],
  [
    '/settings/people',
    [
      ...SHELL,
      'a: Settings',
      'h2: People',
      'button: Add person',
      'button: Download tem',
      'input: Upload the P',
      // S81: shared floor phones and the two pages that left the menu, at the foot
      'h2: Shared floor',
      'a: Add or chang',
      'a: Full access ',
    ],
  ],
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
  [
    '/settings/glossary',
    [
      ...SHELL,
      'a: Settings',
      'h2: Glossary',
      'button: Add term',
      'button: Download tem',
      'input: Upload the F',
    ],
  ],
  [
    '/settings/registers',
    [
      ...SHELL,
      'a: Settings',
      'h2: Services',
      'h3: AMC and warr',
      'input: New type nam',
      'button: Add',
      'input: Remind',
      'button: Save',
      'h3: Legal test',
      'input: New type nam',
      'input: Form',
      'input: Months',
      'button: Add',
      'input: Remind',
      'button: Save',
      'h3: Calibration',
      'input: New type nam',
      'input: Months',
      'button: Add',
      'input: Remind',
      'button: Save',
      'button: Download tem',
      'input: Upload the S',
      'h2: All service ',
      'button: Add a line',
    ],
  ],
  ['/settings/ladder', [...SHELL, 'a: Settings', 'h2: Escalation l', 'button: Add a rule']],
  [
    '/settings/pm-plans',
    [
      ...SHELL,
      'a: Settings',
      'h2: PM plans',
      'button: Add PM plan',
      'button: Download tem',
      'input: Upload the P',
    ],
  ],
  [
    '/settings/pm-types',
    [
      ...SHELL,
      'a: Settings',
      'h2: PM setup',
      'button: Lathe (1)',
      'h2: PMs of Lathe',
      'button: Add a PM typ',
      'button: Full PM: mac',
      'button: Edit Full PM',
      'button: Daily check:',
      'button: Edit Daily c',
      'button: Switch off D',
      'h2: What comes n',
      'button: Machine',
      'button: Full PM',
      'button: Daily check',
      'a: CNC-01',
      'button: Download tem',
      'input: Upload the P',
    ],
  ],
];

/**
 * S84 (ADR 0348): every Settings page, and Severity and SLA, opens with its explanation box: its related link where it
 * has one, then "Hide this", right after the menu (wide), the back link (phone) or "Back to desk". S85: Segments and
 * groups leaves the menu (reached from the Machines tree), and Machines is the tree (`board-settings-order-tree.ts`).
 */
const RELATED: Record<string, string> = {
  '/settings/ladder': 'a: Severity and',
  '/settings/logins': 'a: People',
  '/settings/access': 'a: People',
  '/desk/settings': 'a: Escalation l',
};
function guided(path: string, list: string[], after: string): string[] {
  const out = list.filter((control) => control !== 'a: Segments and');
  if (!path.startsWith('/settings/') && path !== '/desk/settings') return out;
  const anchor = path === '/desk/settings' ? 'a: Back to desk' : after;
  const at = out.indexOf(anchor) + 1;
  const box = [...(RELATED[path] ? [RELATED[path]] : []), 'button: Hide this'];
  return [...out.slice(0, at), ...box, ...out.slice(at)];
}

/**
 * The Settings menu (29 Dec 2026): an entry's related pages are tabs above the page, before its explanation box.
 * People's logins open from the People list, so a logins page has no tabs.
 */
const TABS: Record<string, string[]> = {
  '/settings/machines': ['button: Machines', 'button: Areas and gr'],
  '/settings/groups': ['button: Machines', 'button: Areas and gr'],
  '/settings/shifts': ['button: Shifts', 'button: Duty roster'],
  '/settings/roster': ['button: Shifts', 'button: Duty roster'],
  '/settings/company': ['button: Name, logo a', 'button: Figures and '],
  '/settings/audit': ['button: Audit trail', 'button: Audit pack'],
  '/settings/people': ['button: People', 'button: Who sees wha'],
  '/settings/glossary': ["button: The plant's ", 'button: Learned word'],
  '/settings/pm-plans': ['button: PMs per mach', 'button: PM plans'],
  '/settings/pm-types': ['button: PMs per mach', 'button: PM plans'],
};
/** A Settings screen in the new frame: the old page body after the old menu, with the entry's tabs first. */
function framed(path: string, list: string[], anchor: string, phone: boolean): string[] {
  if (!path.startsWith('/settings')) return list;
  if (path === '/settings') return [...settingsShell(phone), ...MENU_PHONE];
  // The tree's wide list (board-settings-order-tree.ts) is written out with the old menu, which ended at the checklist.
  const at = path === '/settings/machines' && !phone ? 'a: Data checkli' : anchor;
  const body = list.slice(list.indexOf(at) + 1);
  return [
    ...settingsShell(phone),
    ...(phone ? ['a: Settings'] : []),
    ...(TABS[path] ?? []),
    ...body,
  ];
}

/** A phone has no rail pin: the header menu button opens the rail there. */
export const PHONE: [string, string[]][] = PHONE_LISTS.map(([path, list]) => [
  path,
  framed(
    path,
    path === '/settings/machines'
      ? TREE_PHONE
      : guided(
          path,
          list.filter((control) => control !== PIN),
          'a: Settings',
        ),
    'a: Settings',
    true,
  ),
]);

/** A wide screen has no header menu button: the sidebar is the menu there (ADR 0234), with its fold button. */
export const WIDE: [string, string[]][] = WIDE_LISTS.map(([path, list]) => [
  path,
  framed(
    path,
    path === '/settings/machines'
      ? TREE_WIDE
      : guided(
          path,
          list.filter((control) => control !== 'button: Menu'),
          'a: Background j',
        ),
    'a: Background j',
    false,
  ),
]);
