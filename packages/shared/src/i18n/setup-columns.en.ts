/** Column matching for a company's own file (S83, ADR 0342). */
export const setupColumnsEn = {
  'setup.columns.title': 'Your columns',
  'setup.columns.table': 'What each column is read as',
  'setup.columns.found_one': '{{file}} · {{rows}} rows · 1 column found',
  'setup.columns.found_other': '{{file}} · {{rows}} rows · {{count}} columns found',
  'setup.columns.how':
    'Your own column names are fine. Check what {{product}} reads each column as, change any that are wrong, and leave out the ones you do not need.',
  'setup.columns.theirs': 'Your column',
  'setup.columns.values': 'First values',
  'setup.columns.reads': '{{product}} reads it as',
  'setup.columns.readsFor': 'What {{column}} is',
  'setup.columns.leaveOut': 'Leave out',
  'setup.columns.noHeading': 'Column {{letter}} (no heading)',
  'setup.columns.search': 'Search columns',
  'setup.columns.missing': 'Choose which column is {{columns}}. It must be filled.',
  'setup.columns.next':
    'Next: the usual preview, row by row, before anything is saved. This layout is remembered on this computer for your next file.',
  'setup.columns.check_one': 'Check 1 row',
  'setup.columns.check_other': 'Check {{count}} rows',
} as const;
