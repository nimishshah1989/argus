import type { TFunction } from 'i18next';
import type { Config, Crew, Ticket } from '../../../api.js';
import { peopleNames } from '../../../components/format.js';
import type { LiveBoard } from '../../board/data.js';

/**
 * Bhaven's review row 88 (22 Dec): the Live board's summary strip and who is on each machine. Pure: the page hands in
 * the open tickets, the crew reply and the plant's config.
 */

export type CrewItems = Crew['items'];
export type SummaryKey = 'notStarted' | 'progress' | 'paused' | 'waiting';
export const SUMMARY_KEYS: readonly SummaryKey[] = ['notStarted', 'progress', 'paused', 'waiting'];

export interface SummaryItem {
  key: SummaryKey;
  label: string;
  /** What the state means, under the count. */
  sub: string;
  count: number;
}

/**
 * A paused breakdown waits on something outside the team when the plant marks its reason in Settings as a vendor's or
 * as stopping the response clock (a spare, a vendor, an approval); any other reason, or none, means the team paused
 * the job itself.
 */
export function waitsOutside(ticket: Ticket, config: Config): boolean {
  const reason = (config.lists.wait_reason ?? []).find((item) => item.code === ticket.waitReason);
  return reason?.isVendor === true || reason?.pausesSla === true;
}

/** Nobody started, In progress, Paused, Waiting: the same stops the columns list, the paused ones split by reason. */
export function summaryOf(board: LiveBoard, config: Config, t: TFunction): SummaryItem[] {
  const waiting = board.columns.waiting.filter((stop) => waitsOutside(stop.ticket, config)).length;
  const counts: Record<SummaryKey, number> = {
    notStarted: board.columns.notStarted.length,
    progress: board.columns.repairing.length,
    paused: board.columns.waiting.length - waiting,
    waiting,
  };
  return SUMMARY_KEYS.map((key) => ({
    key,
    label: t(`live.summary.${key}`),
    sub: t(`live.summary.${key}.sub`),
    count: counts[key],
  }));
}

const CREW_ROLE = { primary: 'role.primary', support: 'role.support' } as const;

/**
 * Ticket id → "Ravi (Lead), Sunil (Support)": its lead first, then the crew in the order they joined, each with their
 * role when `t` is given (Bhaven's demo note D5); no entry when nobody is on it.
 */
export function attendingOf(
  open: readonly Ticket[],
  crew: CrewItems,
  config: Config,
  t?: TFunction,
): Map<string, string> {
  const names = peopleNames(config.people);
  const out = new Map<string, string>();
  for (const ticket of open) {
    const people = [
      ...(ticket.leadPersonId ? [{ id: ticket.leadPersonId, role: 'role.lead' }] : []),
      ...crew
        .filter((c) => c.ticketId === ticket.id && c.personId !== ticket.leadPersonId)
        .map((c) => ({ id: c.personId, role: CREW_ROLE[c.role] })),
    ];
    const seen = new Set<string>();
    const shown = people
      .filter(({ id }) => !seen.has(id) && seen.add(id) && !!names[id])
      .map(({ id, role }) =>
        t ? t('live.attendingRole', { name: names[id], role: t(role) }) : names[id],
      );
    if (shown.length > 0) out.set(ticket.id, shown.join(', '));
  }
  return out;
}
