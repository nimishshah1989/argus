/** The setup sheet inside Uptimo (S90, ADR 0364): one tab a list, saved as each row is left. */
export const setupSheetEn = {
  'setupSheet.title': 'Setup sheet',
  'setupSheet.lead':
    'Type or paste rows like in Excel. A row is saved when you leave it, and everything stays on your company’s {{product}} server.',
  'setupSheet.open': 'Fill it in {{product}}, like Excel',
  'setupSheet.openSub': 'No file needed: type or paste rows straight into each list.',
  'setupSheet.back': 'See progress',
  'setupSheet.done': '{{percent}}% done',
  'setupSheet.tabs': 'Lists',
  'setupSheet.inUptimo': '{{count}} in {{product}}',
  'setupSheet.elsewhere_one':
    '{{count}} of them was added elsewhere (a file or its own page), so it is not on this sheet. No need to type it again.',
  'setupSheet.elsewhere_other':
    '{{count}} of them were added elsewhere (a file or its own page), so they are not on this sheet. No need to type them again.',
  'setupSheet.seeThem': 'See them',
  'setupSheet.wide': '{{count}} columns: scroll right to see them all →',
  'setupSheet.row': 'Row',
  'setupSheet.says': '{{product}} says',
  'setupSheet.must': 'must fill',
  'setupSheet.eg': 'e.g.',
  'setupSheet.example': 'Example, not saved',
  'setupSheet.saving': 'Saving…',
  'setupSheet.draftHint': 'Draft, saved when you leave the row',
  'setupSheet.failed': 'Not saved: the server could not be reached. Leave the row again to retry.',
  'setupSheet.paste':
    'Paste many rows at once from any Excel (Ctrl+V in a cell). Emptying a saved row only takes it off this sheet: what it saved stays in {{product}}. A draft stays here until it is complete, even across days.',
  'setupSheet.more': 'Add 10 more rows',
} as const;
