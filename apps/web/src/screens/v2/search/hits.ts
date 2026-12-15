import type { SearchReply } from '@uptimo/shared';
import type { MessageKey } from '@uptimo/shared/i18n';
import { mayOpenDesk, readsAnalytics } from '../../../roles.js';
import type { PaletteEntry } from '../../../ui/v2/palette-match.js';
import { entityHref } from '../entity/href.js';

/** Loose on purpose: the counts are plural keys (`_one` / `_other`), which `MessageKey` does not name. */
type Translate = (key: string, values?: Record<string, string | number>) => string;

const STATUS: Record<SearchReply['tickets'][number]['status'], MessageKey> = {
  open: 'status.floor.booked',
  working: 'status.ticket.inProgress',
  waiting: 'status.ticket.waiting',
  closed: 'status.ticket.closed',
  cancelled: 'status.ticket.cancelled',
};

const TEAM: Record<SearchReply['people'][number]['team'], MessageKey> = {
  maintenance: 'people.team.maintenance',
  production: 'people.team.production',
  vendor: 'people.team.vendor',
};

const line = (parts: readonly (string | null)[]): string =>
  parts.filter((part): part is string => part !== null && part.trim() !== '').join(' · ');

/**
 * A machine as one line of the register: make and model, cell, how often it has broken down and what is open on it
 * now (the line Bhavin's search prints). A scrapped or idle machine says so first.
 */
function machineLine(m: SearchReply['machines'][number], t: Translate): string {
  return line([
    m.status === 'active' ? null : t(`ashell.search.machine.${m.status}`),
    [m.make, m.model].filter(Boolean).join(' ') || m.category,
    m.cell,
    t('ashell.search.breakdowns', { count: m.breakdowns }),
    m.openTickets > 0 ? t('ashell.search.openNow', { count: m.openTickets }) : null,
  ]);
}

/**
 * What the header search lists for a reply, best first: machines, then tickets, then people, each under its heading
 * and each going to that thing's one page. Only what the login can open is listed: a ticket and a machine's page open for
 * anyone who works at the desk, a person's page is an analysis page. Enter on the first row is "open the top hit".
 */
export function searchHits(
  reply: SearchReply,
  role: string | undefined,
  t: Translate,
): PaletteEntry[] {
  const analysis = role === undefined || readsAnalytics(role);
  const desk = role === undefined || mayOpenDesk(role);
  const machines = desk
    ? reply.machines.map((m) => ({
        to: entityHref({ kind: 'machine', id: m.id }),
        text: m.code,
        hint: machineLine(m, t),
        match: m.code,
        group: t('ashell.search.machines'),
      }))
    : [];
  const tickets = desk
    ? reply.tickets.map((x) => ({
        to: `/desk/${encodeURIComponent(x.id)}`,
        text: x.ref,
        hint: line([x.machineCode, t(STATUS[x.status]), x.problem]),
        match: x.ref,
        group: t('ashell.search.tickets'),
      }))
    : [];
  const people = analysis
    ? reply.people.map((p) => ({
        to: entityHref({ kind: 'person', id: p.id }),
        text: p.name,
        hint: line([p.title, t(TEAM[p.team])]),
        match: p.name,
        group: t('ashell.search.people'),
      }))
    : [];
  return [...machines, ...tickets, ...people];
}
