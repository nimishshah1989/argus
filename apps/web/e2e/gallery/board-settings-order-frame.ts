import { MENU_PHONE, settingsShell } from './board-settings-shell.js';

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
export function framed(path: string, list: string[], anchor: string, phone: boolean): string[] {
  // Severity and SLA lives at /desk/settings but keeps the Settings menu (29 Dec 2026); a phone keeps "Back to desk".
  if (path === '/desk/settings')
    return [
      ...settingsShell(phone),
      ...(phone ? ['a: Back to desk'] : []),
      ...list.slice(list.indexOf('a: Back to desk') + 1),
    ];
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
