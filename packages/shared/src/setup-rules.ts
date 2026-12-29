import { PROFILE_FIELDS, PROFILE_KEYS, type ProfileKey } from './analytics.js';
import type { SetupColumn } from './setup.js';

/**
 * The setup files for the plant's rules (ADR 0356): the escalation ladder, the SLA time limits and the figures and
 * targets. A new company starts with sensible values, so each downloads already filled with what the plant runs
 * now: change a cell and load it back.
 */

/** What makes the ladder call someone, as the Escalation ladder page names it. */
export const SETUP_LADDER_TRIGGERS = {
  'No acknowledgement': 'ack_missed',
  'Not running again': 'restore_missed',
  'Pause ran over': 'pause_overrun',
  'Reopened twice': 'reopened_twice',
  'Critical machine still down': 'critical_still_down',
  'Handback unanswered': 'handback_unanswered',
} as const;

/** Whom a rung tells by role, as people say it. */
export const SETUP_LADDER_ROLES = {
  Technician: 'technician',
  Supervisor: 'supervisor',
  Head: 'head',
  'Plant head': 'plant_head',
  Admin: 'admin',
} as const;

export const SETUP_SEVERITIES = ['S1', 'S2', 'S3', 'S4'] as const;
const LADDER_LEVELS = ['L1', 'L2', 'L3', 'L4', 'Vendor'] as const;

/** A figure's name in the figures file: the label the Figures and targets page shows. */
export const SETUP_FIGURE_NAMES: Record<string, ProfileKey> = Object.fromEntries(
  PROFILE_KEYS.map((key) => [PROFILE_FIELDS[key].label, key]),
);

const minutes = (key: string, header: string, help: string, required = false): SetupColumn => ({
  key,
  header,
  kind: 'number',
  required,
  help,
});

export const SETUP_RULE_TEMPLATES = {
  // One row per rung: what happened, from which severity, at which level, and whom it tells (a role or a person).
  'escalation-ladder': [
    {
      key: 'trigger',
      header: 'When',
      kind: 'choice',
      required: true,
      choices: Object.keys(SETUP_LADDER_TRIGGERS),
      help: 'What makes the ladder call someone.',
    },
    {
      key: 'severityMin',
      header: 'From severity',
      kind: 'choice',
      required: true,
      choices: SETUP_SEVERITIES,
      help: 'S1 is the worst. S2 means S2 and S1.',
    },
    {
      key: 'level',
      header: 'Level',
      kind: 'choice',
      required: true,
      choices: LADDER_LEVELS,
      help: 'L1 is told first, then L2, L3 and L4. Vendor for an outside firm.',
    },
    {
      key: 'notifyRole',
      header: 'Tell role',
      kind: 'choice',
      choices: Object.keys(SETUP_LADDER_ROLES),
      help: 'Everyone of this role on duty. Fill this or Tell person, not both.',
    },
    {
      key: 'person',
      header: 'Tell person',
      kind: 'text',
      help: 'One named person, as on the People list. Fill this or Tell role, not both.',
    },
    minutes(
      'delayMinutes',
      'After (minutes)',
      'How long after the limit is missed this rung is told.',
    ),
    minutes('repeatMinutes', 'Repeat every (minutes)', 'Empty for once only. At least 15.'),
    minutes(
      'repeatCap',
      'Repeat times',
      'How many times to repeat. Needed when Repeat every is filled.',
    ),
  ],
  // One row per severity. A severity left out has no clock, as on the Severity and SLA page.
  sla: [
    {
      key: 'severity',
      header: 'Severity',
      kind: 'choice',
      required: true,
      choices: SETUP_SEVERITIES,
      help: 'S1 is the worst.',
    },
    minutes(
      'ackMinutes',
      'Acknowledge within (minutes)',
      'From the report to someone taking it.',
      true,
    ),
    minutes(
      'restoreMinutes',
      'Running again within (minutes)',
      'From the report to the machine running.',
      true,
    ),
    {
      key: 'businessHoursOnly',
      header: 'Shift hours only',
      kind: 'choice',
      choices: ['Yes', 'No'],
      help: 'Yes counts only the time inside the shifts. Needs the Shifts file first.',
    },
  ],
  // One row per number the analytics read. Every row comes filled with the plant's value; change only what differs.
  figures: [
    {
      key: 'setting',
      header: 'Figure',
      kind: 'choice',
      required: true,
      choices: Object.keys(SETUP_FIGURE_NAMES),
      help: 'The name on the Figures and targets page. Leave the names as they are.',
    },
    { key: 'value', header: 'Value', kind: 'number', required: true, help: 'A plain number.' },
  ],
} satisfies Record<'escalation-ladder' | 'sla' | 'figures', readonly SetupColumn[]>;

/** The files that download filled with what the plant runs now. */
export const SETUP_FILLED_STEPS: readonly string[] = Object.keys(SETUP_RULE_TEMPLATES);
