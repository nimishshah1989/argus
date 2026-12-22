/**
 * Follow-up tasks (ticket 19, `v3.actions.17` and `v3.reporting.05`): the box on the parent breakdown, the
 * Tasks tab, leaving a task at close, the minutes asked when a task is done, and the floor's warning. Its own
 * namespace, so three parallel screen streams never edit the same catalogue file.
 */
export const tasksEn = {
  'tasks.title': 'Follow-up tasks',
  'tasks.thisTask': 'Follow-up task',
  'tasks.summary':
    '{{pending}} pending · {{inProgress}} in progress · {{overdue}} overdue · {{done}} done',
  'tasks.reason': 'Reason',
  'tasks.expectedOn': 'Expected',
  'tasks.expected': 'expected {{date}}',
  'tasks.left': 'Left from {{ref}}',
  'tasks.leftBy': 'Left by {{who}}',
  'tasks.downMin': '{{minutes}} machine-stopped',
  'tasks.followUpKind': 'Follow-up task',
  'tasks.signoff.ask': 'Is this task done?',
  'tasks.signoff.yes': 'Yes, it is done',
  'tasks.signoff.no': 'Not done',
  'tasks.signoff.askBody':
    'Maintenance finished this follow-up task at {{time}}. Please check the machine.',
  'tasks.production.waiting': "Done, waiting for production's OK",
  'tasks.production.confirmed': 'Production OK · {{name}} · {{time}}',
  'tasks.production.disputed': 'Production said not done · {{name}} · {{time}}',
  'tasks.tabHint': 'Work left after a breakdown was closed. Earliest expected date first.',
  'tasks.tabEmpty': 'No pending tasks.',
  'tasks.leave': 'Leave a follow-up task',
  'tasks.incomplete': 'A follow-up task needs what is left and a reason for it.',
  'tasks.leaveHint':
    'The job is not finished. It becomes a task on this breakdown, with a reason and an expected date.',
  'tasks.what': 'What is left',
  'tasks.expectedLabel': 'Expected date',
  'tasks.expectedHint': 'Optional. A task with no date never turns overdue.',
  'tasks.stoppedMinutes': 'Machine-stopped minutes',
  'tasks.stoppedMinutesInvalid': 'Machine-stopped minutes must be a whole number from 0 to 1440.',
  'tasks.stoppedMinutesHint':
    '0 to 1440. It stays on this task and is not added to the breakdown downtime.',
  'tasks.warningTitle': 'This machine has a follow-up task',
  'tasks.warningBody': '{{ref}} · {{reason}} · expected {{date}}',
  'tasks.warningBodyNoDate': '{{ref}} · {{reason}}',
};
