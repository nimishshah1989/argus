/** Bhaven's review (19 Dec 2026), Breakdowns rows 51–58 and 83: the words those changes add. */
export const breakdownReviewEn = {
  'bdReview.add.open': '+ Add breakdown',
  'bdReview.add.title': 'Add a breakdown',
  'bdReview.add.sub':
    'A breakdown that already happened, with every field of the old form. It is saved closed with its report and counts in the log and every figure.',
  'bdReview.add.save': 'Save breakdown',
  'bdReview.add.needs':
    'Machine, date, the time it stopped, the problem, the downtime, the maintenance code and the category are needed.',
  'bdReview.add.failed': 'The breakdown could not be saved. Try again.',
  'bdReview.add.notAllowed': 'Your login cannot add a breakdown by hand.',
  'bdReview.form.machineTiming': 'Machine and timing',
  'bdReview.form.machine': 'Machine ID',
  'bdReview.form.machineCategory': 'Category',
  'bdReview.form.date': 'Date',
  'bdReview.form.stoppedAt': 'Time it stopped',
  'bdReview.form.shiftAuto': 'The shift it stopped in',
  'bdReview.form.problemResolution': 'Problem and resolution',
  'bdReview.form.problem': 'Problem description',
  'bdReview.form.who': 'Done by and supported by',
  'bdReview.form.downtimeClass': 'Downtime and classification',
  'bdReview.form.downtime': 'Machine downtime (min)',
  'bdReview.form.response': 'Response time (min)',
  'bdReview.form.repair': 'Repair time (min)',
  'bdReview.form.spares': 'Spares',
  'bdReview.observer.Operator': 'Operator',
  'bdReview.observer.Setter': 'Setter',
  'bdReview.observer.Supervisor': 'Supervisor',
  'bdReview.observer.Engineer': 'Engineer',
  'bdReview.cards.count': 'Total breakdowns',
  'bdReview.cards.countMeaning':
    'Every breakdown in the log, NO DT entries included; planned work (PM) left out.',
  'bdReview.cards.hours': 'Total downtime',
  'bdReview.cards.hoursMeaning': 'The downtime of those breakdowns; a NO DT entry counts as none.',
  'bdReview.cards.noDt': 'Breakdown hours with no downtime',
  'bdReview.cards.noDtMeaning':
    'Hours recorded on {{count}} NO DT entries: attended outside production hours, so not downtime.',
} as const;
