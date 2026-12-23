import { historyLines, withTaskAnswers, type ShareStory } from '@uptimo/shared';
import type { TicketDetail } from '../../../api.js';
import type { PersonLine } from './model.js';
import type { Ctx } from './adapter-facts.js';

/**
 * The full WhatsApp message's story (Bhaven's note D1, ADR 0297): the report, who worked and every step of the
 * history, from the same lines the ticket PDF prints. The message is written in English, as before.
 */

const ROLE_WORDS: Record<string, string> = { lead: 'Lead', primary: 'Primary', support: 'Support' };

/** Wait reason code to its words, from the plant's list. */
export function reasonLabelsOf(c: Ctx): Record<string, string> {
  const labels: Record<string, string> = {};
  for (const item of c.config?.lists.wait_reason ?? []) labels[item.code] = item.label;
  return labels;
}

function roleOf(detail: TicketDetail, personId: string): string | null {
  if (personId === detail.ticket.leadPersonId) return ROLE_WORDS.lead ?? null;
  const role = detail.people.find((member) => member.personId === personId)?.role;
  return role ? (ROLE_WORDS[role] ?? null) : null;
}

function reportRows(c: Ctx, detail: TicketDetail): ShareStory['report'] {
  const report = detail.report;
  if (!report) return [];
  const named = (role: 'done' | 'supported') =>
    report.people
      .filter((person) => person.role === role)
      .map((person) => c.names[person.personId] ?? '')
      .filter(Boolean)
      .join(', ');
  return [
    { label: 'What was done', value: report.correctiveAction },
    { label: 'Done by', value: named('done') },
    { label: 'Supported by', value: named('supported') },
    { label: 'Observed by', value: report.observedBy },
    { label: 'Maintenance code', value: report.maintCode },
    { label: 'E / M', value: report.breakdownCategory },
    { label: 'Spare used', value: report.spareUsed },
    { label: 'Shift', value: report.shiftCode },
    { label: 'Root cause', value: report.rootCause },
  ];
}

export function shareStoryOf(c: Ctx, detail: TicketDetail, rows: PersonLine[]): ShareStory {
  return {
    history: historyLines(withTaskAnswers(detail.events, detail.tasks ?? []), {
      names: c.names,
      reasonLabels: reasonLabelsOf(c),
      timeZone: c.config?.timeZone,
    }),
    people: rows.map((row) => ({
      name: row.name,
      role: roleOf(detail, row.key),
      minutes: row.minutes,
      ranOn: row.ranOn === true,
    })),
    report: reportRows(c, detail),
    now: c.now,
  };
}
