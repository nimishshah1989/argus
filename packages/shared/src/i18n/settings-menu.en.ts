/**
 * The Settings menu (29 Dec 2026, Nimish): seven headings by what a person is trying to do, each entry a page whose
 * related pages are tabs on it, and a box that finds a setting by its name or what it does.
 */
export const settingsMenuEn = {
  'settingsMenu.entry.company': 'Company details',
  'settingsMenu.entry.machines': 'Machines',
  'settingsMenu.entry.pm': 'PM types and plans',
  'settingsMenu.entry.words': 'Part and fault words',
  'settingsMenu.entry.people': 'People and access',
  'settingsMenu.entry.shifts': 'Shifts and duty roster',
  'settingsMenu.entry.audit': 'Audit trail and audit pack',
  'settingsMenu.tab.details': 'Name, logo and time zone',
  'settingsMenu.tab.figures': 'Figures and targets',
  'settingsMenu.tab.machines': 'Machines',
  'settingsMenu.tab.areas': 'Areas and groups',
  'settingsMenu.tab.pmTypes': 'PMs per machine type',
  'settingsMenu.tab.ownWords': "The plant's own words",
  'settingsMenu.tab.learned': 'Learned words to approve',
  'settingsMenu.tab.access': 'Who sees what',
  'settingsMenu.tabs': 'Pages of {{entry}}',
  'settingsMenu.back': 'Back',
  'settingsMenu.find': 'Find a setting',
  'settingsMenu.find.none': 'No setting matches "{{text}}".',
  'settingsMenu.find.in': 'in {{entry}}',
} as const;
