import type { TFunction } from 'i18next';
import type { FiguresReply } from '@uptimo/shared/analytics';
import { fill } from '../../../i18n/fill.js';
import { downNow } from '../../../components/liveDowntime.js';
import { focusActions } from '../../analytics/team-focus-actions.js';
import { machineChip, type Translate } from '../figures/read.js';
import { takeawayFor } from '../insight.js';
import { teamFocusModel, withNotes } from '../team-focus/adapter.js';
import { TEAM_FOCUS_PATH } from './banners.js';
import type { DashboardFacts, DownModel, TeamLoadModel } from './model.js';

/**
 * The cards beside Today's inbox (ADR 0072 decision 3, wireframe S01's aside), each from data the page already reads.
 * "PM this week" is not here: its jobs due later in the week live only in `GET /pm/calendar`, which Today does not read
 * (a PM job is raised on its due day, so the open tickets hold none due after today).
 */

/** How many stopped machines the card lists before "and N more". */
const SHOWN = 5;

const hoursText = (minutes: number) => (Math.round(minutes / 6) / 10).toFixed(1);

/**
 * "Down right now": every machine stopped on an open breakdown (the desk's own rule: a `stopped` ticket whose machine
 * has not run again), longest down first, with its cell and hours down so far. Null when the open tickets could not be
 * read, so the card stays off rather than claiming nothing is down.
 */
export function downOf(
  open: DashboardFacts['open'],
  machines: DashboardFacts['machines'],
  t: Translate,
): DownModel | null {
  if (open === null) return null;
  const byId = new Map(machines.map((m) => [m.id, m]));
  const rows = open.tickets
    .filter((ticket) => ticket.kind === 'stopped' && ticket.machineRunningAt === null)
    .map((ticket) => {
      const machine = ticket.machineId ? byId.get(ticket.machineId) : undefined;
      const minutes = downNow(ticket, open.now);
      return {
        id: ticket.ref,
        machine: machine
          ? [
              {
                text: machine.code,
                entity: machineChip(machine.code, machine.category ?? undefined),
              },
            ]
          : [{ text: ticket.location ?? t('v2m.none') }],
        cell: machine?.cell ?? '',
        minutes,
        hours: fill(t('v2d.side.hours'), { hours: hoursText(minutes) }),
        href: `/desk/${ticket.id}`,
        open: fill(t('v2d.side.openTicket'), { ref: ticket.ref }),
      };
    })
    .sort((a, b) => b.minutes - a.minutes);
  const more = rows.length - SHOWN;
  return {
    title: t('v2d.side.down'),
    sub:
      rows.length === 0
        ? t('v2d.side.downNone')
        : rows.length === 1
          ? t('v2d.side.downOne')
          : fill(t('v2d.side.downMany'), { n: rows.length }),
    count: rows.length,
    rows: rows.slice(0, SHOWN).map(({ minutes: _minutes, ...row }) => row),
    more: more > 0 ? fill(t('v2d.side.more'), { n: more }) : null,
  };
}

/**
 * "Team load": what each owner carries this month, from the same Team Focus figure and notes Team Focus reads, with the
 * open actions nobody owns and the way to Team Focus. There is no load rule and no engine rebalance yet (ADR 0020), so
 * the card says who carries what and never "has room" or "move N actions". Null when the figure is not computed.
 */
export function teamLoadOf(
  reply: FiguresReply,
  notes: DashboardFacts['notes'],
  t: Translate,
): TeamLoadModel | null {
  const figure = reply.figures.find((f) => f.key === 'team-focus');
  if (figure?.status !== 'ready') return null;
  // A failed notes read (null) would show done and skipped actions as open, so the card stays off until notes load.
  if (notes === null) return null;
  const actions = withNotes(focusActions(figure.value), notes ?? {});
  if (actions.length === 0) return null;
  const model = teamFocusModel(actions, reply.asOf, t as unknown as TFunction);
  const unowned = actions.filter(
    (a) => a.owner === '' && a.status !== 'done' && a.status !== 'skip',
  ).length;
  const people = model.people.filter((p) => p.open > 0);
  if (people.length === 0 && unowned === 0) return null;
  const say = (key: string) => t(key);
  return {
    title: t('v2d.side.load'),
    takeaway:
      people.length >= 2
        ? takeawayFor(
            people.map((p) => ({ name: p.chip.label, value: p.hours.value, shown: p.hours.shown })),
            { worse: 'high', additive: true },
            say,
          )
        : null,
    people: people.map((p) => ({
      chip: p.chip,
      text: fill(t(p.open === 1 ? 'v2d.side.loadOne' : 'v2d.side.loadMany'), {
        n: p.open,
        hours: p.hours.shown,
      }),
    })),
    unowned:
      unowned === 0
        ? null
        : fill(t(unowned === 1 ? 'v2d.side.unownedOne' : 'v2d.side.unownedMany'), { n: unowned }),
    link: { label: t('v2d.tf.open'), href: TEAM_FOCUS_PATH },
  };
}
