import { normaliseText } from '@uptimo/domain/glossary';
import type { Ticket, TicketDetail } from '../../../api.js';

/**
 * "Last time on this machine" (Bhaven's review row 76): the machine's breakdown before this one, what was done and
 * by whom, and whether this one reads like the same problem. Pure: the card reads the lists, this decides.
 */

/** Whether the panel belongs on this ticket: a breakdown or support call on a machine, not yet closed. */
export function wantsLastTime(ticket: Ticket): boolean {
  return (
    ticket.kind !== 'general' &&
    ticket.machineId !== null &&
    ['open', 'working', 'waiting'].includes(ticket.status)
  );
}

/** The machine's latest closed breakdown reported before this ticket; null when it has none. */
export function previousOf(current: Ticket, closed: readonly Ticket[]): Ticket | null {
  return recentOf(current, closed, 1)[0] ?? null;
}

/** The machine's last `count` closed breakdowns reported before this ticket, newest first (row 77). */
export function recentOf(current: Ticket, closed: readonly Ticket[], count: number): Ticket[] {
  const before = Date.parse(current.reportedAt);
  const earlier = closed.filter(
    (t) =>
      t.id !== current.id &&
      t.status === 'closed' &&
      t.kind !== 'general' &&
      t.machineId === current.machineId &&
      Date.parse(t.reportedAt) < before,
  );
  earlier.sort((a, b) => Date.parse(b.reportedAt) - Date.parse(a.reportedAt));
  return earlier.slice(0, count);
}

export type Verdict = 'repeat' | 'new' | 'unsure';

/** Words too common on a breakdown to tell two problems apart. */
const COMMON = new Set([
  'machine',
  'problem',
  'issue',
  'not',
  'working',
  'the',
  'and',
  'with',
  'from',
  'for',
  'was',
  'has',
  'have',
  'is',
  'are',
  'to',
  'of',
  'in',
  'on',
  'at',
  'a',
  'an',
]);

/** The words that say what a problem is: glossary terms when it has them, else its own longer words. */
function signature(text: string): Set<string> {
  const read = normaliseText(text);
  const terms = read.terms.filter((term) => !COMMON.has(term));
  if (terms.length > 0) return new Set(terms);
  return new Set(read.words.map((w) => w.key).filter((k) => k.length >= 4 && !COMMON.has(k)));
}

/**
 * Same problem or a new kind: the two problems' words (glossary terms first, so "spindal" and "spindle" agree)
 * overlapping on at least half of the smaller set is "repeat"; no shared word is "new"; nothing to compare (a problem
 * with no telling words) is "unsure". The ticket has no report category yet when work starts, so words are all
 * there is to compare.
 */
export function verdictOf(current: string, previous: string): Verdict {
  const a = signature(current);
  const b = signature(previous);
  if (a.size === 0 || b.size === 0) return 'unsure';
  const shared = [...a].filter((word) => b.has(word)).length;
  if (shared === 0) return 'new';
  return shared * 2 >= Math.min(a.size, b.size) ? 'repeat' : 'new';
}

export type LastTime = {
  ticketId: string;
  ref: string;
  reportedAt: string;
  problem: string;
  /** The report's corrective action, else the close note; null when nobody wrote one. */
  action: string | null;
  spares: string | null;
  /** Hands-on repair minutes: the report's, else the ticket's figures; null when neither has them. */
  repairMin: number | null;
  /** Who did it: the report's done-by then supported-by, else the people on the ticket, else who closed it. */
  people: { personId: string; support: boolean }[];
  verdict: Verdict;
};

const blank = (text: string | null | undefined): string | null =>
  text && text.trim() !== '' ? text.trim() : null;

function peopleOf(detail: TicketDetail): LastTime['people'] {
  const report = detail.report?.people ?? [];
  if (report.length > 0)
    return [...report]
      .sort((a, b) => Number(a.role === 'supported') - Number(b.role === 'supported'))
      .map((p) => ({ personId: p.personId, support: p.role === 'supported' }));
  if (detail.people.length > 0)
    return detail.people.map((p) => ({ personId: p.personId, support: p.role === 'support' }));
  const closer = detail.ticket.closedByPersonId;
  return closer ? [{ personId: closer, support: false }] : [];
}

/** The panel's facts from the previous breakdown's detail reply, judged against this ticket's problem. */
export function lastTimeOf(current: Ticket, previous: TicketDetail): LastTime {
  const { ticket, report } = previous;
  const problem = blank(report?.problem) ?? ticket.problem;
  return {
    ticketId: ticket.id,
    ref: ticket.ref,
    reportedAt: ticket.reportedAt,
    problem,
    action: blank(report?.correctiveAction) ?? blank(ticket.closeNote),
    spares: blank(report?.spareUsed),
    repairMin: report?.repairMin ?? ticket.figures?.repairMin ?? null,
    people: peopleOf(previous),
    verdict: verdictOf(current.problem, problem),
  };
}
